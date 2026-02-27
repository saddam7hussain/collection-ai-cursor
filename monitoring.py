"""
Monitoring and Testing Module for Credit Mate Allocation System
Provides comprehensive monitoring and diagnostic capabilities
"""

import time
import logging
import json
from typing import Dict, List, Optional
from datetime import datetime, timedelta
from dataclasses import dataclass

from sync_service import get_sync_service
from allocation_service import get_allocation_service
from lms_integration import get_lms_service
from credit_mate_integration import get_cm_service
from database import SessionLocal
from models import LoanApplication, AllocationCampaign, SyncLog, CampaignStatus

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

@dataclass
class HealthStatus:
    service_name: str
    is_healthy: bool
    response_time_ms: float
    error_message: Optional[str] = None
    last_check: datetime = None

class MonitoringService:
    def __init__(self):
        self.lms_service = get_lms_service()
        self.cm_service = get_cm_service()
        self.sync_service = get_sync_service()
        self.allocation_service = get_allocation_service()
        self.db = SessionLocal()
    
    def __del__(self):
        if hasattr(self, 'db'):
            self.db.close()
    
    def check_system_health(self) -> Dict[str, HealthStatus]:
        """Comprehensive system health check"""
        health_results = {}
        
        # Check LMS service
        start_time = time.time()
        try:
            lms_healthy = self.lms_service.health_check()
            response_time = (time.time() - start_time) * 1000
            health_results["lms"] = HealthStatus(
                service_name="LMS Integration",
                is_healthy=lms_healthy,
                response_time_ms=response_time,
                last_check=datetime.utcnow()
            )
        except Exception as e:
            response_time = (time.time() - start_time) * 1000
            health_results["lms"] = HealthStatus(
                service_name="LMS Integration",
                is_healthy=False,
                response_time_ms=response_time,
                error_message=str(e),
                last_check=datetime.utcnow()
            )
        
        # Check CM service
        start_time = time.time()
        try:
            cm_healthy = self.cm_service.health_check()
            response_time = (time.time() - start_time) * 1000
            health_results["cm"] = HealthStatus(
                service_name="Credit Mate Integration",
                is_healthy=cm_healthy,
                response_time_ms=response_time,
                last_check=datetime.utcnow()
            )
        except Exception as e:
            response_time = (time.time() - start_time) * 1000
            health_results["cm"] = HealthStatus(
                service_name="Credit Mate Integration",
                is_healthy=False,
                response_time_ms=response_time,
                error_message=str(e),
                last_check=datetime.utcnow()
            )
        
        # Check database connectivity
        start_time = time.time()
        try:
            self.db.execute("SELECT 1")
            response_time = (time.time() - start_time) * 1000
            health_results["database"] = HealthStatus(
                service_name="Database",
                is_healthy=True,
                response_time_ms=response_time,
                last_check=datetime.utcnow()
            )
        except Exception as e:
            response_time = (time.time() - start_time) * 1000
            health_results["database"] = HealthStatus(
                service_name="Database",
                is_healthy=False,
                response_time_ms=response_time,
                error_message=str(e),
                last_check=datetime.utcnow()
            )
        
        return health_results
    
    def diagnose_february_issues(self) -> Dict[str, any]:
        """
        Diagnose the specific February 2026 allocation issues
        """
        diagnosis = {
            "smfg_visibility_issue": {},
            "loan_book_issues": {},
            "campaign_77748_status": {},
            "overall_assessment": "",
            "recommended_actions": []
        }
        
        try:
            # 1. Diagnose SMFG visibility issue
            lms_smfg_apps = self.lms_service.get_smfg_personal_loan_applications()
            smfg_app_ids = [app.application_id for app in lms_smfg_apps]
            cm_visibility = self.cm_service.get_applications_visibility(smfg_app_ids)
            
            visible_in_cm = sum(1 for visible in cm_visibility.values() if visible)
            
            diagnosis["smfg_visibility_issue"] = {
                "total_in_lms": len(lms_smfg_apps),
                "visible_in_cm": visible_in_cm,
                "missing_in_cm": len(lms_smfg_apps) - visible_in_cm,
                "visibility_rate": (visible_in_cm / len(lms_smfg_apps) * 100) if lms_smfg_apps else 0,
                "issue_present": visible_in_cm < len(lms_smfg_apps)
            }
            
            # 2. Diagnose loan book issues
            apps_without_loan_books = self.db.query(LoanApplication).filter(
                LoanApplication.loan_book_id.is_(None)
            ).count()
            
            total_apps = self.db.query(LoanApplication).count()
            
            diagnosis["loan_book_issues"] = {
                "total_applications": total_apps,
                "applications_without_loan_books": apps_without_loan_books,
                "applications_with_loan_books": total_apps - apps_without_loan_books,
                "loan_book_coverage": ((total_apps - apps_without_loan_books) / total_apps * 100) if total_apps else 0,
                "issue_present": apps_without_loan_books > 0
            }
            
            # 3. Diagnose campaign 77748 status
            campaign_status = self.cm_service.get_campaign_status("77748")
            
            diagnosis["campaign_77748_status"] = {
                "current_status": campaign_status.value if campaign_status else "UNKNOWN",
                "is_stuck": campaign_status == CampaignStatus.INITIATED,
                "needs_fix": campaign_status == CampaignStatus.INITIATED
            }
            
            # 4. Overall assessment
            issues_found = []
            if diagnosis["smfg_visibility_issue"]["issue_present"]:
                issues_found.append("SMFG applications not visible in CM")
            if diagnosis["loan_book_issues"]["issue_present"]:
                issues_found.append("Applications missing loan book IDs")
            if diagnosis["campaign_77748_status"]["needs_fix"]:
                issues_found.append("Campaign 77748 stuck in INITIATED status")
            
            if issues_found:
                diagnosis["overall_assessment"] = f"Issues detected: {', '.join(issues_found)}"
                diagnosis["recommended_actions"] = [
                    "Run full sync: /fix-february-allocation-errors",
                    "Sync SMFG applications: /sync-smfg-applications", 
                    "Fix campaign status: /campaigns/77748/fix-stuck-status",
                    "Validate loan books: /validate-loan-books"
                ]
            else:
                diagnosis["overall_assessment"] = "No issues detected - system appears healthy"
                diagnosis["recommended_actions"] = ["Continue monitoring"]
            
        except Exception as e:
            logger.error(f"Error diagnosing February issues: {e}")
            diagnosis["error"] = str(e)
        
        return diagnosis
    
    def monitor_sync_operations(self, hours: int = 24) -> Dict[str, any]:
        """Monitor sync operations over the last N hours"""
        try:
            cutoff_time = datetime.utcnow() - timedelta(hours=hours)
            
            sync_logs = self.db.query(SyncLog).filter(
                SyncLog.sync_timestamp >= cutoff_time
            ).all()
            
            monitoring_data = {
                "time_period_hours": hours,
                "total_operations": len(sync_logs),
                "successful_operations": sum(1 for log in sync_logs if log.success),
                "failed_operations": sum(1 for log in sync_logs if not log.success),
                "success_rate": 0,
                "operations_by_type": {},
                "recent_errors": []
            }
            
            if sync_logs:
                monitoring_data["success_rate"] = (monitoring_data["successful_operations"] / len(sync_logs)) * 100
            
            # Group by operation type
            for log in sync_logs:
                if log.sync_type not in monitoring_data["operations_by_type"]:
                    monitoring_data["operations_by_type"][log.sync_type] = {
                        "total": 0,
                        "successful": 0,
                        "failed": 0
                    }
                
                monitoring_data["operations_by_type"][log.sync_type]["total"] += 1
                if log.success:
                    monitoring_data["operations_by_type"][log.sync_type]["successful"] += 1
                else:
                    monitoring_data["operations_by_type"][log.sync_type]["failed"] += 1
                    
                    # Collect recent errors
                    if log.error_message and len(monitoring_data["recent_errors"]) < 10:
                        monitoring_data["recent_errors"].append({
                            "timestamp": log.sync_timestamp.isoformat(),
                            "type": log.sync_type,
                            "application_id": log.application_id,
                            "campaign_id": log.campaign_id,
                            "error": log.error_message
                        })
            
            return monitoring_data
            
        except Exception as e:
            logger.error(f"Error monitoring sync operations: {e}")
            return {"error": str(e)}
    
    def generate_system_report(self) -> Dict[str, any]:
        """Generate comprehensive system report"""
        report = {
            "report_timestamp": datetime.utcnow().isoformat(),
            "system_health": {},
            "february_diagnosis": {},
            "sync_monitoring": {},
            "performance_metrics": {},
            "recommendations": []
        }
        
        try:
            # System health
            health_status = self.check_system_health()
            report["system_health"] = {
                service: {
                    "healthy": status.is_healthy,
                    "response_time_ms": status.response_time_ms,
                    "error": status.error_message
                }
                for service, status in health_status.items()
            }
            
            # February issues diagnosis
            report["february_diagnosis"] = self.diagnose_february_issues()
            
            # Sync monitoring
            report["sync_monitoring"] = self.monitor_sync_operations(24)
            
            # Performance metrics
            report["performance_metrics"] = self._get_performance_metrics()
            
            # Recommendations
            report["recommendations"] = self._generate_recommendations(report)
            
        except Exception as e:
            logger.error(f"Error generating system report: {e}")
            report["error"] = str(e)
        
        return report
    
    def _get_performance_metrics(self) -> Dict[str, any]:
        """Get system performance metrics"""
        try:
            # Database query performance
            start_time = time.time()
            total_applications = self.db.query(LoanApplication).count()
            db_query_time = (time.time() - start_time) * 1000
            
            # Campaign processing metrics
            active_campaigns = self.db.query(AllocationCampaign).filter(
                AllocationCampaign.status.in_([CampaignStatus.IN_PROGRESS, CampaignStatus.INITIATED])
            ).count()
            
            return {
                "total_applications": total_applications,
                "active_campaigns": active_campaigns,
                "database_query_time_ms": db_query_time,
                "memory_usage": "N/A",  # Would need psutil for actual memory monitoring
                "cpu_usage": "N/A"      # Would need psutil for actual CPU monitoring
            }
            
        except Exception as e:
            logger.error(f"Error getting performance metrics: {e}")
            return {"error": str(e)}
    
    def _generate_recommendations(self, report: Dict) -> List[str]:
        """Generate recommendations based on system report"""
        recommendations = []
        
        try:
            # Health-based recommendations
            for service, health in report.get("system_health", {}).items():
                if not health.get("healthy"):
                    recommendations.append(f"Check {service} service connectivity and configuration")
            
            # February issues recommendations
            february_diag = report.get("february_diagnosis", {})
            if february_diag.get("smfg_visibility_issue", {}).get("issue_present"):
                recommendations.append("Run SMFG application sync to fix visibility issues")
            
            if february_diag.get("loan_book_issues", {}).get("issue_present"):
                recommendations.append("Run loan book validation to fix missing loan book IDs")
            
            if february_diag.get("campaign_77748_status", {}).get("needs_fix"):
                recommendations.append("Fix campaign 77748 stuck status")
            
            # Performance recommendations
            sync_monitoring = report.get("sync_monitoring", {})
            if sync_monitoring.get("success_rate", 100) < 95:
                recommendations.append("Investigate sync operation failures - success rate below 95%")
            
            if not recommendations:
                recommendations.append("System appears healthy - continue regular monitoring")
            
        except Exception as e:
            logger.error(f"Error generating recommendations: {e}")
            recommendations.append("Error generating recommendations - manual review needed")
        
        return recommendations

# Testing functions
def test_february_fix():
    """Test the February allocation fix functionality"""
    print("Testing February Allocation Fix...")
    print("=" * 50)
    
    monitor = MonitoringService()
    
    # 1. Pre-fix diagnosis
    print("1. Pre-fix System Diagnosis:")
    diagnosis = monitor.diagnose_february_issues()
    print(json.dumps(diagnosis, indent=2, default=str))
    
    # 2. System health check
    print("\n2. System Health Check:")
    health = monitor.check_system_health()
    for service, status in health.items():
        print(f"  {service}: {'✓' if status.is_healthy else '✗'} ({status.response_time_ms:.2f}ms)")
    
    # 3. Generate full report
    print("\n3. Full System Report:")
    report = monitor.generate_system_report()
    print(f"  Issues detected: {len(report.get('recommendations', []))}")
    print(f"  Recommendations: {report.get('recommendations', [])}")
    
    return report

if __name__ == "__main__":
    test_february_fix()