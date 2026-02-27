"""
LMS-CM Data Synchronization Service
Handles syncing loan application data between LMS and Credit Mate platforms
"""
import asyncio
import logging
from datetime import datetime, timedelta
from typing import List, Dict, Optional, Tuple
import httpx
from sqlalchemy.orm import Session
from sqlalchemy import and_

from ..config.settings import settings
from ..models.schemas import (
    LoanApplication, AllocationRecord, SyncLog,
    LMSApplicationData, CMAllocationRequest, AllocationStatus,
    LenderType, ProductType
)
from ..core.database import get_db
from ..utils.logger import get_logger

logger = get_logger(__name__)


class LMSClient:
    """Client for interacting with LMS API"""
    
    def __init__(self):
        self.base_url = settings.lms_api_url
        self.api_key = settings.lms_api_key
        self.timeout = 30
    
    async def get_applications(self, lender_type: str = None, limit: int = None) -> List[LMSApplicationData]:
        """Fetch loan applications from LMS"""
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
                params = {}
                if lender_type:
                    params["lender_type"] = lender_type
                if limit:
                    params["limit"] = limit
                
                response = await client.get(
                    f"{self.base_url}/applications",
                    headers=headers,
                    params=params
                )
                response.raise_for_status()
                
                data = response.json()
                return [LMSApplicationData(**app) for app in data.get("applications", [])]
        
        except Exception as e:
            logger.error(f"Failed to fetch applications from LMS: {str(e)}")
            raise
    
    async def get_smfg_applications(self) -> List[LMSApplicationData]:
        """Fetch SMFG Sub_Lender applications specifically"""
        return await self.get_applications(lender_type="SMFG_SUB_LENDER")


class CMClient:
    """Client for interacting with Credit Mate API"""
    
    def __init__(self):
        self.base_url = settings.cm_api_url
        self.api_key = settings.cm_api_key
        self.timeout = 30
    
    async def check_application_exists(self, application_id: str) -> bool:
        """Check if application exists in CM platform"""
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
                
                response = await client.get(
                    f"{self.base_url}/applications/{application_id}",
                    headers=headers
                )
                
                return response.status_code == 200
        
        except Exception as e:
            logger.warning(f"Failed to check application {application_id} in CM: {str(e)}")
            return False
    
    async def register_application(self, app_data: Dict) -> bool:
        """Register loan application in CM platform"""
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                headers = {
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {self.api_key}"
                } if self.api_key else {"Content-Type": "application/json"}
                
                response = await client.post(
                    f"{self.base_url}/applications",
                    headers=headers,
                    json=app_data
                )
                response.raise_for_status()
                
                return True
        
        except Exception as e:
            logger.error(f"Failed to register application {app_data.get('application_id')} in CM: {str(e)}")
            raise
    
    async def create_allocation(self, allocation_request: CMAllocationRequest) -> bool:
        """Create allocation in CM platform"""
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                headers = {
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {self.api_key}"
                } if self.api_key else {"Content-Type": "application/json"}
                
                response = await client.post(
                    f"{self.base_url}/allocations",
                    headers=headers,
                    json=allocation_request.dict()
                )
                response.raise_for_status()
                
                return True
        
        except Exception as e:
            logger.error(f"Failed to create allocation for {allocation_request.application_id}: {str(e)}")
            raise


class LoanBookService:
    """Service for generating and validating loan book IDs"""
    
    @staticmethod
    def generate_loan_book_id(application_id: str, lender_type: str, product_type: str) -> str:
        """Generate loan book ID based on application details"""
        # Format: LENDER_PRODUCT_APPID_TIMESTAMP
        timestamp = datetime.utcnow().strftime("%Y%m%d")
        return f"{lender_type}_{product_type}_{application_id}_{timestamp}"
    
    @staticmethod
    def validate_loan_book_id(loan_book_id: str) -> bool:
        """Validate loan book ID format"""
        if not loan_book_id:
            return False
        
        parts = loan_book_id.split("_")
        return len(parts) >= 4 and len(parts[-1]) == 8  # Date part should be 8 digits


