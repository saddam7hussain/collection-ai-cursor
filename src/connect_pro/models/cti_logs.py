"""
CTI logging models for troubleshooting Connect Pro issues
"""
from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey, JSON
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from datetime import datetime

Base = declarative_base()


class CTILoginLog(Base):
    """CTI login logs for tracking agent login activities"""
    
    __tablename__ = "cti_login_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("agents.agent_id"), nullable=False, index=True)
    event_type = Column(String(50), nullable=False)  # login, logout, status_change
    status_from = Column(String(50))
    status_to = Column(String(50))
    ip_address = Column(String(45))  # Support IPv6
    user_agent = Column(Text)
    session_id = Column(String(255), index=True)
    response_code = Column(Integer)
    response_message = Column(Text)
    error_details = Column(JSON)
    created_at = Column(DateTime, default=func.now(), index=True)
    
    # Relationships
    agent = relationship("Agent", back_populates="login_logs")
    
    def __repr__(self):
        return f"<CTILoginLog(agent_id={self.agent_id}, event='{self.event_type}', time='{self.created_at}')>"


class CTINonLoginLog(Base):
    """CTI non-login logs for tracking other CTI activities"""
    
    __tablename__ = "cti_non_login_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("agents.agent_id"), nullable=False, index=True)
    event_type = Column(String(50), nullable=False)  # call_start, call_end, break, etc.
    campaign_id = Column(String(50), index=True)
    call_id = Column(String(255), index=True)
    customer_number = Column(String(50))
    event_data = Column(JSON)
    ip_address = Column(String(45))
    response_code = Column(Integer)
    response_message = Column(Text)
    error_details = Column(JSON)
    created_at = Column(DateTime, default=func.now(), index=True)
    
    # Relationships  
    agent = relationship("Agent", back_populates="non_login_logs")
    
    def __repr__(self):
        return f"<CTINonLoginLog(agent_id={self.agent_id}, event='{self.event_type}', time='{self.created_at}')>"


class CTISaveAgentError(Base):
    """CTI save agent errors for tracking agent registration issues"""
    
    __tablename__ = "cti_save_agent_errs"
    
    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("agents.agent_id"), nullable=False, index=True)
    operation_type = Column(String(50), nullable=False)  # create, update, delete
    error_code = Column(String(50))
    error_message = Column(Text)
    error_details = Column(JSON)
    request_data = Column(JSON)  # Store the original request that failed
    retry_count = Column(Integer, default=0)
    resolved = Column(String(10), default="false")  # false, true, partial
    ip_address = Column(String(45))
    created_at = Column(DateTime, default=func.now(), index=True)
    
    # Relationships
    agent = relationship("Agent", back_populates="save_agent_errors")
    
    def __repr__(self):
        return f"<CTISaveAgentError(agent_id={self.agent_id}, error='{self.error_code}', time='{self.created_at}')>"