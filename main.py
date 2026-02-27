"""
Credit Mate Allocation System - Main FastAPI Application
Addresses February 2026 allocation errors and provides monitoring
"""

from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from typing import List, Dict, Optional
import logging
from datetime import datetime

from database import get_db, create_tables
from models import (
    LoanApplicationCreate, LoanApplicationResponse,
    LoanBookCreate, LoanBookResponse, 
    CampaignCreate, CampaignResponse,
    AllocationRequest, AllocationResponse,
    SyncStatus, LenderType, CampaignStatus
)
from sync_service import get_sync_service, run_february_allocation_fix
from allocation_service import get_allocation_service
from lms_integration import get_lms_service
from credit_mate_integration import get_cm_service

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize FastAPI app
app = FastAPI(
    title="Credit Mate Allocation System",
    description="Fixes February 2026 allocation errors and provides LMS-CM sync",
    version="1.0.0"
)

# Create tables on startup
@app.on_event("startup")
async def startup_event():
    create_tables()
    logger.info("Credit Mate Allocation System started")

# Health check endpoint
@app.get("/health")
async def health_check():
    """Health check endpoint"""
    try:
        lms_service = get_lms_service()
        cm_service = get_cm_service()
        
        lms_healthy = lms_service.health_check()
        cm_healthy = cm_service.health_check()
        
        overall_health = lms_healthy and cm_healthy
        
        return {
            "status": "healthy" if overall_health else "unhealthy",
            "timestamp": datetime.utcnow().isoformat(),
            "services": {
                "lms": "healthy" if lms_healthy else "unhealthy",
                "credit_mate": "healthy" if cm_healthy else "unhealthy"
            }
        }
    except Exception as e:
        logger.error(f"Health check failed: {e}")
        raise HTTPException(status_code=500, detail="Health check failed")

