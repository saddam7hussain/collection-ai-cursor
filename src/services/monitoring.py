"""
Monitoring and alerting service for Credit Mate Allocation System
"""
import time
from datetime import datetime, timedelta
from typing import Dict, List, Optional
from prometheus_client import Counter, Histogram, Gauge, CollectorRegistry, generate_latest
from sqlalchemy.orm import Session
from sqlalchemy import func, and_

from ..models.schemas import LoanApplication, AllocationRecord, SyncLog
from ..config.settings import settings
from ..utils.logger import get_logger

logger = get_logger(__name__)

# Create custom registry for metrics
registry = CollectorRegistry()

# Define metrics
sync_operations_total = Counter(
    'creditmate_sync_operations_total',
    'Total number of sync operations',
    ['sync_type', 'status'],
    registry=registry
)

sync_duration_seconds = Histogram(
    'creditmate_sync_duration_seconds',
    'Duration of sync operations in seconds',
    ['sync_type'],
    registry=registry
)

applications_total = Gauge(
    'creditmate_applications_total',
    'Total number of applications by status',
    ['lender_type', 'sync_status'],
    registry=registry
)

allocations_total = Gauge(
    'creditmate_allocations_total',
    'Total number of allocations by status',
    ['status'],
    registry=registry
)

stuck_campaigns_gauge = Gauge(
    'creditmate_stuck_campaigns',
    'Number of campaigns stuck in initiated status',
    registry=registry
)

api_requests_total = Counter(
    'creditmate_api_requests_total',
    'Total number of API requests',
    ['endpoint', 'method', 'status'],
    registry=registry
)

api_duration_seconds = Histogram(
    'creditmate_api_duration_seconds',
    'Duration of API requests in seconds',
    ['endpoint', 'method'],
    registry=registry
)

error_count = Counter(
    'creditmate_errors_total',
    'Total number of errors',
    ['component', 'error_type'],
    registry=registry
)


