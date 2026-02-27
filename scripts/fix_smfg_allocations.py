#!/usr/bin/env python3
"""
Script to specifically fix SMFG Sub_Lender allocation issues
Addresses the core problem mentioned in the GitHub issue
"""
import asyncio
import sys
import os
from datetime import datetime, timedelta
from typing import List, Dict

# Add project root to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from src.core.database import SessionLocal, init_db
from src.services.sync_service import SyncService
from src.models.schemas import LoanApplication, AllocationRecord, LenderType, ProductType
from src.utils.logger import configure_logging, get_logger

configure_logging()
logger = get_logger(__name__)


class SMFGAllocationFixer:
    """Specialized fixer for SMFG Sub_Lender allocation issues"""
    
    def __init__(self):
        self.sync_service = SyncService()
        self.db = SessionLocal()
    
    def __del__(self):
        if hasattr(self, 'db'):
            self.db.close()
    
    async def diagnose_smfg_issues(self) -> Dict:
        """Diagnose SMFG Sub_Lender specific issues"""
        logger.info("Diagnosing SMFG Sub_Lender issues...")
        
        # Get all SMFG applications
        smfg_apps = self.db.query(LoanApplication).filter(
            LoanApplication.lender_type == LenderType.SMFG_SUB_LENDER.value
        ).all()
        
        issues = {
            "total_smfg_applications": len(smfg_apps),
            "missing_loan_book_ids": [],
            "lms_visible_cm_invisible": [],
            "failed_sync": [],
            "stuck_allocations": [],
            "personal_loan_issues": []
        }
        
        for app in smfg_apps:
            # Check for missing loan book IDs
            if not app.loan_book_id:
                issues["missing_loan_book_ids"].append({
                    "application_id": app.application_id,
                    "product_type": app.product_type,
                    "created_at": app.created_at.isoformat()
                })
            
            # Check for LMS visible but CM invisible
            if app.lms_visible and not app.cm_visible:
                issues["lms_visible_cm_invisible"].append({
                    "application_id": app.application_id,
                    "sync_status": app.sync_status,
                    "error_message": app.error_message
                })
            
            # Check for failed sync
            if app.sync_status == "failed":
                issues["failed_sync"].append({
                    "application_id": app.application_id,
                    "error_message": app.error_message,
                    "updated_at": app.updated_at.isoformat()
                })
            
            # Check for personal loan specific issues
            if app.product_type == ProductType.PERSONAL_LOAN.value:
                issues["personal_loan_issues"].append({
                    "application_id": app.application_id,
                    "loan_book_id": app.loan_book_id,
                    "cm_visible": app.cm_visible,
                    "sync_status": app.sync_status
                })
        
        # Check for stuck allocations related to SMFG
        cutoff_time = datetime.utcnow() - timedelta(hours=1)
        stuck_allocations = self.db.query(AllocationRecord).join(
            LoanApplication, AllocationRecord.application_id == LoanApplication.application_id
        ).filter(
            LoanApplication.lender_type == LenderType.SMFG_SUB_LENDER.value,
            AllocationRecord.status == "initiated",
            AllocationRecord.created_at < cutoff_time
        ).all()
        
        for allocation in stuck_allocations:
            issues["stuck_allocations"].append({
                "campaign_id": allocation.campaign_id,
                "application_id": allocation.application_id,
                "created_at": allocation.created_at.isoformat(),
                "retry_count": allocation.retry_count
            })
        
        logger.info(f"SMFG diagnosis completed: {issues}")
        return issues
    
    async def fix_missing_loan_book_ids(self) -> Dict:
        """Fix applications missing loan book IDs"""
        logger.info("Fixing missing loan book IDs for SMFG applications...")
        
        apps_without_loan_book_ids = self.db.query(LoanApplication).filter(
            LoanApplication.lender_type == LenderType.SMFG_SUB_LENDER.value,
            LoanApplication.loan_book_id.is_(None)
        ).all()
        
        fixed_count = 0
        errors = []
        
        for app in apps_without_loan_book_ids:
            try:
                # Generate loan book ID
                loan_book_id = self.sync_service.loan_book_service.generate_loan_book_id(
                    app.application_id,
                    app.lender_type,
                    app.product_type
                )
                
                app.loan_book_id = loan_book_id
                app.updated_at = datetime.utcnow()
                
                fixed_count += 1
                logger.info(f"Generated loan book ID for {app.application_id}: {loan_book_id}")
                
            except Exception as e:
                error_msg = f"Failed to fix {app.application_id}: {str(e)}"
                errors.append(error_msg)
                logger.error(error_msg)
        
        self.db.commit()
        
        return {
            "total_processed": len(apps_without_loan_book_ids),
            "fixed_count": fixed_count,
            "errors": errors
        }
    
    async def force_sync_to_cm(self, application_ids: List[str] = None) -> Dict:
        """Force sync specific applications to CM"""
        logger.info("Force syncing SMFG applications to CM...")
        
        query = self.db.query(LoanApplication).filter(
            LoanApplication.lender_type == LenderType.SMFG_SUB_LENDER.value,
            LoanApplication.cm_visible == False
        )
        
        if application_ids:
            query = query.filter(LoanApplication.application_id.in_(application_ids))
        
        apps_to_sync = query.all()
        
        synced_count = 0
        failed_count = 0
        errors = []
        
        for app in apps_to_sync:
            try:
                # Ensure loan book ID exists
                if not app.loan_book_id:
                    app.loan_book_id = self.sync_service.loan_book_service.generate_loan_book_id(
                        app.application_id,
                        app.lender_type,
                        app.product_type
                    )
                
                # Create LMS data mock for sync
                from src.models.schemas import LMSApplicationData
                lms_data = LMSApplicationData(
                    application_id=app.application_id,
                    lender_name=app.lender_type,
                    product_type=app.product_type,
                    loan_amount=float(app.amount or 0),
                    application_status="active",
                    created_date=app.created_at.isoformat(),
                    loan_book_reference=app.loan_book_id
                )
                
                # Force register in CM
                await self.sync_service._register_in_cm(self.db, app, lms_data)
                
                synced_count += 1
                logger.info(f"Successfully synced {app.application_id} to CM")
                
            except Exception as e:
                failed_count += 1
                error_msg = f"Failed to sync {app.application_id}: {str(e)}"
                errors.append(error_msg)
                logger.error(error_msg)
        
        return {
            "total_processed": len(apps_to_sync),
            "synced_count": synced_count,
            "failed_count": failed_count,
            "errors": errors
        }
    
    async def fix_stuck_allocations_for_campaign(self, campaign_id: str) -> Dict:
        """Fix stuck allocations for a specific campaign"""
        logger.info(f"Fixing stuck allocations for campaign {campaign_id}...")
        
        stuck_allocations = self.db.query(AllocationRecord).filter(
            AllocationRecord.campaign_id == campaign_id,
            AllocationRecord.status == "initiated"
        ).all()
        
        fixed_count = 0
        failed_count = 0
        errors = []
        
        for allocation in stuck_allocations:
            try:
                await self.sync_service._retry_allocation(self.db, allocation)
                fixed_count += 1
                logger.info(f"Fixed allocation for {allocation.application_id}")
                
            except Exception as e:
                failed_count += 1
                error_msg = f"Failed to fix allocation {allocation.id}: {str(e)}"
                errors.append(error_msg)
                logger.error(error_msg)
        
        return {
            "campaign_id": campaign_id,
            "total_stuck": len(stuck_allocations),
            "fixed_count": fixed_count,
            "failed_count": failed_count,
            "errors": errors
        }
    
    async def run_comprehensive_fix(self) -> Dict:
        """Run comprehensive fix for all SMFG issues"""
        logger.info("Starting comprehensive SMFG allocation fix...")
        
        results = {
            "start_time": datetime.utcnow().isoformat(),
            "diagnosis": {},
            "loan_book_fix": {},
            "cm_sync": {},
            "stuck_allocations": {},
            "summary": {}
        }
        
        # Step 1: Diagnose issues
        results["diagnosis"] = await self.diagnose_smfg_issues()
        
        # Step 2: Fix missing loan book IDs
        results["loan_book_fix"] = await self.fix_missing_loan_book_ids()
        
        # Step 3: Force sync to CM
        results["cm_sync"] = await self.force_sync_to_cm()
        
        # Step 4: Fix stuck allocations
        stuck_campaigns = set()
        for allocation in results["diagnosis"]["stuck_allocations"]:
            stuck_campaigns.add(allocation["campaign_id"])
        
        campaign_fixes = {}
        for campaign_id in stuck_campaigns:
            campaign_fixes[campaign_id] = await self.fix_stuck_allocations_for_campaign(campaign_id)
        
        results["stuck_allocations"] = campaign_fixes
        
        # Generate summary
        results["summary"] = {
            "total_issues_found": len(results["diagnosis"]["missing_loan_book_ids"]) + 
                                len(results["diagnosis"]["lms_visible_cm_invisible"]) +
                                len(results["diagnosis"]["stuck_allocations"]),
            "loan_book_ids_fixed": results["loan_book_fix"]["fixed_count"],
            "applications_synced": results["cm_sync"]["synced_count"],
            "allocations_fixed": sum(fix["fixed_count"] for fix in campaign_fixes.values()),
            "end_time": datetime.utcnow().isoformat()
        }
        
        logger.info(f"Comprehensive fix completed: {results['summary']}")
        return results


