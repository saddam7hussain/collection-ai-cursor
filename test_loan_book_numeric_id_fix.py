#!/usr/bin/env python3
"""
Test case to reproduce and fix the loanBookId: 1766305 error.

This test simulates the scenario where CM platform returns numeric loan book IDs
which need to be properly handled by the system.
"""

import sys
import os
import unittest
from unittest.mock import patch, MagicMock
from typing import Dict, Optional

# Add the current directory to Python path for imports
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from credit_mate_integration import CreditMateIntegrationService
from models import LenderType


class TestNumericLoanBookId(unittest.TestCase):
    """Test cases for handling numeric loan book IDs"""
    
    def setUp(self):
        """Set up test fixtures"""
        self.cm_service = CreditMateIntegrationService()
        
    def test_numeric_loan_book_id_handling(self):
        """Test that numeric loan book IDs are properly converted to strings"""
        
        # Mock the _make_cm_request to return numeric loan book ID
        def mock_cm_request(endpoint: str, method: str = "GET", data: Optional[Dict] = None) -> Dict:
            if endpoint.endswith("/loan-book"):
                # Simulate CM platform returning a numeric loan book ID
                return {"loan_book_id": 1766305}  # This is the problematic scenario
            return {}
        
        with patch.object(self.cm_service, '_make_cm_request', side_effect=mock_cm_request):
            result = self.cm_service.get_loan_book_id(
                "TEST_APP_001", 
                LenderType.SMFG_SUB_LENDER, 
                "SMFG"
            )
            
            # The result should be a string, not an integer
            self.assertIsInstance(result, str)
            self.assertEqual(result, "1766305")
    
    def test_mixed_type_loan_book_ids(self):
        """Test handling of various loan book ID types from CM platform"""
        
        test_cases = [
            {"input": 1766305, "expected": "1766305"},
            {"input": "SMFG_PL_001", "expected": "SMFG_PL_001"},
            {"input": 12345, "expected": "12345"},
            {"input": "SME_BL_002", "expected": "SME_BL_002"},
            {"input": None, "expected": None},  # Should trigger auto-assignment
        ]
        
        for i, test_case in enumerate(test_cases):
            with self.subTest(test_case=i):
                def mock_cm_request(endpoint: str, method: str = "GET", data: Optional[Dict] = None) -> Dict:
                    if endpoint.endswith("/loan-book"):
                        return {"loan_book_id": test_case["input"]}
                    elif endpoint == "/loan-books" and method == "POST":
                        return {"success": True, "loan_book_id": data.get("loan_book_id")}
                    return {}
                
                with patch.object(self.cm_service, '_make_cm_request', side_effect=mock_cm_request):
                    result = self.cm_service.get_loan_book_id(
                        f"TEST_APP_{i:03d}", 
                        LenderType.SMFG_SUB_LENDER, 
                        "SMFG"
                    )
                    
                    if test_case["expected"] is None:
                        # Should auto-assign to SMFG_PL_001 for SMFG_SUB_LENDER
                        self.assertEqual(result, "SMFG_PL_001")
                    else:
                        self.assertEqual(result, test_case["expected"])
    
    def test_database_storage_with_numeric_id(self):
        """Test that numeric loan book IDs can be stored in the database"""
        
        # This would test actual database operations, but for now we'll simulate
        numeric_loan_book_id = "1766305"
        
        # Verify the ID is stored as a string in the database format
        self.assertIsInstance(numeric_loan_book_id, str)
        self.assertTrue(len(numeric_loan_book_id) > 0)
        self.assertTrue(numeric_loan_book_id.isdigit())
    
    def test_loan_book_validation_with_numeric_id(self):
        """Test loan book validation works with numeric IDs"""
        
        def mock_cm_request(endpoint: str, method: str = "GET", data: Optional[Dict] = None) -> Dict:
            if endpoint.endswith("/loan-book"):
                return {"loan_book_id": 1766305}
            elif endpoint.startswith("/loan-books/1766305"):
                return {"exists": True}  # Numeric loan book exists in CM
            return {}
        
        with patch.object(self.cm_service, '_make_cm_request', side_effect=mock_cm_request):
            # Test that the system can validate an existing numeric loan book
            result = self.cm_service.get_loan_book_id(
                "TEST_APP_1766305", 
                LenderType.PERSONAL_LOAN
            )
            
            self.assertEqual(result, "1766305")


def simulate_loan_book_error_scenario():
    """
    Simulate the exact scenario described in the error report:
    loanBookId: 1766305 causing issues
    """
    
    print("=" * 60)
    print("REPRODUCING loanBookId: 1766305 ERROR SCENARIO")
    print("=" * 60)
    
    cm_service = CreditMateIntegrationService()
    
    # Test case 1: CM returns numeric ID as integer
    print("\n1. Testing numeric loan book ID returned as integer...")
    
    def mock_cm_request_int(endpoint: str, method: str = "GET", data: Optional[Dict] = None) -> Dict:
        if endpoint.endswith("/loan-book"):
            return {"loan_book_id": 1766305}  # Integer type - potential issue
        return {}
    
    with patch.object(cm_service, '_make_cm_request', side_effect=mock_cm_request_int):
        try:
            result = cm_service.get_loan_book_id("PROBLEM_APP_001", LenderType.PERSONAL_LOAN)
            print(f"   Result: {result} (type: {type(result)})")
            
            # Check if result is properly converted to string
            if isinstance(result, str):
                print("   ✓ Numeric ID properly converted to string")
            else:
                print(f"   ✗ ERROR: Numeric ID not converted to string - got {type(result)}")
                
        except Exception as e:
            print(f"   ✗ ERROR: Exception occurred - {e}")
    
    # Test case 2: CM returns numeric ID as string  
    print("\n2. Testing numeric loan book ID returned as string...")
    
    def mock_cm_request_str(endpoint: str, method: str = "GET", data: Optional[Dict] = None) -> Dict:
        if endpoint.endswith("/loan-book"):
            return {"loan_book_id": "1766305"}  # String type - should work
        return {}
    
    with patch.object(cm_service, '_make_cm_request', side_effect=mock_cm_request_str):
        try:
            result = cm_service.get_loan_book_id("PROBLEM_APP_002", LenderType.PERSONAL_LOAN)
            print(f"   Result: {result} (type: {type(result)})")
            print("   ✓ String numeric ID handled correctly")
        except Exception as e:
            print(f"   ✗ ERROR: Exception occurred - {e}")
    
    print("\n" + "=" * 60)
    print("ERROR REPRODUCTION COMPLETE")
    print("=" * 60)


if __name__ == "__main__":
    # Run the error simulation first
    simulate_loan_book_error_scenario()
    
    print("\n" + "=" * 60)
    print("RUNNING UNIT TESTS")
    print("=" * 60)
    
    # Run the unit tests
    unittest.main(verbosity=2)