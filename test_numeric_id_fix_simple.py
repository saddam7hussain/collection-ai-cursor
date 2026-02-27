#!/usr/bin/env python3
"""
Simple test for the numeric loan book ID fix without database dependency
"""

import sys
import os
from unittest.mock import patch

# Add the current directory to Python path for imports
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from credit_mate_integration import CreditMateIntegrationService
from models import LenderType


def test_numeric_loan_book_id_fix():
    """Test the fix for loanBookId: 1766305 issue"""
    
    print("=" * 60)
    print("TESTING LOAN BOOK NUMERIC ID FIX")
    print("=" * 60)
    
    cm_service = CreditMateIntegrationService()
    
    # Test case 1: Integer loan book ID from CM platform
    print("\n1. Testing integer loan book ID handling...")
    
    def mock_cm_request_integer(endpoint: str, method: str = "GET", data=None):
        if endpoint.endswith("/loan-book"):
            return {"loan_book_id": 1766305}  # Integer - the problematic case
        elif endpoint.startswith("/loan-books/1766305"):
            return {"exists": True}
        return {}
    
    with patch.object(cm_service, '_make_cm_request', side_effect=mock_cm_request_integer):
        result = cm_service.get_loan_book_id("TEST_APP_1766305", LenderType.PERSONAL_LOAN)
        
        print(f"   Input: 1766305 (integer)")
        print(f"   Output: {result} (type: {type(result)})")
        
        if isinstance(result, str) and result == "1766305":
            print("   ✓ SUCCESS: Integer properly converted to string")
            test1_passed = True
        else:
            print(f"   ✗ FAILED: Expected string '1766305', got {type(result)} {result}")
            test1_passed = False
    
    # Test case 2: String loan book ID (should work as before)
    print("\n2. Testing string loan book ID handling...")
    
    def mock_cm_request_string(endpoint: str, method: str = "GET", data=None):
        if endpoint.endswith("/loan-book"):
            return {"loan_book_id": "SMFG_PL_001"}  # String - should work as before
        return {}
    
    with patch.object(cm_service, '_make_cm_request', side_effect=mock_cm_request_string):
        result = cm_service.get_loan_book_id("TEST_APP_STRING", LenderType.SMFG_SUB_LENDER)
        
        print(f"   Input: 'SMFG_PL_001' (string)")
        print(f"   Output: {result} (type: {type(result)})")
        
        if isinstance(result, str) and result == "SMFG_PL_001":
            print("   ✓ SUCCESS: String ID handled correctly")
            test2_passed = True
        else:
            print(f"   ✗ FAILED: Expected string 'SMFG_PL_001', got {type(result)} {result}")
            test2_passed = False
    
    # Test case 3: Mixed numeric IDs in allocation processing
    print("\n3. Testing allocation processing with numeric IDs...")
    
    def mock_cm_request_allocation(endpoint: str, method: str = "GET", data=None):
        if endpoint.endswith("/loan-book"):
            # Return different numeric IDs for different apps
            if "APP1" in endpoint:
                return {"loan_book_id": 1766305}
            elif "APP2" in endpoint: 
                return {"loan_book_id": 2023456}
            else:
                return {"loan_book_id": "GENERAL_001"}
        elif endpoint == "/allocations" and method == "POST":
            return {"success": True}
        return {}
    
    with patch.object(cm_service, '_make_cm_request', side_effect=mock_cm_request_allocation):
        # Test allocation processing with numeric IDs
        result = cm_service.process_allocation(["TEST_APP1", "TEST_APP2", "TEST_APP3"], "TEST_CAMPAIGN_001")
        
        # The allocation should succeed because numeric IDs are now properly handled
        if result and "success" in result and result["success"]:
            print("   ✓ SUCCESS: Allocation processing handles numeric IDs correctly")
            test3_passed = True
        else:
            print(f"   ✗ FAILED: Allocation processing failed: {result}")
            test3_passed = False
    
    # Summary
    print("\n" + "=" * 60)
    print("LOAN BOOK NUMERIC ID FIX TEST SUMMARY")
    print("=" * 60)
    
    all_tests_passed = test1_passed and test2_passed and test3_passed
    
    print(f"Test 1 (Integer ID conversion): {'PASSED' if test1_passed else 'FAILED'}")
    print(f"Test 2 (String ID handling):   {'PASSED' if test2_passed else 'FAILED'}")
    print(f"Test 3 (Allocation processing): {'PASSED' if test3_passed else 'FAILED'}")
    print(f"\nOverall Result: {'ALL TESTS PASSED' if all_tests_passed else 'SOME TESTS FAILED'}")
    
    if all_tests_passed:
        print("\n✓ The loanBookId: 1766305 error has been RESOLVED!")
        print("✓ System now properly handles numeric loan book IDs from CM platform")
    else:
        print("\n✗ The fix needs additional work")
    
    return all_tests_passed


if __name__ == "__main__":
    success = test_numeric_loan_book_id_fix()
    sys.exit(0 if success else 1)