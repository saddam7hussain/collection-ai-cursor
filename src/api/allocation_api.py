"""
API endpoints for Credit Mate Allocation System
"""
from datetime import datetime
from typing import List, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..models.schemas import (
    LoanApplication, AllocationRecord, SyncLog,
    LoanApplicationResponse, AllocationRecordResponse, SyncReport,
    AllocationRecordCreate, AllocationRecordUpdate,
    HealthCheck, ErrorResponse
)
from ..services.sync_service import SyncService
from ..config.settings import settings
from ..utils.logger import get_logger

logger = get_logger(__name__)
router = APIRouter()
sync_service = SyncService()


@router.get("/health", response_model=HealthCheck)
async def health_check(db: Session = Depends(get_db)):
    """Health check endpoint"""
    try:
        # Test database connectivity
        db.execute("SELECT 1")
        db_connectivity = True
    except Exception:
        db_connectivity = False
    
    # Test external API connectivity
    lms_connectivity = True
    cm_connectivity = True
    
    try:
        await sync_service.lms_client.get_applications(limit=1)
    except Exception:
        lms_connectivity = False
    
    try:
        await sync_service.cm_client.check_application_exists("test")
    except Exception:
        cm_connectivity = False
    
    status = "healthy" if all([
        db_connectivity, lms_connectivity, cm_connectivity
    ]) else "degraded"
    
    return HealthCheck(
        status=status,
        timestamp=datetime.utcnow(),
        version=settings.version,
        lms_connectivity=lms_connectivity,
        cm_connectivity=cm_connectivity,
        database_connectivity=db_connectivity,
        redis_connectivity=True  # Assume Redis is working for now
    )


@router.post("/sync/lms-to-cm")
async def sync_lms_to_cm(
    background_tasks: BackgroundTasks,
    batch_size: Optional[int] = None,
    db: Session = Depends(get_db)
):
    """Trigger synchronization from LMS to CM"""
    try:
        logger.info("Starting LMS to CM synchronization")
        
        # Run sync in background
        background_tasks.add_task(
            sync_service.sync_lms_to_cm,
            db,
            batch_size
        )
        
        return {"message": "Synchronization started", "status": "initiated"}
    
    except Exception as e:
        logger.error(f"Failed to start synchronization: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/sync/process-stuck-allocations")
async def process_stuck_allocations(
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):
    """Process allocations stuck in 'initiated' status"""
    try:
        logger.info("Starting stuck allocation processing")
        
        # Run processing in background
        background_tasks.add_task(
            sync_service.process_stuck_allocations,
            db
        )
        
        return {"message": "Stuck allocation processing started", "status": "initiated"}
    
    except Exception as e:
        logger.error(f"Failed to start stuck allocation processing: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/applications", response_model=List[LoanApplicationResponse])
async def get_applications(
    lender_type: Optional[str] = None,
    sync_status: Optional[str] = None,
    cm_visible: Optional[bool] = None,
    limit: Optional[int] = 100,
    db: Session = Depends(get_db)
):
    """Get loan applications with optional filters"""
    query = db.query(LoanApplication)
    
    if lender_type:
        query = query.filter(LoanApplication.lender_type == lender_type)
    if sync_status:
        query = query.filter(LoanApplication.sync_status == sync_status)
    if cm_visible is not None:
        query = query.filter(LoanApplication.cm_visible == cm_visible)
    
    applications = query.limit(limit).all()
    return applications


@router.get("/applications/{application_id}", response_model=LoanApplicationResponse)
async def get_application(application_id: str, db: Session = Depends(get_db)):
    """Get specific loan application"""
    application = db.query(LoanApplication).filter(
        LoanApplication.application_id == application_id
    ).first()
    
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")
    
    return application


@router.post("/applications/{application_id}/generate-loan-book-id")
async def generate_loan_book_id(application_id: str, db: Session = Depends(get_db)):
    """Generate loan book ID for an application"""
    application = db.query(LoanApplication).filter(
        LoanApplication.application_id == application_id
    ).first()
    
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")
    
    if application.loan_book_id:
        return {"loan_book_id": application.loan_book_id, "message": "Already has loan book ID"}
    
    # Generate new loan book ID
    loan_book_id = sync_service.loan_book_service.generate_loan_book_id(
        application.application_id,
        application.lender_type,
        application.product_type
    )
    
    application.loan_book_id = loan_book_id
    db.commit()
    
    return {"loan_book_id": loan_book_id, "message": "Generated new loan book ID"}


