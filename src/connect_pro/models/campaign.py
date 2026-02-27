"""
Campaign model for tracking agent assignments and Connect Pro availability
"""
from sqlalchemy import Column, Integer, String, DateTime, Text, Boolean, JSON
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.sql import func
from datetime import datetime

Base = declarative_base()


class Campaign(Base):
    """Campaign model for tracking campaigns where agents are assigned"""
    
    __tablename__ = "campaigns"
    
    id = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(String(50), unique=True, index=True, nullable=False)
    campaign_name = Column(String(255), nullable=False)
    campaign_type = Column(String(100))  # Hindi, Tamil, etc.
    lot_name = Column(String(255))  # e.g., "Hindi Retain & Flow Lot6"
    schedule_time = Column(String(50))  # e.g., "1:15pm"
    
    # Connect Pro settings
    connect_pro_enabled = Column(Boolean, default=True)
    connect_pro_required = Column(Boolean, default=False)
    
    # Campaign status
    status = Column(String(50), default="active")  # active, inactive, paused
    
    # Agent assignments (stored as JSON for flexibility)
    assigned_agents = Column(JSON)  # List of agent emails
    
    # Troubleshooting info
    known_issues = Column(Text)
    last_connectivity_check = Column(DateTime)
    connectivity_status = Column(String(50), default="unknown")  # good, poor, failed
    
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())
    
    def __repr__(self):
        return f"<Campaign(id='{self.campaign_id}', name='{self.campaign_name}', status='{self.status}')>"
    
    @property
    def is_active(self) -> bool:
        """Check if campaign is currently active"""
        return self.status == "active"
    
    @property
    def requires_connect_pro(self) -> bool:
        """Check if Connect Pro is required for this campaign"""
        return bool(self.connect_pro_required)