class MonitoringService:
    """Service for monitoring system health and performance"""
    
    def __init__(self):
        self.start_time = datetime.utcnow()
    
    def record_sync_operation(self, sync_type: str, status: str, duration_ms: int):
        """Record a sync operation metric"""
        sync_operations_total.labels(sync_type=sync_type, status=status).inc()
        sync_duration_seconds.labels(sync_type=sync_type).observe(duration_ms / 1000.0)
    
    def record_api_request(self, endpoint: str, method: str, status: int, duration_ms: int):
        """Record an API request metric"""
        status_code = f"{status // 100}xx"
        api_requests_total.labels(endpoint=endpoint, method=method, status=status_code).inc()
        api_duration_seconds.labels(endpoint=endpoint, method=method).observe(duration_ms / 1000.0)
    
    def record_error(self, component: str, error_type: str):
        """Record an error metric"""
        error_count.labels(component=component, error_type=error_type).inc()
    
    def update_application_metrics(self, db: Session):
        """Update application-related metrics"""
        try:
            # Clear existing gauges
            applications_total._metrics.clear()
            
            # Get application counts by lender type and sync status
            results = db.query(
                LoanApplication.lender_type,
                LoanApplication.sync_status,
                func.count(LoanApplication.id)
            ).group_by(
                LoanApplication.lender_type,
                LoanApplication.sync_status
            ).all()
            
            for lender_type, sync_status, count in results:
                applications_total.labels(
                    lender_type=lender_type,
                    sync_status=sync_status
                ).set(count)
        
        except Exception as e:
            logger.error(f"Failed to update application metrics: {str(e)}")
            self.record_error("monitoring", "application_metrics_update")
    
    def update_allocation_metrics(self, db: Session):
        """Update allocation-related metrics"""
        try:
            # Clear existing gauges
            allocations_total._metrics.clear()
            
            # Get allocation counts by status
            results = db.query(
                AllocationRecord.status,
                func.count(AllocationRecord.id)
            ).group_by(AllocationRecord.status).all()
            
            for status, count in results:
                allocations_total.labels(status=status).set(count)
            
            # Update stuck campaigns metric
            cutoff_time = datetime.utcnow() - timedelta(hours=1)
            stuck_count = db.query(AllocationRecord.campaign_id).filter(
                and_(
                    AllocationRecord.status == "initiated",
                    AllocationRecord.created_at < cutoff_time
                )
            ).distinct().count()
            
            stuck_campaigns_gauge.set(stuck_count)
        
        except Exception as e:
            logger.error(f"Failed to update allocation metrics: {str(e)}")
            self.record_error("monitoring", "allocation_metrics_update")
    
    def get_metrics(self) -> str:
        """Get Prometheus metrics in text format"""
        return generate_latest(registry)
    
    def get_health_status(self, db: Session) -> Dict:
        """Get comprehensive health status"""
        try:
            # Basic system info
            uptime = (datetime.utcnow() - self.start_time).total_seconds()
            
            # Database health
            try:
                db.execute("SELECT 1")
                db_healthy = True
            except Exception:
                db_healthy = False
            
            # Application health metrics
            total_apps = db.query(LoanApplication).count()
            synced_apps = db.query(LoanApplication).filter(
                LoanApplication.cm_visible == True
            ).count()
            failed_apps = db.query(LoanApplication).filter(
                LoanApplication.sync_status == "failed"
            ).count()
            
            # Allocation health metrics
            total_allocations = db.query(AllocationRecord).count()
            completed_allocations = db.query(AllocationRecord).filter(
                AllocationRecord.status == "completed"
            ).count()
            failed_allocations = db.query(AllocationRecord).filter(
                AllocationRecord.status == "failed"
            ).count()
            
            # Recent sync performance
            recent_syncs = db.query(SyncLog).filter(
                SyncLog.sync_time > (datetime.utcnow() - timedelta(hours=1))
            ).all()
            
            sync_success_rate = 0
            if recent_syncs:
                successful_syncs = len([s for s in recent_syncs if s.status == "SUCCESS"])
                sync_success_rate = (successful_syncs / len(recent_syncs)) * 100
            
            # SMFG specific health
            smfg_apps = db.query(LoanApplication).filter(
                LoanApplication.lender_type == "SMFG_SUB_LENDER"
            ).count()
            smfg_synced = db.query(LoanApplication).filter(
                and_(
                    LoanApplication.lender_type == "SMFG_SUB_LENDER",
                    LoanApplication.cm_visible == True
                )
            ).count()
            
            smfg_sync_rate = (smfg_synced / smfg_apps * 100) if smfg_apps > 0 else 0
            
            # Determine overall health
            health_score = 100
            if not db_healthy:
                health_score -= 50
            if failed_apps > total_apps * 0.1:  # More than 10% failed
                health_score -= 20
            if sync_success_rate < 90:
                health_score -= 15
            if smfg_sync_rate < 95:  # SMFG is critical
                health_score -= 15
            
            status = "healthy" if health_score >= 90 else "degraded" if health_score >= 70 else "critical"
            
            return {
                "status": status,
                "health_score": health_score,
                "uptime_seconds": uptime,
                "database_healthy": db_healthy,
                "applications": {
                    "total": total_apps,
                    "synced": synced_apps,
                    "failed": failed_apps,
                    "sync_rate_percent": (synced_apps / total_apps * 100) if total_apps > 0 else 0
                },
                "allocations": {
                    "total": total_allocations,
                    "completed": completed_allocations,
                    "failed": failed_allocations,
                    "success_rate_percent": (completed_allocations / total_allocations * 100) if total_allocations > 0 else 0
                },
                "sync_performance": {
                    "recent_operations": len(recent_syncs),
                    "success_rate_percent": sync_success_rate
                },
                "smfg_health": {
                    "total_applications": smfg_apps,
                    "synced_applications": smfg_synced,
                    "sync_rate_percent": smfg_sync_rate
                },
                "timestamp": datetime.utcnow()
            }
        
        except Exception as e:
            logger.error(f"Failed to get health status: {str(e)}")
            return {
                "status": "critical",
                "health_score": 0,
                "error": str(e),
                "timestamp": datetime.utcnow()
            }
    
    def check_critical_issues(self, db: Session) -> List[Dict]:
        """Check for critical issues that need immediate attention"""
        issues = []
        
        try:
            # Check for applications stuck in failed state for > 24 hours
            cutoff_24h = datetime.utcnow() - timedelta(hours=24)
            long_failed_apps = db.query(LoanApplication).filter(
                and_(
                    LoanApplication.sync_status == "failed",
                    LoanApplication.updated_at < cutoff_24h
                )
            ).count()
            
            if long_failed_apps > 0:
                issues.append({
                    "type": "long_failed_applications",
                    "severity": "high",
                    "count": long_failed_apps,
                    "message": f"{long_failed_apps} applications stuck in failed state for >24h"
                })
            
            # Check for campaigns stuck for > 6 hours
            cutoff_6h = datetime.utcnow() - timedelta(hours=6)
            stuck_campaigns = db.query(AllocationRecord.campaign_id).filter(
                and_(
                    AllocationRecord.status == "initiated",
                    AllocationRecord.created_at < cutoff_6h
                )
            ).distinct().count()
            
            if stuck_campaigns > 0:
                issues.append({
                    "type": "stuck_campaigns",
                    "severity": "critical",
                    "count": stuck_campaigns,
                    "message": f"{stuck_campaigns} campaigns stuck in initiated state for >6h"
                })
            
            # Check for SMFG applications without loan book IDs
            smfg_without_loan_book = db.query(LoanApplication).filter(
                and_(
                    LoanApplication.lender_type == "SMFG_SUB_LENDER",
                    LoanApplication.loan_book_id.is_(None)
                )
            ).count()
            
            if smfg_without_loan_book > 0:
                issues.append({
                    "type": "missing_loan_book_ids",
                    "severity": "high",
                    "count": smfg_without_loan_book,
                    "message": f"{smfg_without_loan_book} SMFG applications missing loan book IDs"
                })
            
            # Check for high error rate in recent syncs
            recent_syncs = db.query(SyncLog).filter(
                SyncLog.sync_time > (datetime.utcnow() - timedelta(hours=2))
            ).all()
            
            if recent_syncs:
                failed_syncs = len([s for s in recent_syncs if s.status == "FAILED"])
                error_rate = (failed_syncs / len(recent_syncs)) * 100
                
                if error_rate > 30:
                    issues.append({
                        "type": "high_sync_error_rate",
                        "severity": "high",
                        "error_rate_percent": error_rate,
                        "message": f"High sync error rate: {error_rate:.1f}% in last 2 hours"
                    })
            
            # Check for applications visible in LMS but not CM
            lms_not_cm = db.query(LoanApplication).filter(
                and_(
                    LoanApplication.lms_visible == True,
                    LoanApplication.cm_visible == False,
                    LoanApplication.created_at < (datetime.utcnow() - timedelta(hours=2))
                )
            ).count()
            
            if lms_not_cm > 10:  # Threshold for concern
                issues.append({
                    "type": "sync_lag",
                    "severity": "medium",
                    "count": lms_not_cm,
                    "message": f"{lms_not_cm} applications visible in LMS but not synced to CM"
                })
        
        except Exception as e:
            logger.error(f"Failed to check critical issues: {str(e)}")
            issues.append({
                "type": "monitoring_error",
                "severity": "critical",
                "message": f"Monitoring system error: {str(e)}"
            })
        
        return issues


