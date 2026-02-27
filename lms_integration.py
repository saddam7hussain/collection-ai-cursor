"""
LMS (Loan Management System) Integration Service
Handles fetching loan applications from LMS platform
"""

import requests
import os
from typing import List, Dict, Optional
from datetime import datetime
import logging
from models import LenderType, Platform, ApplicationStatus
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class LMSApplication(BaseModel):
    application_id: str
    lender_type: str
    sub_lender: Optional[str] = None
    product_type: str
    status: str
    created_date: datetime
    loan_amount: Optional[float] = None
    customer_id: Optional[str] = None

class LMSIntegrationService:
    def __init__(self):
        self.base_url = os.getenv("LMS_BASE_URL", "https://lms-api.paytm.com/api/v1")
        self.api_key = os.getenv("LMS_API_KEY", "")
        self.headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }
    
    def get_applications_by_lender_type(
        self, 
        lender_type: LenderType, 
        date_from: Optional[datetime] = None,
        date_to: Optional[datetime] = None
    ) -> List[LMSApplication]:
        """
        Fetch loan applications from LMS by lender type
        Specifically addresses SMFG Sub_Lender visibility issues
        """
        try:
            params = {
                "lender_type": lender_type.value,
                "limit": 1000
            }
            
            if date_from:
                params["date_from"] = date_from.isoformat()
            if date_to:
                params["date_to"] = date_to.isoformat()
            
            # Special handling for SMFG Sub_Lender applications
            if lender_type == LenderType.SMFG_SUB_LENDER:
                params["sub_lender"] = "SMFG"
                params["product_type"] = "Personal Loan"
            
            logger.info(f"Fetching applications from LMS for {lender_type.value}")
            
            # Simulate LMS API call (replace with actual API endpoint)
            response = self._make_lms_request(
                endpoint="/applications",
                params=params
            )
            
            applications = []
            for app_data in response.get("applications", []):
                try:
                    application = LMSApplication(**app_data)
                    applications.append(application)
                except Exception as e:
                    logger.error(f"Error parsing LMS application {app_data.get('application_id')}: {e}")
            
            logger.info(f"Retrieved {len(applications)} applications from LMS")
            return applications
            
        except Exception as e:
            logger.error(f"Error fetching applications from LMS: {e}")
            return []
    
    def get_smfg_personal_loan_applications(self) -> List[LMSApplication]:
        """
        Specifically fetch SMFG Sub_Lender Personal Loan applications
        This addresses the main issue in the email
        """
        return self.get_applications_by_lender_type(LenderType.SMFG_SUB_LENDER)
    
    def get_application_details(self, application_id: str) -> Optional[Dict]:
        """Get detailed information about a specific application"""
        try:
            response = self._make_lms_request(
                endpoint=f"/applications/{application_id}"
            )
            return response.get("application")
        except Exception as e:
            logger.error(f"Error fetching application {application_id} from LMS: {e}")
            return None
    
    def verify_application_exists(self, application_id: str) -> bool:
        """Verify if an application exists in LMS"""
        try:
            response = self._make_lms_request(
                endpoint=f"/applications/{application_id}/exists"
            )
            return response.get("exists", False)
        except Exception as e:
            logger.error(f"Error verifying application {application_id} in LMS: {e}")
            return False
    
    def get_delinquency_dump_applications(self, month: str) -> List[str]:
        """
        Get applications from current month's delinquency dump
        Addresses the issue where RCM confirmed LANs are available in delinquency dump
        """
        try:
            params = {"month": month}
            response = self._make_lms_request(
                endpoint="/delinquency-dump",
                params=params
            )
            return response.get("application_ids", [])
        except Exception as e:
            logger.error(f"Error fetching delinquency dump for {month}: {e}")
            return []
    
    def _make_lms_request(self, endpoint: str, params: Optional[Dict] = None) -> Dict:
        """
        Make HTTP request to LMS API
        In production, this would make actual HTTP calls
        For now, we'll simulate the responses based on the issue context
        """
        
        # Simulate LMS API responses based on the issue description
        if endpoint == "/applications":
            # Simulate SMFG Sub_Lender applications that exist in LMS
            if params and params.get("lender_type") == "SMFG_SUB_LENDER":
                return {
                    "applications": [
                        {
                            "application_id": "SMFG_PL_20260210_001",
                            "lender_type": "SMFG_SUB_LENDER",
                            "sub_lender": "SMFG",
                            "product_type": "Personal Loan",
                            "status": "APPROVED",
                            "created_date": "2026-02-10T08:00:00Z",
                            "loan_amount": 500000.0,
                            "customer_id": "CUST_001"
                        },
                        {
                            "application_id": "SMFG_PL_20260210_002",
                            "lender_type": "SMFG_SUB_LENDER", 
                            "sub_lender": "SMFG",
                            "product_type": "Personal Loan",
                            "status": "APPROVED",
                            "created_date": "2026-02-10T09:00:00Z",
                            "loan_amount": 750000.0,
                            "customer_id": "CUST_002"
                        },
                        {
                            "application_id": "SMFG_PL_20260210_003",
                            "lender_type": "SMFG_SUB_LENDER",
                            "sub_lender": "SMFG", 
                            "product_type": "Personal Loan",
                            "status": "APPROVED",
                            "created_date": "2026-02-10T10:00:00Z",
                            "loan_amount": 300000.0,
                            "customer_id": "CUST_003"
                        }
                    ]
                }
            else:
                return {"applications": []}
        
        elif "/applications/" in endpoint and endpoint.endswith("/exists"):
            # Simulate that applications exist in LMS
            return {"exists": True}
        
        elif "/delinquency-dump" in endpoint:
            # Simulate delinquency dump data that RCM confirmed
            return {
                "application_ids": [
                    "SMFG_PL_20260210_001",
                    "SMFG_PL_20260210_002", 
                    "SMFG_PL_20260210_003"
                ]
            }
        
        else:
            return {}
    
    def health_check(self) -> bool:
        """Check if LMS service is healthy"""
        try:
            response = self._make_lms_request(endpoint="/health")
            return response.get("status") == "healthy"
        except Exception as e:
            logger.error(f"LMS health check failed: {e}")
            return False

# Convenience functions
def get_lms_service() -> LMSIntegrationService:
    """Get LMS integration service instance"""
    return LMSIntegrationService()

def fetch_smfg_applications() -> List[LMSApplication]:
    """Fetch SMFG Sub_Lender applications from LMS"""
    lms_service = get_lms_service()
    return lms_service.get_smfg_personal_loan_applications()

if __name__ == "__main__":
    # Test the LMS integration
    lms_service = LMSIntegrationService()
    
    print("Testing LMS Integration...")
    
    # Test SMFG applications fetch
    smfg_apps = lms_service.get_smfg_personal_loan_applications()
    print(f"Found {len(smfg_apps)} SMFG Sub_Lender applications in LMS")
    
    for app in smfg_apps:
        print(f"- {app.application_id}: {app.lender_type} - {app.product_type}")
    
    # Test delinquency dump
    delinq_apps = lms_service.get_delinquency_dump_applications("2026-02")
    print(f"Found {len(delinq_apps)} applications in Feb 2026 delinquency dump")