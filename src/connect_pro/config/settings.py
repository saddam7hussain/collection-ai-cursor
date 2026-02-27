"""
Configuration settings for Connect Pro diagnostic system
"""
from typing import List
from pydantic import BaseSettings, Field
from functools import lru_cache


class Settings(BaseSettings):
    """Application settings"""
    
    # Database Configuration
    database_url: str = Field(..., env="DATABASE_URL")
    database_pool_size: int = Field(20, env="DATABASE_POOL_SIZE")
    database_max_overflow: int = Field(30, env="DATABASE_MAX_OVERFLOW")
    
    # Redis Configuration
    redis_url: str = Field("redis://localhost:6379/0", env="REDIS_URL")
    
    # API Configuration
    api_host: str = Field("0.0.0.0", env="API_HOST")
    api_port: int = Field(8000, env="API_PORT")
    api_debug: bool = Field(False, env="API_DEBUG")
    
    # Connect Pro Configuration
    connect_pro_api_url: str = Field(..., env="CONNECT_PRO_API_URL")
    connect_pro_api_key: str = Field(..., env="CONNECT_PRO_API_KEY")
    connect_pro_timeout: int = Field(30, env="CONNECT_PRO_TIMEOUT")
    
    # CTI Configuration  
    cti_api_url: str = Field(..., env="CTI_API_URL")
    cti_api_key: str = Field(..., env="CTI_API_KEY")
    cti_timeout: int = Field(30, env="CTI_TIMEOUT")
    
    # IP Whitelisting
    allowed_agency_ips: List[str] = Field([], env="ALLOWED_AGENCY_IPS")
    whitelist_auto_update: bool = Field(True, env="WHITELIST_AUTO_UPDATE")
    
    # Monitoring Configuration
    health_check_interval: int = Field(60, env="HEALTH_CHECK_INTERVAL")
    alert_threshold_minutes: int = Field(5, env="ALERT_THRESHOLD_MINUTES")
    
    # Notification Configuration
    slack_webhook_url: str = Field("", env="SLACK_WEBHOOK_URL")
    email_alerts_enabled: bool = Field(False, env="EMAIL_ALERTS_ENABLED")
    
    class Config:
        env_file = ".env"
        case_sensitive = False


@lru_cache()
def get_settings() -> Settings:
    """Get cached application settings"""
    return Settings()