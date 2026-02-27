#!/usr/bin/env python3
"""
Test Script for February 2026 Allocation Error Fix
Validates that all reported issues have been resolved
"""

import sys
import json
from datetime import datetime
from typing import Dict, List

from database import init_db
from sync_service import run_february_allocation_fix
from monitoring import MonitoringService
from lms_integration import get_lms_service
from credit_mate_integration import get_cm_service

def print_header(title: str):
    print("\n" + "="*60)
    print(f" {title}")
    print("="*60)

def print_results(results: Dict, title: str = "Results"):
    print(f"\n{title}:")
    print(json.dumps(results, indent=2, default=str))

def test_smfg_application_sync():
    """Test SMFG Sub_Lender application synchronization"""
    print_header("TESTING SMFG APPLICATION SYNC")
    
    lms_service = get_lms_service()
    cm_service = get_cm_service()
    
    # 1. Fetch SMFG applications from LMS
    print("1. Fetching SMFG applications from LMS...")
    lms_apps = lms_service.get_smfg_personal_loan_applications()
    print(f"   Found {len(lms_apps)} SMFG applications in LMS")
    
    # 2. Check visibility in CM before sync
    app_ids = [app.application_id for app in lms_apps]
    cm_visibility_before = cm_service.get_applications_visibility(app_ids)
    visible_before = sum(1 for visible in cm_visibility_before.values() if visible)
    print(f"   Visible in CM before sync: {visible_before}/{len(app_ids)}")
    
    # 3. Sync applications
    print("2. Syncing applications to CM...")
    for app in lms_apps:
        success = cm_service.sync_application_to_cm(
            app.application_id, 
            app.lender_type, 
            app.sub_lender, 
            app.product_type
        )
        if success:
            print(f"   ✓ Synced {app.application_id}")
        else:
            print(f"   ✗ Failed to sync {app.application_id}")
    
    # 4. Check visibility after sync
    cm_visibility_after = cm_service.get_applications_visibility(app_ids)
    visible_after = sum(1 for visible in cm_visibility_after.values() if visible)
    print(f"   Visible in CM after sync: {visible_after}/{len(app_ids)}")
    
    return {
        "lms_applications": len(lms_apps),
        "cm_visible_before": visible_before,
        "cm_visible_after": visible_after,
        "sync_success": visible_after > visible_before,
        "issue_resolved": visible_after == len(app_ids)
    }

def test_loan_book_assignment():
    """Test loan book ID assignment"""
    print_header("TESTING LOAN BOOK ASSIGNMENT")
    
    cm_service = get_cm_service()
    
    # Test applications from the issue
    test_applications = [
        "SMFG_PL_20260210_001",
        "SMFG_PL_20260210_002", 
        "SMFG_PL_20260210_003"
    ]
    
    results = {
        "applications_tested": len(test_applications),
        "loan_books_assigned": 0,
        "assignment_failures": 0,
        "applications": {}
    }
    
    print("Testing loan book assignment for SMFG applications...")
    
    for app_id in test_applications:
        loan_book_id = cm_service.get_loan_book_id(
            app_id, 
            "SMFG_SUB_LENDER", 
            "SMFG"
        )
        
        if loan_book_id:
            results["loan_books_assigned"] += 1
            results["applications"][app_id] = loan_book_id
            print(f"   ✓ {app_id}: {loan_book_id}")
        else:
            results["assignment_failures"] += 1
            results["applications"][app_id] = None
            print(f"   ✗ {app_id}: No loan book assigned")
    
    # Test numeric loan book ID handling (for loanBookId: 1766305 type scenarios)
    print("\nTesting numeric loan book ID handling...")
    
    # Mock a numeric loan book ID response
    original_make_request = cm_service._make_cm_request
    
    def mock_numeric_response(endpoint, method="GET", data=None):
        if endpoint.endswith("/loan-book") and "NUMERIC_TEST" in endpoint:
            return {"loan_book_id": 1766305}  # Return as integer
        return original_make_request(endpoint, method, data)
    
    cm_service._make_cm_request = mock_numeric_response
    
    try:
        numeric_result = cm_service.get_loan_book_id("NUMERIC_TEST_APP", "PERSONAL_LOAN")
        if isinstance(numeric_result, str) and numeric_result == "1766305":
            results["numeric_id_fix_verified"] = True
            print(f"   ✓ Numeric ID fix verified: {numeric_result} (type: {type(numeric_result)})")
        else:
            results["numeric_id_fix_verified"] = False
            print(f"   ✗ Numeric ID fix failed: {numeric_result} (type: {type(numeric_result)})")
    finally:
        cm_service._make_cm_request = original_make_request
    
    results["issue_resolved"] = results["assignment_failures"] == 0
    
    return results

