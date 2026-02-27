"""
Data models for Credit Mate Allocation System
Addresses Feb 2026 allocation errors and LMS-CM sync issues
"""

from sqlalchemy import Column, Integer, String, DateTime, Boolean, Text, ForeignKey, Enum as SQLEnum
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship
from datetime import datetime
from enum import Enum
from pydantic import BaseModel
from typing import Optional, List

Base = declarative_base()

class LenderType(str, Enum):
    SME = "SME"
    PERSONAL_LOAN = "PERSONAL_LOAN"
    BUSINESS_LOAN = "BUSINESS_LOAN"
    SMFG_SUB_LENDER = "SMFG_SUB_LENDER"

class ApplicationStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    ALLOCATED = "ALLOCATED"
    FAILED = "FAILED"

class CampaignStatus(str, Enum):
    INITIATED = "INITIATED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"

class Platform(str, Enum):
    LMS = "LMS"
    CM = "CM"
    BOTH = "BOTH"

# Database Models
class LoanBook(Base):
    __tablename__ = "loan_books"
    
    id = Column(Integer, primary_key=True, index=True)
    loan_book_id = Column(String, unique=True, index=True, nullable=False)
    lender_type = Column(SQLEnum(LenderType), nullable=False)
    sub_lender = Column(String, nullable=True)
    product_type = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationship
    applications = relationship("LoanApplication", back_populates="loan_book")

class LoanApplication(Base):
    __tablename__ = "loan_applications"
    
    id = Column(Integer, primary_key=True, index=True)
    application_id = Column(String, unique=True, index=True, nullable=False)
    loan_book_id = Column(String, ForeignKey("loan_books.loan_book_id"), nullable=True)
    lender_type = Column(SQLEnum(LenderType), nullable=False)
    sub_lender = Column(String, nullable=True)
    product_type = Column(String, nullable=False)
    status = Column(SQLEnum(ApplicationStatus), default=ApplicationStatus.PENDING)
    visible_in_lms = Column(Boolean, default=False)
    visible_in_cm = Column(Boolean, default=False)
    platform_source = Column(SQLEnum(Platform), default=Platform.LMS)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationship
    loan_book = relationship("LoanBook", back_populates="applications")

class AllocationCampaign(Base):
    __tablename__ = "allocation_campaigns"
    
    id = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(String, unique=True, index=True, nullable=False)
    name = Column(String, nullable=False)
    status = Column(SQLEnum(CampaignStatus), default=CampaignStatus.INITIATED)
    lender_type = Column(SQLEnum(LenderType), nullable=False)
    total_applications = Column(Integer, default=0)
    processed_applications = Column(Integer, default=0)
    failed_applications = Column(Integer, default=0)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class SyncLog(Base):
    __tablename__ = "sync_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    sync_type = Column(String, nullable=False)  # LMS_TO_CM, CM_TO_LMS, CAMPAIGN_STATUS
    application_id = Column(String, nullable=True)
    campaign_id = Column(String, nullable=True)
    success = Column(Boolean, default=False)
    error_message = Column(Text, nullable=True)
    sync_timestamp = Column(DateTime, default=datetime.utcnow)

# Pydantic Models for API
class LoanBookCreate(BaseModel):
    loan_book_id: str
    lender_type: LenderType
    sub_lender: Optional[str] = None
    product_type: str
    is_active: bool = True

class LoanBookResponse(BaseModel):
    id: int
    loan_book_id: str
    lender_type: LenderType
    sub_lender: Optional[str]
    product_type: str
    is_active: bool
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

class LoanApplicationCreate(BaseModel):
    application_id: str
    lender_type: LenderType
    sub_lender: Optional[str] = None
    product_type: str
    platform_source: Platform = Platform.LMS

class LoanApplicationResponse(BaseModel):
    id: int
    application_id: str
    loan_book_id: Optional[str]
    lender_type: LenderType
    sub_lender: Optional[str]
    product_type: str
    status: ApplicationStatus
    visible_in_lms: bool
    visible_in_cm: bool
    platform_source: Platform
    error_message: Optional[str]
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

class CampaignCreate(BaseModel):
    campaign_id: str
    name: str
    lender_type: LenderType

class CampaignResponse(BaseModel):
    id: int
    campaign_id: str
    name: str
    status: CampaignStatus
    lender_type: LenderType
    total_applications: int
    processed_applications: int
    failed_applications: int
    error_message: Optional[str]
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

class AllocationRequest(BaseModel):
    application_ids: List[str]
    campaign_id: str
    force_allocation: bool = False

class AllocationResponse(BaseModel):
    success: bool
    allocated_applications: List[str]
    failed_applications: List[str]
    errors: List[str]

class SyncStatus(BaseModel):
    lms_applications: int
    cm_applications: int
    synced_applications: int
    missing_loan_books: int
    stuck_campaigns: int