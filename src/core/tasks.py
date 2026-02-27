"""
Background tasks for Credit Mate Allocation System
"""
import asyncio
from datetime import datetime, timedelta
from celery import Celery
from sqlalchemy.orm import Session

from ..config.settings import settings
from ..core.database import SessionLocal
from ..services.sync_service import SyncService
from ..utils.logger import get_logger

logger = get_logger(__name__)

# Create Celery app
celery_app = Celery(
    "creditmate_allocation",
    broker=settings.redis_url,
    backend=settings.redis_url
)

# Configure Celery
celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_routes={
        "src.core.tasks.sync_lms_to_cm": {"queue": "sync"},
        "src.core.tasks.process_stuck_allocations": {"queue": "allocation"},
        "src.core.tasks.health_check": {"queue": "monitoring"}
    }
)

# Beat schedule for periodic tasks
celery_app.conf.beat_schedule = {
    "sync-lms-to-cm": {
        "task": "src.core.tasks.sync_lms_to_cm",
        "schedule": settings.sync_interval_seconds,
    },
    "process-stuck-allocations": {
        "task": "src.core.tasks.process_stuck_allocations",
        "schedule": 300.0,  # Every 5 minutes
    },
    "health-check": {
        "task": "src.core.tasks.health_check",
        "schedule": 60.0,  # Every minute
    }
}


def get_sync_service():
    """Get sync service instance"""
    return SyncService()


def get_db_session():
    """Get database session for tasks"""
    return SessionLocal()


@celery_app.task(bind=True, max_retries=3)
def sync_lms_to_cm(self, batch_size=None):
    """Background task to sync LMS to CM"""
    try:
        logger.info("Starting LMS to CM sync task")
        
        db = get_db_session()
        sync_service = get_sync_service()
        
        # Use asyncio to run the async function
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        
        try:
            result = loop.run_until_complete(
                sync_service.sync_lms_to_cm(db, batch_size)
            )
            logger.info(f"LMS to CM sync completed: {result}")
            return result
        finally:
            loop.close()
            db.close()
    
    except Exception as exc:
        logger.error(f"LMS to CM sync failed: {str(exc)}")
        raise self.retry(countdown=60, exc=exc)


@celery_app.task(bind=True, max_retries=3)
def process_stuck_allocations(self):
    """Background task to process stuck allocations"""
    try:
        logger.info("Starting stuck allocation processing task")
        
        db = get_db_session()
        sync_service = get_sync_service()
        
        # Use asyncio to run the async function
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        
        try:
            result = loop.run_until_complete(
                sync_service.process_stuck_allocations(db)
            )
            logger.info(f"Stuck allocation processing completed: {result}")
            return result
        finally:
            loop.close()
            db.close()
    
    except Exception as exc:
        logger.error(f"Stuck allocation processing failed: {str(exc)}")
        raise self.retry(countdown=60, exc=exc)


@celery_app.task
def health_check():
    """Background health check task"""
    try:
        logger.info("Running health check")
        
        db = get_db_session()
        sync_service = get_sync_service()
        
        # Test database connectivity
        try:
            db.execute("SELECT 1")
            db_healthy = True
        except Exception:
            db_healthy = False
        finally:
            db.close()
        
        # Test external services
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        
        try:
            # Test LMS connectivity
            try:
                loop.run_until_complete(
                    sync_service.lms_client.get_applications(limit=1)
                )
                lms_healthy = True
            except Exception:
                lms_healthy = False
            
            # Test CM connectivity
            try:
                loop.run_until_complete(
                    sync_service.cm_client.check_application_exists("test")
                )
                cm_healthy = True
            except Exception:
                cm_healthy = False
        
        finally:
            loop.close()
        
        health_status = {
            "timestamp": datetime.utcnow().isoformat(),
            "database": db_healthy,
            "lms": lms_healthy,
            "cm": cm_healthy,
            "overall": all([db_healthy, lms_healthy, cm_healthy])
        }
        
        logger.info(f"Health check completed: {health_status}")
        return health_status
    
    except Exception as exc:
        logger.error(f"Health check failed: {str(exc)}")
        return {
            "timestamp": datetime.utcnow().isoformat(),
            "database": False,
            "lms": False,
            "cm": False,
            "overall": False,
            "error": str(exc)
        }


@celery_app.task
def generate_daily_report():
    """Generate daily sync report"""
    try:
        logger.info("Generating daily report")
        
        db = get_db_session()
        sync_service = get_sync_service()
        
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        
        try:
            report = loop.run_until_complete(
                sync_service.generate_sync_report(db)
            )
            
            # Add additional daily metrics
            report["report_date"] = datetime.utcnow().date().isoformat()
            
            logger.info(f"Daily report generated: {report}")
            return report
        
        finally:
            loop.close()
            db.close()
    
    except Exception as exc:
        logger.error(f"Daily report generation failed: {str(exc)}")
        raise


@celery_app.task(bind=True, max_retries=5)
def retry_failed_allocation(self, allocation_id: int):
    """Retry a specific failed allocation"""
    try:
        logger.info(f"Retrying failed allocation: {allocation_id}")
        
        db = get_db_session()
        sync_service = get_sync_service()
        
        # Get the allocation
        from ..models.schemas import AllocationRecord
        allocation = db.query(AllocationRecord).filter(
            AllocationRecord.id == allocation_id
        ).first()
        
        if not allocation:
            raise Exception(f"Allocation {allocation_id} not found")
        
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        
        try:
            loop.run_until_complete(
                sync_service._retry_allocation(db, allocation)
            )
            logger.info(f"Successfully retried allocation: {allocation_id}")
            return {"status": "success", "allocation_id": allocation_id}
        
        finally:
            loop.close()
            db.close()
    
    except Exception as exc:
        logger.error(f"Failed to retry allocation {allocation_id}: {str(exc)}")
        raise self.retry(countdown=300, exc=exc)  # Retry after 5 minutes


if __name__ == "__main__":
    # Run Celery worker
    celery_app.start()