from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime


class KYCAddress(BaseModel):
    """Model for KYC address data"""
    lan: str  # Loan Application Number
    flat_no: Optional[str] = None
    building: Optional[str] = None
    street_address: Optional[str] = None
    area: Optional[str] = None
    landmark: Optional[str] = None
    city: Optional[str] = None
    lender_state_id: Optional[str] = None
    pincode: Optional[str] = None
    
    def get_formatted_address(self) -> str:
        """Returns formatted address string for document generation"""
        address_parts = [
            self.flat_no,
            self.building,
            self.street_address,
            self.area,
            self.landmark,
            self.city,
            self.pincode
        ]
        return ', '.join([part for part in address_parts if part and part.strip()])


class KYCAddressRequest(BaseModel):
    """Request model for KYC address queries"""
    lan_numbers: List[str]
    

class KYCAddressResponse(BaseModel):
    """Response model for KYC address queries"""
    addresses: List[KYCAddress]
    total_count: int
    processed_at: datetime
    

class DocumentRegenerationRequest(BaseModel):
    """Request model for loan document regeneration"""
    lan_numbers: List[str]
    document_types: Optional[List[str]] = None  # If None, regenerate all document types
    include_address_details: bool = True


class DocumentRegenerationResponse(BaseModel):
    """Response model for document regeneration"""
    lan: str
    status: str  # 'success', 'failed', 'pending'
    documents_generated: List[str]
    error_message: Optional[str] = None
    generated_at: datetime