async def main():
    """Main function"""
    if len(sys.argv) > 1:
        command = sys.argv[1]
    else:
        command = "comprehensive"
    
    # Initialize database
    init_db()
    
    fixer = SMFGAllocationFixer()
    
    try:
        if command == "diagnose":
            result = await fixer.diagnose_smfg_issues()
            print("=== SMFG Issues Diagnosis ===")
            for key, value in result.items():
                print(f"{key}: {value}")
        
        elif command == "fix-loan-book-ids":
            result = await fixer.fix_missing_loan_book_ids()
            print("=== Loan Book ID Fix Results ===")
            print(f"Fixed: {result['fixed_count']}")
            print(f"Errors: {len(result['errors'])}")
        
        elif command == "sync-to-cm":
            result = await fixer.force_sync_to_cm()
            print("=== CM Sync Results ===")
            print(f"Synced: {result['synced_count']}")
            print(f"Failed: {result['failed_count']}")
        
        elif command == "fix-campaign":
            if len(sys.argv) < 3:
                print("Usage: python fix_smfg_allocations.py fix-campaign <campaign_id>")
                sys.exit(1)
            
            campaign_id = sys.argv[2]
            result = await fixer.fix_stuck_allocations_for_campaign(campaign_id)
            print(f"=== Campaign {campaign_id} Fix Results ===")
            print(f"Fixed: {result['fixed_count']}")
            print(f"Failed: {result['failed_count']}")
        
        else:  # comprehensive
            result = await fixer.run_comprehensive_fix()
            print("=== Comprehensive SMFG Fix Completed ===")
            print(f"Total issues found: {result['summary']['total_issues_found']}")
            print(f"Loan book IDs fixed: {result['summary']['loan_book_ids_fixed']}")
            print(f"Applications synced: {result['summary']['applications_synced']}")
            print(f"Allocations fixed: {result['summary']['allocations_fixed']}")
    
    finally:
        del fixer


if __name__ == "__main__":
    asyncio.run(main())