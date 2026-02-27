"""
Agent related database models
"""
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from datetime import datetime
from typing import Optional

Base = declarative_base()


class Agent(Base):
    """Agent model matching the database schema from RCA queries"""
    
    __tablename__ = "agents"
    
    agent_id = Column(Integer, primary_key=True, index=True)
    cm_agent_id = Column(String(255), unique=True, index=True)  # CreditMate agent ID
    email = Column(String(255), unique=True, index=True, nullable=False)
    username = Column(String(255), index=True)
    phone = Column(String(50))
    supervisor = Column(Boolean, default=False)
    access_token = Column(Text)
    login_status = Column(String(50), default="offline")
    agent_status = Column(String(50), default="inactive") 
    is_active = Column(Boolean, default=True)
    dial_mode = Column(String(50), default="manual")
    vendor_comments = Column(Text)
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())
    
    # Relationships
    webrtc_details = relationship("AgentWebRTCDetails", back_populates="agent", uselist=False)
    login_logs = relationship("CTILoginLog", back_populates="agent")
    non_login_logs = relationship("CTINonLoginLog", back_populates="agent")
    save_agent_errors = relationship("CTISaveAgentError", back_populates="agent")
    
    @property
    def is_supervisor(self) -> bool:
        """Check if agent is a supervisor"""
        return bool(self.supervisor)
    
    @property
    def has_access_token(self) -> bool:
        """Check if agent has access token"""
        return self.access_token is not None
    
    @property
    def is_online(self) -> bool:
        """Check if agent is currently online"""
        return self.login_status == "online"
    
    def __repr__(self):
        return f"<Agent(id={self.agent_id}, email='{self.email}', status='{self.agent_status}')>"


class AgentWebRTCDetails(Base):
    """Agent WebRTC details for Connect Pro connectivity"""
    
    __tablename__ = "agent_webrtc_details"
    
    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("agents.agent_id"), unique=True, nullable=False)
    agent_webrtc_id = Column(String(255), index=True)
    agent_webrtc_server = Column(String(255))
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())
    
    # Relationships
    agent = relationship("Agent", back_populates="webrtc_details")
    
    def __repr__(self):
        return f"<AgentWebRTCDetails(agent_id={self.agent_id}, webrtc_id='{self.agent_webrtc_id}')>"