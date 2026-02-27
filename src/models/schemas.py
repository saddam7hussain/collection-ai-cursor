"""
Data models and schemas for Credit Mate Allocation System
"""
from datetime import datetime
from enum import Enum
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, validator
from sqlalchemy import Column, Integer, String, DateTime, Text, Boolean, ForeignKey, Numeric
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship

Base = declarative_base()


class AllocationStatus(str, Enum):
    INITIATED = "initiated"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class LenderType(str, Enum):
    SMFG_SUB_LENDER = "SMFG_SUB_LENDER"
    OTHER = "OTHER"


class ProductType(str, Enum):
    PERSONAL_LOAN = "PERSONAL_LOAN"
    BUSINESS_LOAN = "BUSINESS_LOAN"
    SME_LOAN = "SME_LOAN"


# SQLAlchemy Models
class LoanApplication(Base):
    __tablename__ = "loan_applications"
    
    id = Column(Integer, primary_key=True, index=True)
    application_id = Column(String, unique=True, index=True, nullable=False)
    loan_book_id = Column(String, index=True)
    lender_type = Column(String, nullable=False)
    product_type = Column(String, nullable=False)
    amount = Column(Numeric(15, 2))
    status = Column(String, default="pending")
    lms_visible = Column(Boolean, default=True)
    cm_visible = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    sync_status = Column(String, default="pending")
    error_message = Column(Text)
    
    allocations = relationship("AllocationRecord", back_populates="loan_application")


class AllocationRecord(Base):
    __tablename__ = "allocation_records"
    
    id = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(String, index=True, nullable=False)
    application_id = Column(String, ForeignKey("loan_applications.application_id"))
    allocation_amount = Column(Numeric(15, 2))
    status = Column(String, default=AllocationStatus.INITIATED.value)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    allocated_at = Column(DateTime)
    error_message = Column(Text)
    retry_count = Column(Integer, default=0)
    
    loan_application = relationship("LoanApplication", back_populates="allocations")


class SyncLog(Base):
    __tablename__ = "sync_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    sync_type = Column(String, nullable=False)  # LMS_TO_CM, CM_STATUS_UPDATE, etc.
    application_id = Column(String, index=True)
    campaign_id = Column(String, index=True)
    status = Column(String, nullable=False)  # SUCCESS, FAILED, PARTIAL
    message = Column(Text)
    sync_time = Column(DateTime, default=datetime.utcnow)
    processing_time_ms = Column(Integer)


# Pydantic Schemas
class LoanApplicationBase(BaseModel):
    application_id: str
    lender_type: LenderType
    product_type: ProductType
    amount: Optional[float] = None
    loan_book_id: Optional[str] = None


class LoanApplicationCreate(LoanApplicationBase):
    pass


class LoanApplicationUpdate(BaseModel):
    loan_book_id: Optional[str] = None
    status: Optional[str] = None
    cm_visible: Optional[bool] = None
    sync_status: Optional[str] = None
    error_message: Optional[str] = None


class LoanApplicationResponse(LoanApplicationBase):
    id: int
    status: str
    lms_visible: bool
    cm_visible: bool
    created_at: datetime
    updated_at: datetime
    sync_status: str
    error_message: Optional[str] = None
    
    class Config:
        from_attributes = True


class AllocationRecordBase(BaseModel):
    campaign_id: str
    application_id: str
    allocation_amount: Optional[float] = None


class AllocationRecordCreate(AllocationRecordBase):
    pass


class AllocationRecordUpdate(BaseModel):
    status: Optional[AllocationStatus] = None
    allocated_at: Optional[datetime] = None
    error_message: Optional[str] = None
    retry_count: Optional[int] = None


class AllocationRecordResponse(AllocationRecordBase):
    id: int
    status: AllocationStatus
    created_at: datetime
    updated_at: datetime
    allocated_at: Optional[datetime] = None
    error_message: Optional[str] = None
    retry_count: int
    
    class Config:
        from_attributes = True


class SyncReport(BaseModel):
    total_applications: int
    synced_applications: int
    failed_applications: int
    pending_applications: int
    stuck_campaigns: List[str]
    sync_time: datetime
    issues: List[str]


class LMSApplicationData(BaseModel):
    """Data structure from LMS API"""
    application_id: str
    lender_name: str
    product_type: str
    loan_amount: float
    application_status: str
    created_date: str
    loan_book_reference: Optional[str] = None


class CMAllocationRequest(BaseModel):
    """Data structure for CM allocation API"""
    application_id: str
    loan_book_id: str
    campaign_id: str
    allocation_amount: float
    lender_type: str
    product_type: str


class ErrorResponse(BaseModel):
    error_code: str
    error_message: str
    details: Optional[Dict[str, Any]] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)


class HealthCheck(BaseModel):
    status: str
    timestamp: datetime
    version: str
    lms_connectivity: bool
    cm_connectivity: bool
    database_connectivity: bool
    redis_connectivity: bool