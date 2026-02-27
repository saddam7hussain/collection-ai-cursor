"""
Allocation Service for Credit Mate System
Handles loan allocation processing with proper validation
Prevents "Loan Book Id is required" errors
"""

import logging
from typing import List, Dict, Optional
from datetime import datetime
from sqlalchemy.orm import Session
from sqlalchemy import and_

from database import SessionLocal
from models import (
    LoanApplication, LoanBook, AllocationCampaign, SyncLog,
    LenderType, ApplicationStatus, CampaignStatus,
    AllocationRequest, AllocationResponse
)
from credit_mate_integration import get_cm_service
from lms_integration import get_lms_service

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class AllocationService:
    def __init__(self):
        self.cm_service = get_cm_service()
        self.lms_service = get_lms_service()
        self.db = SessionLocal()
    
    def __del__(self):
        if hasattr(self, 'db'):
            self.db.close()
    
    def process_allocation(self, allocation_request: AllocationRequest) -> AllocationResponse:
        """
        Process allocation request with comprehensive validation
        This is the main method that prevents "Loan Book Id is required" errors
        """
        logger.info(f"Processing allocation for {len(allocation_request.application_ids)} applications")
        
        allocated_applications = []
        failed_applications = []
        errors = []
        
        try:
            # 1. Pre-allocation validation
            validation_results = self._validate_applications_for_allocation(
                allocation_request.application_ids,
                allocation_request.campaign_id
            )
            
            valid_applications = validation_results["valid_applications"]
            invalid_applications = validation_results["invalid_applications"]
            
            # Add validation errors
            errors.extend(validation_results["errors"])
            failed_applications.extend(invalid_applications)
            
            logger.info(f"Pre-validation: {len(valid_applications)} valid, {len(invalid_applications)} invalid")
            
            # 2. Process valid applications
            if valid_applications:
                allocation_results = self._process_valid_allocations(
                    valid_applications,
                    allocation_request.campaign_id,
                    allocation_request.force_allocation
                )
                
                allocated_applications.extend(allocation_results["success"])
                failed_applications.extend(allocation_results["failed"])
                errors.extend(allocation_results["errors"])
            
            # 3. Update campaign status
            self._update_campaign_progress(
                allocation_request.campaign_id,
                len(allocated_applications),
                len(failed_applications)
            )
            
            # 4. Log allocation operation
            self._log_allocation_operation(
                allocation_request.campaign_id,
                allocated_applications,
                failed_applications,
                errors
            )
            
            success = len(allocated_applications) > 0
            
            logger.info(f"Allocation completed - Success: {len(allocated_applications)}, Failed: {len(failed_applications)}")
            
            return AllocationResponse(
                success=success,
                allocated_applications=allocated_applications,
                failed_applications=failed_applications,
                errors=errors
            )
            
        except Exception as e:
            logger.error(f"Error processing allocation: {e}")
            return AllocationResponse(
                success=False,
                allocated_applications=[],
                failed_applications=allocation_request.application_ids,
                errors=[str(e)]
            )
    
    def _validate_applications_for_allocation(self, application_ids: List[str], campaign_id: str) -> Dict[str, any]:
        """
        Comprehensive validation before allocation
        Prevents "Loan Book Id is required" and other allocation errors
        """
        validation_results = {
            "valid_applications": [],
            "invalid_applications": [],
            "errors": []
        }
        
        try:
            for app_id in application_ids:
                validation_error = None
                
                # 1. Check if application exists in database
                app = self.db.query(LoanApplication).filter(
                    LoanApplication.application_id == app_id
                ).first()
                
                if not app:
                    validation_error = f"Application {app_id} not found in database"
                
                # 2. Check if application exists in LMS
                elif not self.lms_service.verify_application_exists(app_id):
                    validation_error = f"Application {app_id} not found in LMS"
                
                # 3. Check loan book assignment (CRITICAL - prevents main error)
                elif not app.loan_book_id:
                    # Attempt to auto-assign loan book
                    loan_book_id = self.cm_service.get_loan_book_id(
                        app_id, app.lender_type, app.sub_lender
                    )
                    
                    if loan_book_id:
                        app.loan_book_id = loan_book_id
                        app.updated_at = datetime.utcnow()
                        self.db.commit()
                        logger.info(f"Auto-assigned loan book {loan_book_id} to application {app_id}")
                    else:
                        validation_error = f"Application {app_id}: Loan Book Id is required and could not be auto-assigned"
                
                # 4. Check if application is visible in CM platform
                elif not app.visible_in_cm:
                    # Attempt to sync to CM
                    sync_success = self.cm_service.sync_application_to_cm(
                        app_id, app.lender_type, app.sub_lender, app.product_type
                    )
                    
                    if sync_success:
                        app.visible_in_cm = True
                        app.updated_at = datetime.utcnow()
                        self.db.commit()
                        logger.info(f"Auto-synced application {app_id} to CM platform")
                    else:
                        validation_error = f"Application {app_id} not visible in CM platform and sync failed"
                
                # 5. Check application status
                elif app.status in [ApplicationStatus.REJECTED, ApplicationStatus.FAILED]:
                    validation_error = f"Application {app_id} has invalid status: {app.status.value}"
                
                # 6. Check if already allocated
                elif app.status == ApplicationStatus.ALLOCATED:
                    if not allocation_request.force_allocation:
                        validation_error = f"Application {app_id} already allocated (use force_allocation=true to override)"
                
                if validation_error:
                    validation_results["invalid_applications"].append(app_id)
                    validation_results["errors"].append(validation_error)
                else:
                    validation_results["valid_applications"].append(app_id)
            
        except Exception as e:
            logger.error(f"Error during application validation: {e}")
            validation_results["errors"].append(str(e))
        
        return validation_results
    
    def _process_valid_allocations(self, application_ids: List[str], campaign_id: str, force_allocation: bool) -> Dict[str, any]:
        """Process allocation for validated applications"""
        allocation_results = {
            "success": [],
            "failed": [],
            "errors": []
        }
        
        try:
            # Use CM service to process allocations
            cm_results = self.cm_service.process_allocation(application_ids, campaign_id)
            
            allocation_results["success"] = cm_results.get("success", [])
            allocation_results["failed"] = cm_results.get("failed", [])
            allocation_results["errors"] = cm_results.get("errors", [])
            
            # Update database records for successful allocations
            for app_id in allocation_results["success"]:
                app = self.db.query(LoanApplication).filter(
                    LoanApplication.application_id == app_id
                ).first()
                
                if app:
                    app.status = ApplicationStatus.ALLOCATED
                    app.updated_at = datetime.utcnow()
            
            # Update database records for failed allocations
            for app_id in allocation_results["failed"]:
                app = self.db.query(LoanApplication).filter(
                    LoanApplication.application_id == app_id
                ).first()
                
                if app:
                    app.status = ApplicationStatus.FAILED
                    app.updated_at = datetime.utcnow()
                    # Find corresponding error message
                    error_msg = next((err for err in allocation_results["errors"] if app_id in err), None)
                    if error_msg:
                        app.error_message = error_msg
            
            self.db.commit()
            
        except Exception as e:
            logger.error(f"Error processing valid allocations: {e}")
            allocation_results["errors"].append(str(e))
            self.db.rollback()
        
        return allocation_results
    
    def _update_campaign_progress(self, campaign_id: str, successful_count: int, failed_count: int):
        """Update campaign progress"""
        try:
            campaign = self.db.query(AllocationCampaign).filter(
                AllocationCampaign.campaign_id == campaign_id
            ).first()
            
            if not campaign:
                # Create campaign if it doesn't exist
                campaign = AllocationCampaign(
                    campaign_id=campaign_id,
                    name=f"Campaign {campaign_id}",
                    status=CampaignStatus.IN_PROGRESS,
                    lender_type=LenderType.SME  # Default, can be updated
                )
                self.db.add(campaign)
            
            # Update progress
            campaign.processed_applications += successful_count + failed_count
            campaign.failed_applications += failed_count
            campaign.updated_at = datetime.utcnow()
            
            # Update status
            if campaign.status == CampaignStatus.INITIATED:
                campaign.status = CampaignStatus.IN_PROGRESS
            
            self.db.commit()
            
        except Exception as e:
            logger.error(f"Error updating campaign progress: {e}")
            self.db.rollback()
    
    def _log_allocation_operation(self, campaign_id: str, successful_apps: List[str], failed_apps: List[str], errors: List[str]):
        """Log allocation operation"""
        try:
            # Log overall allocation operation
            sync_log = SyncLog(
                sync_type="ALLOCATION",
                campaign_id=campaign_id,
                success=len(failed_apps) == 0,
                error_message="; ".join(errors) if errors else None
            )
            self.db.add(sync_log)
            
            # Log individual application allocations
            for app_id in successful_apps:
                app_log = SyncLog(
                    sync_type="APPLICATION_ALLOCATION",
                    application_id=app_id,
                    campaign_id=campaign_id,
                    success=True
                )
                self.db.add(app_log)
            
            for app_id in failed_apps:
                error_msg = next((err for err in errors if app_id in err), "Allocation failed")
                app_log = SyncLog(
                    sync_type="APPLICATION_ALLOCATION",
                    application_id=app_id,
                    campaign_id=campaign_id,
                    success=False,
                    error_message=error_msg
                )
                self.db.add(app_log)
            
            self.db.commit()
            
        except Exception as e:
            logger.error(f"Error logging allocation operation: {e}")
            self.db.rollback()
    
    def retry_failed_allocations(self, campaign_id: str) -> AllocationResponse:
        """Retry failed allocations for a campaign"""
        try:
            # Get failed applications for the campaign
            failed_apps = self.db.query(LoanApplication).filter(
                and_(
                    LoanApplication.status == ApplicationStatus.FAILED,
                    # Note: We'd need to add campaign_id to LoanApplication model to filter properly
                )
            ).all()
            
            failed_app_ids = [app.application_id for app in failed_apps]
            
            if not failed_app_ids:
                logger.info(f"No failed applications found for campaign {campaign_id}")
                return AllocationResponse(
                    success=True,
                    allocated_applications=[],
                    failed_applications=[],
                    errors=[]
                )
            
            # Reset application status before retry
            for app in failed_apps:
                app.status = ApplicationStatus.PENDING
                app.error_message = None
                app.updated_at = datetime.utcnow()
            
            self.db.commit()
            
            # Retry allocation
            retry_request = AllocationRequest(
                application_ids=failed_app_ids,
                campaign_id=campaign_id,
                force_allocation=True
            )
            
            return self.process_allocation(retry_request)
            
        except Exception as e:
            logger.error(f"Error retrying failed allocations: {e}")
            return AllocationResponse(
                success=False,
                allocated_applications=[],
                failed_applications=failed_app_ids if 'failed_app_ids' in locals() else [],
                errors=[str(e)]
            )
    
    def get_allocation_summary(self, campaign_id: str) -> Dict[str, any]:
        """Get allocation summary for a campaign"""
        try:
            campaign = self.db.query(AllocationCampaign).filter(
                AllocationCampaign.campaign_id == campaign_id
            ).first()
            
            if not campaign:
                return {"error": f"Campaign {campaign_id} not found"}
            
            return {
                "campaign_id": campaign.campaign_id,
                "campaign_name": campaign.name,
                "status": campaign.status.value,
                "total_applications": campaign.total_applications,
                "processed_applications": campaign.processed_applications,
                "failed_applications": campaign.failed_applications,
                "success_rate": (
                    (campaign.processed_applications - campaign.failed_applications) / campaign.processed_applications * 100
                    if campaign.processed_applications > 0 else 0
                ),
                "created_at": campaign.created_at.isoformat(),
                "updated_at": campaign.updated_at.isoformat()
            }
            
        except Exception as e:
            logger.error(f"Error getting allocation summary: {e}")
            return {"error": str(e)}