# MAIN ENDPOINT: Fix February allocation errors
@app.post("/fix-february-allocation-errors")
async def fix_february_allocation_errors(background_tasks: BackgroundTasks):
    """
    Main endpoint to fix February 2026 allocation errors
    Addresses all issues mentioned in the email chain
    """
    try:
        logger.info("Starting February allocation error fix...")
        
        # Run the fix in background
        background_tasks.add_task(run_february_allocation_fix)
        
        return {
            "message": "February allocation error fix initiated",
            "status": "processing",
            "timestamp": datetime.utcnow().isoformat(),
            "issues_addressed": [
                "SMFG Sub_Lender applications not visible in CM platform",
                "Missing Loan Book Id errors",
                "Campaign ID 77748 stuck in 'initiated' status",
                "LMS-CM synchronization issues"
            ]
        }
    except Exception as e:
        logger.error(f"Error initiating February allocation fix: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# SMFG specific endpoints
@app.post("/sync-smfg-applications")
async def sync_smfg_applications():
    """
    Sync SMFG Sub_Lender Personal Loan applications from LMS to CM
    Addresses the core visibility issue
    """
    try:
        sync_service = get_sync_service()
        results = sync_service.sync_smfg_applications()
        
        return {
            "message": "SMFG application sync completed",
            "results": results,
            "timestamp": datetime.utcnow().isoformat()
        }
    except Exception as e:
        logger.error(f"Error syncing SMFG applications: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/smfg-applications")
async def get_smfg_applications():
    """Get SMFG Sub_Lender applications from LMS"""
    try:
        lms_service = get_lms_service()
        applications = lms_service.get_smfg_personal_loan_applications()
        
        return {
            "applications": [app.dict() for app in applications],
            "count": len(applications),
            "timestamp": datetime.utcnow().isoformat()
        }
    except Exception as e:
        logger.error(f"Error fetching SMFG applications: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Campaign management endpoints
@app.get("/campaigns/{campaign_id}")
async def get_campaign(campaign_id: str):
    """Get campaign details"""
    try:
        allocation_service = get_allocation_service()
        summary = allocation_service.get_allocation_summary(campaign_id)
        
        if "error" in summary:
            raise HTTPException(status_code=404, detail=summary["error"])
        
        return summary
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting campaign {campaign_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.put("/campaigns/{campaign_id}/status")
async def update_campaign_status(campaign_id: str, new_status: CampaignStatus):
    """
    Update campaign status - specifically for fixing campaign ID 77748
    """
    try:
        cm_service = get_cm_service()
        success = cm_service.update_campaign_status(campaign_id, new_status)
        
        if not success:
            raise HTTPException(status_code=400, detail=f"Failed to update campaign {campaign_id} status")
        
        return {
            "message": f"Campaign {campaign_id} status updated to {new_status.value}",
            "campaign_id": campaign_id,
            "new_status": new_status.value,
            "timestamp": datetime.utcnow().isoformat()
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating campaign {campaign_id} status: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/campaigns/{campaign_id}/fix-stuck-status")
async def fix_stuck_campaign(campaign_id: str):
    """
    Fix campaigns stuck in 'initiated' status
    Specifically addresses campaign ID 77748 issue
    """
    try:
        sync_service = get_sync_service()
        results = sync_service.fix_campaign_status_issues()
        
        return {
            "message": "Campaign status fix completed",
            "results": results,
            "timestamp": datetime.utcnow().isoformat()
        }
    except Exception as e:
        logger.error(f"Error fixing stuck campaign: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Allocation endpoints
@app.post("/allocate", response_model=AllocationResponse)
async def allocate_applications(allocation_request: AllocationRequest):
    """
    Allocate applications with comprehensive validation
    Prevents "Loan Book Id is required" errors
    """
    try:
        allocation_service = get_allocation_service()
        result = allocation_service.process_allocation(allocation_request)
        
        return result
    except Exception as e:
        logger.error(f"Error processing allocation: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/allocate/{campaign_id}/retry-failed")
async def retry_failed_allocations(campaign_id: str):
    """Retry failed allocations for a campaign"""
    try:
        allocation_service = get_allocation_service()
        result = allocation_service.retry_failed_allocations(campaign_id)
        
        return result
    except Exception as e:
        logger.error(f"Error retrying failed allocations: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Loan book management endpoints
@app.get("/applications/{application_id}/loan-book")
async def get_application_loan_book(application_id: str):
    """
    Get loan book ID for an application
    Addresses "Loan Book Id is required" issue
    """
    try:
        cm_service = get_cm_service()
        # This would need to be determined from the application data
        # For now, assume SMFG Sub_Lender
        loan_book_id = cm_service.get_loan_book_id(
            application_id, 
            LenderType.SMFG_SUB_LENDER, 
            "SMFG"
        )
        
        if not loan_book_id:
            raise HTTPException(
                status_code=404, 
                detail=f"No loan book ID found for application {application_id}"
            )
        
        return {
            "application_id": application_id,
            "loan_book_id": loan_book_id,
            "timestamp": datetime.utcnow().isoformat()
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting loan book for application {application_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/applications/{application_id}/assign-loan-book")
async def assign_loan_book(application_id: str, lender_type: LenderType, sub_lender: Optional[str] = None):
    """
    Assign loan book ID to an application
    Fixes missing loan book issues
    """
    try:
        cm_service = get_cm_service()
        loan_book_id = cm_service.get_loan_book_id(application_id, lender_type, sub_lender)
        
        if not loan_book_id:
            raise HTTPException(
                status_code=400,
                detail=f"Could not assign loan book to application {application_id}"
            )
        
        return {
            "message": f"Loan book assigned to application {application_id}",
            "application_id": application_id,
            "loan_book_id": loan_book_id,
            "lender_type": lender_type.value,
            "sub_lender": sub_lender,
            "timestamp": datetime.utcnow().isoformat()
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error assigning loan book to application {application_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Monitoring and status endpoints
@app.get("/sync-status")
async def get_sync_status():
    """Get current synchronization status"""
    try:
        sync_service = get_sync_service()
        status = sync_service.get_sync_status()
        
        return {
            "sync_status": status,
            "timestamp": datetime.utcnow().isoformat()
        }
    except Exception as e:
        logger.error(f"Error getting sync status: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/validate-loan-books")
async def validate_loan_books():
    """Validate and fix loan book assignments"""
    try:
        sync_service = get_sync_service()
        results = sync_service.validate_loan_book_assignments()
        
        return {
            "message": "Loan book validation completed",
            "results": results,
            "timestamp": datetime.utcnow().isoformat()
        }
    except Exception as e:
        logger.error(f"Error validating loan books: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/applications/{application_id}/visibility")
async def check_application_visibility(application_id: str):
    """Check application visibility in LMS and CM platforms"""
    try:
        lms_service = get_lms_service()
        cm_service = get_cm_service()
        
        lms_exists = lms_service.verify_application_exists(application_id)
        cm_visibility = cm_service.get_applications_visibility([application_id])
        cm_visible = cm_visibility.get(application_id, False)
        
        return {
            "application_id": application_id,
            "visible_in_lms": lms_exists,
            "visible_in_cm": cm_visible,
            "sync_needed": lms_exists and not cm_visible,
            "timestamp": datetime.utcnow().isoformat()
        }
    except Exception as e:
        logger.error(f"Error checking application visibility: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Utility endpoints
@app.get("/delinquency-dump/{month}")
async def get_delinquency_dump(month: str):
    """
    Get applications from delinquency dump
    Addresses the issue where RCM confirmed LANs are available in dump
    """
    try:
        lms_service = get_lms_service()
        applications = lms_service.get_delinquency_dump_applications(month)
        
        return {
            "month": month,
            "applications": applications,
            "count": len(applications),
            "timestamp": datetime.utcnow().isoformat()
        }
    except Exception as e:
        logger.error(f"Error getting delinquency dump for {month}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/")
async def root():
    """Root endpoint with system information"""
    return {
        "system": "Credit Mate Allocation System",
        "version": "1.0.0",
        "description": "Fixes February 2026 allocation errors",
        "issues_addressed": [
            "SMFG Sub_Lender applications not visible in CM platform",
            "Loan Book Id is required errors",
            "Campaign ID 77748 stuck in 'initiated' status",
            "LMS-CM synchronization issues"
        ],
        "endpoints": {
            "main_fix": "/fix-february-allocation-errors",
            "smfg_sync": "/sync-smfg-applications", 
            "campaign_fix": "/campaigns/{campaign_id}/fix-stuck-status",
            "allocation": "/allocate",
            "monitoring": "/sync-status"
        },
        "timestamp": datetime.utcnow().isoformat()
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)