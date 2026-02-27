"""
Sync Service for Credit Mate Allocation System
Orchestrates synchronization between LMS and CM platforms
Fixes February 2026 allocation errors
"""

import logging
from typing import List, Dict, Optional
from datetime import datetime
from sqlalchemy.orm import Session
from sqlalchemy import and_

from database import get_db, SessionLocal
from models import (
    LoanApplication, LoanBook, AllocationCampaign, SyncLog,
    LenderType, ApplicationStatus, CampaignStatus, Platform,
    LoanApplicationCreate, LoanApplicationResponse
)
from lms_integration import LMSIntegrationService, get_lms_service
from credit_mate_integration import CreditMateIntegrationService, get_cm_service

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class SyncService:
    def __init__(self):
        self.lms_service = get_lms_service()
        self.cm_service = get_cm_service()
        self.db = SessionLocal()
    
    def __del__(self):
        if hasattr(self, 'db'):
            self.db.close()
    
    def sync_smfg_applications(self) -> Dict[str, any]:
        """
        Main method to sync SMFG Sub_Lender applications from LMS to CM
        Addresses the core issue: SMFG applications visible in LMS but not CM
        """
        logger.info("Starting SMFG Sub_Lender application sync...")
        
        sync_results = {
            "total_lms_applications": 0,
            "synced_to_cm": 0,
            "failed_sync": 0,
            "loan_books_created": 0,
            "errors": []
        }
        
        try:
            # 1. Fetch SMFG applications from LMS
            lms_applications = self.lms_service.get_smfg_personal_loan_applications()
            sync_results["total_lms_applications"] = len(lms_applications)
            
            logger.info(f"Found {len(lms_applications)} SMFG applications in LMS")
            
            # 2. Check which applications are missing in CM
            application_ids = [app.application_id for app in lms_applications]
            cm_visibility = self.cm_service.get_applications_visibility(application_ids)
            
            missing_in_cm = [app_id for app_id, visible in cm_visibility.items() if not visible]
            logger.info(f"{len(missing_in_cm)} SMFG applications missing in CM platform")
            
            # 3. Sync missing applications to CM
            for lms_app in lms_applications:
                if lms_app.application_id in missing_in_cm:
                    success = self._sync_single_application(lms_app)
                    if success:
                        sync_results["synced_to_cm"] += 1
                    else:
                        sync_results["failed_sync"] += 1
                        sync_results["errors"].append(f"Failed to sync {lms_app.application_id}")
            
            # 4. Update database records
            self._update_application_records(lms_applications)
            
            # 5. Log sync results
            self._log_sync_operation("SMFG_SYNC", sync_results)
            
            logger.info(f"SMFG sync completed - Synced: {sync_results['synced_to_cm']}, Failed: {sync_results['failed_sync']}")
            
        except Exception as e:
            logger.error(f"Error during SMFG application sync: {e}")
            sync_results["errors"].append(str(e))
        
        return sync_results
    
    def _sync_single_application(self, lms_app) -> bool:
        """Sync a single application from LMS to CM"""
        try:
            # Convert lender type string to enum
            lender_type = LenderType(lms_app.lender_type)
            
            # Sync application to CM platform
            success = self.cm_service.sync_application_to_cm(
                application_id=lms_app.application_id,
                lender_type=lender_type,
                sub_lender=lms_app.sub_lender,
                product_type=lms_app.product_type
            )
            
            if success:
                logger.info(f"Successfully synced {lms_app.application_id} to CM")
                self._log_sync_operation(
                    sync_type="LMS_TO_CM",
                    application_id=lms_app.application_id,
                    success=True
                )
            else:
                logger.error(f"Failed to sync {lms_app.application_id} to CM")
                self._log_sync_operation(
                    sync_type="LMS_TO_CM",
                    application_id=lms_app.application_id,
                    success=False,
                    error_message="CM sync failed"
                )
            
            return success
            
        except Exception as e:
            logger.error(f"Error syncing application {lms_app.application_id}: {e}")
            self._log_sync_operation(
                sync_type="LMS_TO_CM",
                application_id=lms_app.application_id,
                success=False,
                error_message=str(e)
            )
            return False
    
    def _update_application_records(self, lms_applications):
        """Update database records for applications"""
        try:
            for lms_app in lms_applications:
                # Check if application exists in database
                existing_app = self.db.query(LoanApplication).filter(
                    LoanApplication.application_id == lms_app.application_id
                ).first()
                
                if existing_app:
                    # Update existing record
                    existing_app.visible_in_lms = True
                    existing_app.updated_at = datetime.utcnow()
                    
                    # Check if now visible in CM
                    cm_visibility = self.cm_service.get_applications_visibility([lms_app.application_id])
                    existing_app.visible_in_cm = cm_visibility.get(lms_app.application_id, False)
                    
                else:
                    # Create new record
                    lender_type = LenderType(lms_app.lender_type)
                    
                    new_app = LoanApplication(
                        application_id=lms_app.application_id,
                        lender_type=lender_type,
                        sub_lender=lms_app.sub_lender,
                        product_type=lms_app.product_type,
                        status=ApplicationStatus(lms_app.status),
                        visible_in_lms=True,
                        visible_in_cm=False,  # Will be updated after sync
                        platform_source=Platform.LMS
                    )
                    self.db.add(new_app)
            
            self.db.commit()
            logger.info("Updated application records in database")
            
        except Exception as e:
            logger.error(f"Error updating application records: {e}")
            self.db.rollback()
    
    def fix_campaign_status_issues(self) -> Dict[str, any]:
        """
        Fix campaign status issues, specifically campaign ID 77748
        """
        logger.info("Fixing campaign status issues...")
        
        fix_results = {
            "campaigns_checked": 0,
            "campaigns_fixed": 0,
            "stuck_campaigns": [],
            "errors": []
        }
        
        try:
            # Check specific campaign 77748 mentioned in the issue
            campaign_77748_status = self.cm_service.get_campaign_status("77748")
            fix_results["campaigns_checked"] += 1
            
            if campaign_77748_status == CampaignStatus.INITIATED:
                logger.info("Found campaign 77748 stuck in INITIATED status")
                fix_results["stuck_campaigns"].append("77748")
                
                # Attempt to fix the stuck campaign
                success = self.cm_service.update_campaign_status(
                    campaign_id="77748",
                    new_status=CampaignStatus.IN_PROGRESS,
                    error_message="Auto-fixed from INITIATED status by sync service"
                )
                
                if success:
                    fix_results["campaigns_fixed"] += 1
                    logger.info("Successfully updated campaign 77748 to IN_PROGRESS")
                    
                    # Update database record
                    self._update_campaign_record("77748", CampaignStatus.IN_PROGRESS)
                else:
                    fix_results["errors"].append("Failed to update campaign 77748 status")
            
            # Check for other stuck campaigns in database
            stuck_campaigns = self.db.query(AllocationCampaign).filter(
                and_(
                    AllocationCampaign.status == CampaignStatus.INITIATED,
                    AllocationCampaign.created_at < datetime.utcnow()
                )
            ).all()
            
            for campaign in stuck_campaigns:
                if campaign.campaign_id != "77748":  # Already handled above
                    fix_results["campaigns_checked"] += 1
                    fix_results["stuck_campaigns"].append(campaign.campaign_id)
                    
                    success = self.cm_service.update_campaign_status(
                        campaign_id=campaign.campaign_id,
                        new_status=CampaignStatus.IN_PROGRESS,
                        error_message="Auto-fixed from stuck INITIATED status"
                    )
                    
                    if success:
                        fix_results["campaigns_fixed"] += 1
                        campaign.status = CampaignStatus.IN_PROGRESS
                        campaign.updated_at = datetime.utcnow()
            
            self.db.commit()
            logger.info(f"Campaign status fix completed - Fixed: {fix_results['campaigns_fixed']} campaigns")
            
        except Exception as e:
            logger.error(f"Error fixing campaign status issues: {e}")
            fix_results["errors"].append(str(e))
            self.db.rollback()
        
        return fix_results
    
    def _update_campaign_record(self, campaign_id: str, status: CampaignStatus):
        """Update campaign record in database"""
        try:
            campaign = self.db.query(AllocationCampaign).filter(
                AllocationCampaign.campaign_id == campaign_id
            ).first()
            
            if campaign:
                campaign.status = status
                campaign.updated_at = datetime.utcnow()
            else:
                # Create new campaign record
                new_campaign = AllocationCampaign(
                    campaign_id=campaign_id,
                    name=f"Campaign {campaign_id}",
                    status=status,
                    lender_type=LenderType.SME  # Default, can be updated
                )
                self.db.add(new_campaign)
            
            self.db.commit()
            
        except Exception as e:
            logger.error(f"Error updating campaign record {campaign_id}: {e}")
            self.db.rollback()
    
    def validate_loan_book_assignments(self) -> Dict[str, any]:
        """
        Validate that all applications have proper loan book assignments
        This prevents "Loan Book Id is required" errors
        """
        logger.info("Validating loan book assignments...")
        
        validation_results = {
            "total_applications": 0,
            "applications_with_loan_books": 0,
            "applications_missing_loan_books": 0,
            "loan_books_assigned": 0,
            "errors": []
        }
        
        try:
            # Get all applications from database
            applications = self.db.query(LoanApplication).all()
            validation_results["total_applications"] = len(applications)
            
            for app in applications:
                if app.loan_book_id:
                    validation_results["applications_with_loan_books"] += 1
                else:
                    validation_results["applications_missing_loan_books"] += 1
                    
                    # Attempt to assign loan book
                    loan_book_id = self.cm_service.get_loan_book_id(
                        app.application_id,
                        app.lender_type,
                        app.sub_lender
                    )
                    
                    if loan_book_id:
                        app.loan_book_id = loan_book_id
                        app.updated_at = datetime.utcnow()
                        validation_results["loan_books_assigned"] += 1
                        logger.info(f"Assigned loan book {loan_book_id} to application {app.application_id}")
                    else:
                        validation_results["errors"].append(f"Could not assign loan book to {app.application_id}")
            
            self.db.commit()
            logger.info(f"Loan book validation completed - Assigned: {validation_results['loan_books_assigned']}")
            
        except Exception as e:
            logger.error(f"Error during loan book validation: {e}")
            validation_results["errors"].append(str(e))
            self.db.rollback()
        
        return validation_results
    
    def run_full_sync(self) -> Dict[str, any]:
        """
        Run full synchronization to fix all February allocation errors
        """
        logger.info("Starting full sync process to fix February allocation errors...")
        
        full_sync_results = {
            "start_time": datetime.utcnow().isoformat(),
            "smfg_sync": {},
            "campaign_fixes": {},
            "loan_book_validation": {},
            "overall_success": False
        }
        
        try:
            # 1. Sync SMFG applications from LMS to CM
            full_sync_results["smfg_sync"] = self.sync_smfg_applications()
            
            # 2. Fix campaign status issues
            full_sync_results["campaign_fixes"] = self.fix_campaign_status_issues()
            
            # 3. Validate loan book assignments
            full_sync_results["loan_book_validation"] = self.validate_loan_book_assignments()
            
            # 4. Determine overall success
            sync_errors = len(full_sync_results["smfg_sync"].get("errors", []))
            campaign_errors = len(full_sync_results["campaign_fixes"].get("errors", []))
            validation_errors = len(full_sync_results["loan_book_validation"].get("errors", []))
            
            full_sync_results["overall_success"] = (sync_errors + campaign_errors + validation_errors) == 0
            full_sync_results["end_time"] = datetime.utcnow().isoformat()
            
            logger.info(f"Full sync completed - Success: {full_sync_results['overall_success']}")
            
        except Exception as e:
            logger.error(f"Error during full sync: {e}")
            full_sync_results["overall_success"] = False
            full_sync_results["error"] = str(e)
        
        return full_sync_results
    
    def _log_sync_operation(self, sync_type: str, results: Dict = None, application_id: str = None, 
                          campaign_id: str = None, success: bool = None, error_message: str = None):
        """Log sync operation to database"""
        try:
            sync_log = SyncLog(
                sync_type=sync_type,
                application_id=application_id,
                campaign_id=campaign_id,
                success=success if success is not None else (not results or len(results.get("errors", [])) == 0),
                error_message=error_message or (str(results.get("errors", [])) if results else None)
            )
            self.db.add(sync_log)
            self.db.commit()
        except Exception as e:
            logger.error(f"Error logging sync operation: {e}")
            self.db.rollback()
    
    def get_sync_status(self) -> Dict[str, any]:
        """Get current sync status for monitoring"""
        try:
            # Count applications in different states
            total_apps = self.db.query(LoanApplication).count()
            lms_visible = self.db.query(LoanApplication).filter(LoanApplication.visible_in_lms == True).count()
            cm_visible = self.db.query(LoanApplication).filter(LoanApplication.visible_in_cm == True).count()
            missing_loan_books = self.db.query(LoanApplication).filter(LoanApplication.loan_book_id.is_(None)).count()
            
            # Count stuck campaigns
            stuck_campaigns = self.db.query(AllocationCampaign).filter(
                AllocationCampaign.status == CampaignStatus.INITIATED
            ).count()
            
            return {
                "total_applications": total_apps,
                "lms_visible_applications": lms_visible,
                "cm_visible_applications": cm_visible,
                "synced_applications": cm_visible,
                "missing_loan_books": missing_loan_books,
                "stuck_campaigns": stuck_campaigns,
                "sync_health": "OK" if (missing_loan_books == 0 and stuck_campaigns == 0) else "ISSUES_DETECTED"
            }
        
        except Exception as e:
            logger.error(f"Error getting sync status: {e}")
            return {"error": str(e)}

# Convenience functions
def get_sync_service() -> SyncService:
    """Get sync service instance"""
    return SyncService()

def run_february_allocation_fix():
    """Run the full fix for February allocation errors"""
    sync_service = get_sync_service()
    return sync_service.run_full_sync()

if __name__ == "__main__":
    # Run the full sync to fix February allocation errors
    print("Running February 2026 Allocation Error Fix...")
    print("=" * 50)
    
    results = run_february_allocation_fix()
    
    print(f"Overall Success: {results['overall_success']}")
    print(f"SMFG Applications Synced: {results['smfg_sync'].get('synced_to_cm', 0)}")
    print(f"Campaigns Fixed: {results['campaign_fixes'].get('campaigns_fixed', 0)}")
    print(f"Loan Books Assigned: {results['loan_book_validation'].get('loan_books_assigned', 0)}")
    
    if not results['overall_success']:
        print("\nErrors encountered:")
        for error in results['smfg_sync'].get('errors', []):
            print(f"  - {error}")
        for error in results['campaign_fixes'].get('errors', []):
            print(f"  - {error}")
        for error in results['loan_book_validation'].get('errors', []):
            print(f"  - {error}")