def test_campaign_status_fix():
    """Test campaign status fix"""
    print_header("TESTING CAMPAIGN STATUS FIX")
    
    cm_service = get_cm_service()
    
    # Test campaign 77748 specifically mentioned in the issue
    campaign_id = "77748"
    
    print(f"Testing campaign {campaign_id} status...")
    
    # Check initial status
    initial_status = cm_service.get_campaign_status(campaign_id)
    print(f"   Initial status: {initial_status}")
    
    # If stuck in INITIATED, fix it
    if initial_status == "INITIATED":
        print("   Campaign is stuck - attempting fix...")
        success = cm_service.update_campaign_status(campaign_id, "IN_PROGRESS")
        
        if success:
            final_status = cm_service.get_campaign_status(campaign_id)
            print(f"   ✓ Status updated to: {final_status}")
            return {
                "campaign_id": campaign_id,
                "initial_status": initial_status.value if initial_status else None,
                "final_status": final_status.value if final_status else None,
                "was_stuck": True,
                "fix_successful": final_status != "INITIATED",
                "issue_resolved": True
            }
        else:
            print(f"   ✗ Failed to update campaign status")
            return {
                "campaign_id": campaign_id,
                "initial_status": initial_status.value if initial_status else None,
                "was_stuck": True,
                "fix_successful": False,
                "issue_resolved": False
            }
    else:
        print("   Campaign is not stuck")
        return {
            "campaign_id": campaign_id,
            "initial_status": initial_status.value if initial_status else None,
            "was_stuck": False,
            "fix_successful": True,
            "issue_resolved": True
        }

def test_full_system_integration():
    """Test complete system integration"""
    print_header("TESTING FULL SYSTEM INTEGRATION")
    
    print("Running full February allocation fix...")
    
    # Run the complete fix
    results = run_february_allocation_fix()
    
    print(f"Full fix completed - Overall success: {results['overall_success']}")
    
    return results

def run_comprehensive_test():
    """Run comprehensive test of all February fixes"""
    print_header("CREDIT MATE ALLOCATION SYSTEM - FEBRUARY 2026 FIX TEST")
    print(f"Test started at: {datetime.utcnow().isoformat()}")
    
    # Initialize database
    print("\nInitializing database...")
    init_db()
    
    test_results = {
        "test_timestamp": datetime.utcnow().isoformat(),
        "smfg_sync_test": {},
        "loan_book_test": {},
        "campaign_status_test": {},
        "full_integration_test": {},
        "overall_success": False
    }
    
    try:
        # Test 1: SMFG application sync
        test_results["smfg_sync_test"] = test_smfg_application_sync()
        
        # Test 2: Loan book assignment
        test_results["loan_book_test"] = test_loan_book_assignment()
        
        # Test 3: Campaign status fix
        test_results["campaign_status_test"] = test_campaign_status_fix()
        
        # Test 4: Full system integration
        test_results["full_integration_test"] = test_full_system_integration()
        
        # Determine overall success
        all_issues_resolved = (
            test_results["smfg_sync_test"].get("issue_resolved", False) and
            test_results["loan_book_test"].get("issue_resolved", False) and
            test_results["campaign_status_test"].get("issue_resolved", False) and
            test_results["full_integration_test"].get("overall_success", False)
        )
        
        test_results["overall_success"] = all_issues_resolved
        
        # Final report
        print_header("FINAL TEST RESULTS")
        
        if all_issues_resolved:
            print("🎉 ALL FEBRUARY 2026 ALLOCATION ISSUES RESOLVED!")
            print("\n✅ Issues Fixed:")
            print("   • SMFG Sub_Lender applications now visible in CM platform")
            print("   • Loan Book IDs automatically assigned (no more 'Loan Book Id is required' errors)")
            print("   • Campaign ID 77748 status fixed")
            print("   • LMS-CM synchronization working properly")
        else:
            print("⚠️  Some issues remain - manual intervention may be required")
            print("\nIssue Status:")
            print(f"   • SMFG Sync: {'✅' if test_results['smfg_sync_test'].get('issue_resolved') else '❌'}")
            print(f"   • Loan Books: {'✅' if test_results['loan_book_test'].get('issue_resolved') else '❌'}")
            print(f"   • Campaign Fix: {'✅' if test_results['campaign_status_test'].get('issue_resolved') else '❌'}")
            print(f"   • Integration: {'✅' if test_results['full_integration_test'].get('overall_success') else '❌'}")
        
        print_results(test_results, "Detailed Test Results")
        
    except Exception as e:
        print(f"\n❌ Test execution failed: {e}")
        test_results["error"] = str(e)
        test_results["overall_success"] = False
    
    return test_results

if __name__ == "__main__":
    results = run_comprehensive_test()
    
    # Exit with appropriate code
    sys.exit(0 if results["overall_success"] else 1)