@router.get("/allocations", response_model=List[AllocationRecordResponse])
async def get_allocations(
    status: Optional[str] = None,
    campaign_id: Optional[str] = None,
    application_id: Optional[str] = None,
    limit: Optional[int] = 100,
    db: Session = Depends(get_db)
):
    """Get allocation records with optional filters"""
    query = db.query(AllocationRecord)
    
    if status:
        query = query.filter(AllocationRecord.status == status)
    if campaign_id:
        query = query.filter(AllocationRecord.campaign_id == campaign_id)
    if application_id:
        query = query.filter(AllocationRecord.application_id == application_id)
    
    allocations = query.limit(limit).all()
    return allocations


@router.post("/allocations", response_model=AllocationRecordResponse)
async def create_allocation(
    allocation: AllocationRecordCreate,
    db: Session = Depends(get_db)
):
    """Create new allocation record"""
    # Verify application exists
    application = db.query(LoanApplication).filter(
        LoanApplication.application_id == allocation.application_id
    ).first()
    
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")
    
    # Verify application has loan book ID
    if not application.loan_book_id:
        raise HTTPException(
            status_code=400, 
            detail="Loan Book ID is required. Application not properly synced to CM."
        )
    
    # Create allocation record
    db_allocation = AllocationRecord(**allocation.dict())
    db.add(db_allocation)
    db.commit()
    db.refresh(db_allocation)
    
    return db_allocation


@router.patch("/allocations/{allocation_id}", response_model=AllocationRecordResponse)
async def update_allocation(
    allocation_id: int,
    allocation_update: AllocationRecordUpdate,
    db: Session = Depends(get_db)
):
    """Update allocation record"""
    allocation = db.query(AllocationRecord).filter(
        AllocationRecord.id == allocation_id
    ).first()
    
    if not allocation:
        raise HTTPException(status_code=404, detail="Allocation not found")
    
    # Update fields
    for field, value in allocation_update.dict(exclude_unset=True).items():
        setattr(allocation, field, value)
    
    allocation.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(allocation)
    
    return allocation


@router.get("/reports/sync-status")
async def get_sync_report(db: Session = Depends(get_db)):
    """Get synchronization status report"""
    try:
        report = await sync_service.generate_sync_report(db)
        return report
    
    except Exception as e:
        logger.error(f"Failed to generate sync report: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/reports/stuck-campaigns")
async def get_stuck_campaigns(db: Session = Depends(get_db)):
    """Get campaigns stuck in 'initiated' status"""
    from datetime import timedelta
    from sqlalchemy import and_
    
    cutoff_time = datetime.utcnow() - timedelta(hours=1)
    
    stuck_allocations = db.query(AllocationRecord).filter(
        and_(
            AllocationRecord.status == "initiated",
            AllocationRecord.created_at < cutoff_time
        )
    ).all()
    
    # Group by campaign_id
    campaigns = {}
    for allocation in stuck_allocations:
        campaign_id = allocation.campaign_id
        if campaign_id not in campaigns:
            campaigns[campaign_id] = {
                "campaign_id": campaign_id,
                "stuck_count": 0,
                "applications": [],
                "oldest_stuck": allocation.created_at
            }
        
        campaigns[campaign_id]["stuck_count"] += 1
        campaigns[campaign_id]["applications"].append({
            "application_id": allocation.application_id,
            "created_at": allocation.created_at,
            "retry_count": allocation.retry_count
        })
        
        if allocation.created_at < campaigns[campaign_id]["oldest_stuck"]:
            campaigns[campaign_id]["oldest_stuck"] = allocation.created_at
    
    return {"stuck_campaigns": list(campaigns.values())}


@router.get("/logs/sync", response_model=List[Dict])
async def get_sync_logs(
    sync_type: Optional[str] = None,
    status: Optional[str] = None,
    limit: Optional[int] = 50,
    db: Session = Depends(get_db)
):
    """Get synchronization logs"""
    query = db.query(SyncLog).order_by(SyncLog.sync_time.desc())
    
    if sync_type:
        query = query.filter(SyncLog.sync_type == sync_type)
    if status:
        query = query.filter(SyncLog.status == status)
    
    logs = query.limit(limit).all()
    
    return [
        {
            "id": log.id,
            "sync_type": log.sync_type,
            "application_id": log.application_id,
            "campaign_id": log.campaign_id,
            "status": log.status,
            "message": log.message,
            "sync_time": log.sync_time,
            "processing_time_ms": log.processing_time_ms
        }
        for log in logs
    ]