# Convenience functions
def get_allocation_service() -> AllocationService:
    """Get allocation service instance"""
    return AllocationService()

def allocate_applications(application_ids: List[str], campaign_id: str, force_allocation: bool = False) -> AllocationResponse:
    """Convenience function to allocate applications"""
    service = get_allocation_service()
    request = AllocationRequest(
        application_ids=application_ids,
        campaign_id=campaign_id,
        force_allocation=force_allocation
    )
    return service.process_allocation(request)

if __name__ == "__main__":
    # Test allocation service with SMFG applications
    print("Testing Allocation Service...")
    
    service = get_allocation_service()
    
    # Test with SMFG applications that should now have loan book IDs
    test_applications = ["SMFG_PL_20260210_001", "SMFG_PL_20260210_002", "SMFG_PL_20260210_003"]
    
    allocation_request = AllocationRequest(
        application_ids=test_applications,
        campaign_id="77748",  # The stuck campaign from the issue
        force_allocation=False
    )
    
    result = service.process_allocation(allocation_request)
    
    print(f"Allocation Result:")
    print(f"  Success: {result.success}")
    print(f"  Allocated: {len(result.allocated_applications)}")
    print(f"  Failed: {len(result.failed_applications)}")
    print(f"  Errors: {result.errors}")
    
    if result.failed_applications:
        print("\nFailed Applications:")
        for app_id in result.failed_applications:
            print(f"  - {app_id}")
    
    # Test campaign summary
    summary = service.get_allocation_summary("77748")
    print(f"\nCampaign 77748 Summary: {summary}")