class AlertManager:
    """Manages alerts and notifications"""
    
    def __init__(self, monitoring_service: MonitoringService):
        self.monitoring_service = monitoring_service
    
    def should_alert(self, issue: Dict) -> bool:
        """Determine if an issue should trigger an alert"""
        # Alert on critical and high severity issues
        return issue.get("severity") in ["critical", "high"]
    
    def format_alert_message(self, issues: List[Dict]) -> str:
        """Format issues into an alert message"""
        if not issues:
            return "No critical issues detected"
        
        message = "🚨 Credit Mate Allocation System Alerts\n\n"
        
        critical_issues = [i for i in issues if i.get("severity") == "critical"]
        high_issues = [i for i in issues if i.get("severity") == "high"]
        
        if critical_issues:
            message += "CRITICAL ISSUES:\n"
            for issue in critical_issues:
                message += f"• {issue['message']}\n"
            message += "\n"
        
        if high_issues:
            message += "HIGH PRIORITY ISSUES:\n"
            for issue in high_issues:
                message += f"• {issue['message']}\n"
        
        message += f"\nTimestamp: {datetime.utcnow().isoformat()}"
        
        return message
    
    async def send_alert(self, message: str):
        """Send alert (implement based on your notification system)"""
        # For now, just log the alert
        # In production, this could send to Slack, email, PagerDuty, etc.
        logger.warning(f"ALERT: {message}")
        
        # TODO: Implement actual alerting mechanism
        # - Slack webhook
        # - Email notification
        # - PagerDuty integration
        # - SMS alerts