class SyncService:
    """Main synchronization service between LMS and CM"""
    
    def __init__(self):
        self.lms_client = LMSClient()
        self.cm_client = CMClient()
        self.loan_book_service = LoanBookService()
    
    async def sync_lms_to_cm(self, db: Session, batch_size: int = None) -> Dict:
        """Sync loan applications from LMS to CM"""
        batch_size = batch_size or settings.sync_batch_size
        sync_start = datetime.utcnow()
        
        try:
            # Fetch applications from LMS
            logger.info("Fetching applications from LMS...")
            lms_applications = await self.lms_client.get_smfg_applications()
            
            synced_count = 0
            failed_count = 0
            errors = []
            
            for lms_app in lms_applications[:batch_size]:
                try:
                    await self._sync_single_application(db, lms_app)
                    synced_count += 1
                except Exception as e:
                    failed_count += 1
                    errors.append(f"App {lms_app.application_id}: {str(e)}")
                    logger.error(f"Failed to sync application {lms_app.application_id}: {str(e)}")
            
            # Log sync operation
            sync_log = SyncLog(
                sync_type="LMS_TO_CM",
                status="SUCCESS" if failed_count == 0 else "PARTIAL",
                message=f"Synced {synced_count}, Failed {failed_count}",
                processing_time_ms=int((datetime.utcnow() - sync_start).total_seconds() * 1000)
            )
            db.add(sync_log)
            db.commit()
            
            return {
                "total_processed": len(lms_applications),
                "synced": synced_count,
                "failed": failed_count,
                "errors": errors
            }
        
        except Exception as e:
            logger.error(f"Sync operation failed: {str(e)}")
            sync_log = SyncLog(
                sync_type="LMS_TO_CM",
                status="FAILED",
                message=str(e),
                processing_time_ms=int((datetime.utcnow() - sync_start).total_seconds() * 1000)
            )
            db.add(sync_log)
            db.commit()
            raise
    
    async def _sync_single_application(self, db: Session, lms_app: LMSApplicationData):
        """Sync a single application from LMS to CM"""
        # Check if application already exists in our database
        existing_app = db.query(LoanApplication).filter(
            LoanApplication.application_id == lms_app.application_id
        ).first()
        
        if existing_app:
            # Update existing application
            if not existing_app.cm_visible:
                await self._register_in_cm(db, existing_app, lms_app)
        else:
            # Create new application record
            loan_app = LoanApplication(
                application_id=lms_app.application_id,
                lender_type=lms_app.lender_name,
                product_type=lms_app.product_type,
                amount=lms_app.loan_amount,
                lms_visible=True,
                cm_visible=False,
                sync_status="pending"
            )
            
            # Generate loan book ID if not present
            if not lms_app.loan_book_reference:
                loan_app.loan_book_id = self.loan_book_service.generate_loan_book_id(
                    lms_app.application_id,
                    lms_app.lender_name,
                    lms_app.product_type
                )
            else:
                loan_app.loan_book_id = lms_app.loan_book_reference
            
            db.add(loan_app)
            db.commit()
            db.refresh(loan_app)
            
            # Register in CM platform
            await self._register_in_cm(db, loan_app, lms_app)
    
    async def _register_in_cm(self, db: Session, loan_app: LoanApplication, lms_app: LMSApplicationData):
        """Register application in CM platform"""
        try:
            # Check if already exists in CM
            if await self.cm_client.check_application_exists(loan_app.application_id):
                loan_app.cm_visible = True
                loan_app.sync_status = "completed"
            else:
                # Prepare CM registration data
                cm_data = {
                    "application_id": loan_app.application_id,
                    "loan_book_id": loan_app.loan_book_id,
                    "lender_type": loan_app.lender_type,
                    "product_type": loan_app.product_type,
                    "loan_amount": float(loan_app.amount or 0),
                    "application_status": lms_app.application_status
                }
                
                # Register in CM
                await self.cm_client.register_application(cm_data)
                
                loan_app.cm_visible = True
                loan_app.sync_status = "completed"
                loan_app.error_message = None
            
            db.commit()
        
        except Exception as e:
            loan_app.sync_status = "failed"
            loan_app.error_message = str(e)
            db.commit()
            raise
    
    async def process_stuck_allocations(self, db: Session) -> Dict:
        """Process allocations stuck in 'initiated' status"""
        try:
            # Find stuck allocations (older than 1 hour in initiated status)
            cutoff_time = datetime.utcnow() - timedelta(hours=1)
            
            stuck_allocations = db.query(AllocationRecord).filter(
                and_(
                    AllocationRecord.status == AllocationStatus.INITIATED.value,
                    AllocationRecord.created_at < cutoff_time
                )
            ).all()
            
            processed_count = 0
            failed_count = 0
            
            for allocation in stuck_allocations:
                try:
                    await self._retry_allocation(db, allocation)
                    processed_count += 1
                except Exception as e:
                    failed_count += 1
                    logger.error(f"Failed to process stuck allocation {allocation.id}: {str(e)}")
            
            return {
                "stuck_found": len(stuck_allocations),
                "processed": processed_count,
                "failed": failed_count
            }
        
        except Exception as e:
            logger.error(f"Failed to process stuck allocations: {str(e)}")
            raise
    
    async def _retry_allocation(self, db: Session, allocation: AllocationRecord):
        """Retry a stuck allocation"""
        try:
            # Get the loan application
            loan_app = allocation.loan_application
            
            if not loan_app or not loan_app.loan_book_id:
                raise Exception("Loan Book ID is required but not found")
            
            # Create allocation request
            allocation_request = CMAllocationRequest(
                application_id=allocation.application_id,
                loan_book_id=loan_app.loan_book_id,
                campaign_id=allocation.campaign_id,
                allocation_amount=float(allocation.allocation_amount or 0),
                lender_type=loan_app.lender_type,
                product_type=loan_app.product_type
            )
            
            # Attempt allocation in CM
            await self.cm_client.create_allocation(allocation_request)
            
            # Update allocation status
            allocation.status = AllocationStatus.COMPLETED.value
            allocation.allocated_at = datetime.utcnow()
            allocation.error_message = None
            
            db.commit()
        
        except Exception as e:
            allocation.retry_count += 1
            allocation.error_message = str(e)
            
            # Mark as failed after 3 retries
            if allocation.retry_count >= 3:
                allocation.status = AllocationStatus.FAILED.value
            
            db.commit()
            raise
    
    async def generate_sync_report(self, db: Session) -> Dict:
        """Generate synchronization status report"""
        total_apps = db.query(LoanApplication).count()
        synced_apps = db.query(LoanApplication).filter(LoanApplication.cm_visible == True).count()
        failed_apps = db.query(LoanApplication).filter(LoanApplication.sync_status == "failed").count()
        pending_apps = db.query(LoanApplication).filter(LoanApplication.sync_status == "pending").count()
        
        # Find stuck campaigns
        stuck_campaigns = db.query(AllocationRecord.campaign_id).filter(
            and_(
                AllocationRecord.status == AllocationStatus.INITIATED.value,
                AllocationRecord.created_at < (datetime.utcnow() - timedelta(hours=1))
            )
        ).distinct().all()
        
        stuck_campaign_ids = [campaign[0] for campaign in stuck_campaigns]
        
        # Collect recent issues
        recent_issues = db.query(SyncLog).filter(
            and_(
                SyncLog.status == "FAILED",
                SyncLog.sync_time > (datetime.utcnow() - timedelta(hours=24))
            )
        ).limit(10).all()
        
        issues = [f"{log.sync_type}: {log.message}" for log in recent_issues]
        
        return {
            "total_applications": total_apps,
            "synced_applications": synced_apps,
            "failed_applications": failed_apps,
            "pending_applications": pending_apps,
            "stuck_campaigns": stuck_campaign_ids,
            "sync_time": datetime.utcnow(),
            "issues": issues
        }