"""
Configuration settings for Credit Mate Allocation System
"""
import os
from pydantic import BaseSettings, Field
from typing import Optional


class Settings(BaseSettings):
    # Application settings
    app_name: str = "Credit Mate Allocation System"
    version: str = "1.0.0"
    debug: bool = Field(default=False, env="DEBUG")
    
    # Database settings
    database_url: str = Field(env="DATABASE_URL", default="postgresql://user:password@localhost/creditmate")
    
    # Redis settings
    redis_url: str = Field(env="REDIS_URL", default="redis://localhost:6379/0")
    
    # External API settings
    lms_api_url: str = Field(env="LMS_API_URL", default="https://lms.paytm.com/api/v1")
    cm_api_url: str = Field(env="CM_API_URL", default="https://creditmate.paytm.com/api/v1")
    
    # Authentication
    lms_api_key: Optional[str] = Field(env="LMS_API_KEY", default=None)
    cm_api_key: Optional[str] = Field(env="CM_API_KEY", default=None)
    
    # SMFG Sub_Lender specific settings
    smfg_sub_lender_id: str = Field(env="SMFG_SUB_LENDER_ID", default="SMFG_PERSONAL_LOAN")
    
    # Sync settings
    sync_batch_size: int = Field(env="SYNC_BATCH_SIZE", default=100)
    sync_interval_seconds: int = Field(env="SYNC_INTERVAL_SECONDS", default=300)  # 5 minutes
    
    # Monitoring
    enable_metrics: bool = Field(env="ENABLE_METRICS", default=True)
    log_level: str = Field(env="LOG_LEVEL", default="INFO")
    
    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()