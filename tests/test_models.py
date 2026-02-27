import unittest
from datetime import datetime
from pydantic import ValidationError

from src.models.kyc_address import (
    KYCAddress,
    KYCAddressRequest,
    KYCAddressResponse,
    DocumentRegenerationRequest,
    DocumentRegenerationResponse
)


class TestModels(unittest.TestCase):
    """Test cases for Pydantic models"""
    
    def test_kyc_address_model_valid(self):
        """Test valid KYC address model creation"""
        address = KYCAddress(
            lan="LA001234567890",
            flat_no="101",
            building="Sunshine Apartments",
            street_address="MG Road",
            area="Koramangala",
            landmark="Near Forum Mall",
            city="Bangalore",
            lender_state_id="KA",
            pincode="560095"
        )
        
        self.assertEqual(address.lan, "LA001234567890")
        self.assertEqual(address.city, "Bangalore")
        self.assertEqual(address.pincode, "560095")
    
    def test_kyc_address_model_optional_fields(self):
        """Test KYC address model with only required fields"""
        address = KYCAddress(lan="LA001234567890")
        
        self.assertEqual(address.lan, "LA001234567890")
        self.assertIsNone(address.flat_no)
        self.assertIsNone(address.city)
    
    def test_kyc_address_formatted_address(self):
        """Test formatted address generation"""
        address = KYCAddress(
            lan="LA001234567890",
            flat_no="101",
            building="Sunshine Apartments",
            street_address="MG Road",
            area="Koramangala",
            city="Bangalore",
            pincode="560095"
        )
        
        formatted = address.get_formatted_address()
        expected_parts = ["101", "Sunshine Apartments", "MG Road", "Koramangala", "Bangalore", "560095"]
        
        for part in expected_parts:
            self.assertIn(part, formatted)
    
    def test_kyc_address_formatted_address_with_none_values(self):
        """Test formatted address with None values"""
        address = KYCAddress(
            lan="LA001234567890",
            flat_no="101",
            building=None,
            street_address="MG Road",
            area=None,
            city="Bangalore",
            pincode="560095"
        )
        
        formatted = address.get_formatted_address()
        
        # Should contain non-None values
        self.assertIn("101", formatted)
        self.assertIn("MG Road", formatted)
        self.assertIn("Bangalore", formatted)
        self.assertIn("560095", formatted)
        
        # Should not contain None values (represented as empty strings in join)
        self.assertNotIn("None", formatted)
    
    def test_kyc_address_request_valid(self):
        """Test valid KYC address request"""
        request = KYCAddressRequest(
            lan_numbers=["LA001", "LA002", "LA003"]
        )
        
        self.assertEqual(len(request.lan_numbers), 3)
        self.assertIn("LA001", request.lan_numbers)
    
    def test_kyc_address_request_empty_list(self):
        """Test KYC address request with empty list"""
        request = KYCAddressRequest(lan_numbers=[])
        self.assertEqual(len(request.lan_numbers), 0)
    
    def test_kyc_address_response_valid(self):
        """Test valid KYC address response"""
        addresses = [
            KYCAddress(lan="LA001", city="Bangalore"),
            KYCAddress(lan="LA002", city="Mumbai")
        ]
        
        response = KYCAddressResponse(
            addresses=addresses,
            total_count=2,
            processed_at=datetime.now()
        )
        
        self.assertEqual(response.total_count, 2)
        self.assertEqual(len(response.addresses), 2)
        self.assertIsInstance(response.processed_at, datetime)
    
    def test_document_regeneration_request_valid(self):
        """Test valid document regeneration request"""
        request = DocumentRegenerationRequest(
            lan_numbers=["LA001", "LA002"],
            document_types=["loan_agreement", "noc"],
            include_address_details=True
        )
        
        self.assertEqual(len(request.lan_numbers), 2)
        self.assertEqual(len(request.document_types), 2)
        self.assertTrue(request.include_address_details)
    
    def test_document_regeneration_request_defaults(self):
        """Test document regeneration request with default values"""
        request = DocumentRegenerationRequest(
            lan_numbers=["LA001"]
        )
        
        self.assertEqual(len(request.lan_numbers), 1)
        self.assertIsNone(request.document_types)  # Default is None
        self.assertTrue(request.include_address_details)  # Default is True
    
    def test_document_regeneration_response_success(self):
        """Test successful document regeneration response"""
        response = DocumentRegenerationResponse(
            lan="LA001",
            status="success",
            documents_generated=["loan_agreement_LA001.pdf", "noc_LA001.pdf"],
            generated_at=datetime.now()
        )
        
        self.assertEqual(response.lan, "LA001")
        self.assertEqual(response.status, "success")
        self.assertEqual(len(response.documents_generated), 2)
        self.assertIsNone(response.error_message)
    
    def test_document_regeneration_response_failed(self):
        """Test failed document regeneration response"""
        response = DocumentRegenerationResponse(
            lan="LA001",
            status="failed",
            documents_generated=[],
            error_message="Database connection failed",
            generated_at=datetime.now()
        )
        
        self.assertEqual(response.status, "failed")
        self.assertEqual(len(response.documents_generated), 0)
        self.assertEqual(response.error_message, "Database connection failed")
    
    def test_kyc_address_invalid_lan_required(self):
        """Test that LAN is required in KYCAddress"""
        with self.assertRaises(ValidationError):
            KYCAddress()  # Missing required 'lan' field


if __name__ == '__main__':
    unittest.main()