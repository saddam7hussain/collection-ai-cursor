"""
RCA (Root Cause Analysis) Query Service

Implements the exact SQL queries mentioned in the GitHub issue for diagnosing
Connect Pro connectivity issues.
"""
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from sqlalchemy import text
import structlog

logger = structlog.get_logger()


class RCAQueryService:
    """Service for executing RCA diagnostic queries"""
    
    def __init__(self, db_session: Session):
        self.db = db_session
    
    async def check_agent_status_on_vendor_side(self, cm_agent_id: str) -> Optional[Dict[str, Any]]:
        """
        Run Query to Check Agent Status on Vendor Side
        
        This is the primary diagnostic query from the RCA runbook.
        """
        query = text("""
        SELECT 
            a.agent_id as 'cti_agent_id',
            a.email as 'email',
            CASE 
                WHEN a.supervisor = 1 THEN 'true'
                WHEN a.supervisor = 0 THEN 'false'
                ELSE NULL 
            END as 'isSupervisor',
            a.username as 'ctiUsername',
            a.phone as 'ctiPhone',
            a.dial_mode as 'Dial Mode',
            CASE 
                WHEN a.access_token IS NOT NULL THEN 'Yes'
                ELSE 'No' 
            END as 'AccessTokenPresent',
            a.login_status as login_status,
            a.agent_status as agent_status,
            CASE 
                WHEN a.is_active = 1 THEN 'true'
                WHEN a.is_active = 0 THEN 'false'
                ELSE NULL 
            END as 'is_active',
            a.vendor_comments,
            awd.agent_webrtc_id,
            awd.agent_webrtc_server,
            awd.created_at as 'WebRTC registered at'
        FROM agents a 
        JOIN agent_webrtc_details awd ON awd.agent_id = a.agent_id 
        WHERE a.cm_agent_id = :cm_agent_id
        """)
        
        try:
            result = self.db.execute(query, {"cm_agent_id": cm_agent_id}).fetchone()
            if result:
                return dict(result._mapping)
            return None
        except Exception as e:
            logger.error("Error checking agent status", cm_agent_id=cm_agent_id, error=str(e))
            raise
    
    async def check_cti_login_logs(self, agent_id: int, limit: int = 10) -> List[Dict[str, Any]]:
        """
        Check CTI Login Logs for diagnostic purposes
        """
        query = text("""
        SELECT * FROM cti_login_logs 
        WHERE agent_id = :agent_id 
        ORDER BY created_at DESC 
        LIMIT :limit
        """)
        
        try:
            results = self.db.execute(query, {"agent_id": agent_id, "limit": limit}).fetchall()
            return [dict(row._mapping) for row in results]
        except Exception as e:
            logger.error("Error checking CTI login logs", agent_id=agent_id, error=str(e))
            raise
    
    async def check_cti_non_login_logs(self, agent_id: int, limit: int = 10) -> List[Dict[str, Any]]:
        """
        Check CTI Non-Login Logs for diagnostic purposes
        """
        query = text("""
        SELECT * FROM cti_non_login_logs 
        WHERE agent_id = :agent_id 
        ORDER BY created_at DESC 
        LIMIT :limit
        """)
        
        try:
            results = self.db.execute(query, {"agent_id": agent_id, "limit": limit}).fetchall()
            return [dict(row._mapping) for row in results]
        except Exception as e:
            logger.error("Error checking CTI non-login logs", agent_id=agent_id, error=str(e))
            raise
    
    async def check_cti_save_agent_errors(self, agent_id: int, limit: int = 10) -> List[Dict[str, Any]]:
        """
        Check CTI Save Agent Errors for diagnostic purposes
        """
        query = text("""
        SELECT * FROM cti_save_agent_errs 
        WHERE agent_id = :agent_id 
        ORDER BY created_at DESC 
        LIMIT :limit
        """)
        
        try:
            results = self.db.execute(query, {"agent_id": agent_id, "limit": limit}).fetchall()
            return [dict(row._mapping) for row in results]
        except Exception as e:
            logger.error("Error checking CTI save agent errors", agent_id=agent_id, error=str(e))
            raise
    
    async def run_full_diagnostic(self, cm_agent_id: str) -> Dict[str, Any]:
        """
        Run complete diagnostic following the RCA runbook
        """
        diagnostic_result = {
            "cm_agent_id": cm_agent_id,
            "timestamp": "NOW()",
            "vendor_status": None,
            "login_logs": [],
            "non_login_logs": [],
            "save_agent_errors": [],
            "diagnosis": {
                "agent_registered": False,
                "is_active": False,
                "has_access_token": False,
                "webrtc_configured": False,
                "recent_errors": False,
                "recommended_action": "unknown"
            }
        }
        
        try:
            # Step 1: Check vendor side agent status
            vendor_status = await self.check_agent_status_on_vendor_side(cm_agent_id)
            diagnostic_result["vendor_status"] = vendor_status
            
            if not vendor_status:
                diagnostic_result["diagnosis"]["recommended_action"] = "Agent not found - Contact vendor to register agent"
                return diagnostic_result
            
            # Update diagnosis based on vendor status
            diagnostic_result["diagnosis"]["agent_registered"] = True
            diagnostic_result["diagnosis"]["is_active"] = vendor_status.get("is_active") == "true"
            diagnostic_result["diagnosis"]["has_access_token"] = vendor_status.get("AccessTokenPresent") == "Yes"
            diagnostic_result["diagnosis"]["webrtc_configured"] = bool(vendor_status.get("agent_webrtc_id"))
            
            cti_agent_id = vendor_status.get("cti_agent_id")
            
            # Step 2: If agent details look fine, check logs
            if diagnostic_result["diagnosis"]["is_active"]:
                diagnostic_result["login_logs"] = await self.check_cti_login_logs(cti_agent_id)
                diagnostic_result["non_login_logs"] = await self.check_cti_non_login_logs(cti_agent_id) 
                diagnostic_result["save_agent_errors"] = await self.check_cti_save_agent_errors(cti_agent_id)
                
                # Check for recent errors
                diagnostic_result["diagnosis"]["recent_errors"] = len(diagnostic_result["save_agent_errors"]) > 0
                
                # Determine recommended action
                if not diagnostic_result["diagnosis"]["has_access_token"]:
                    diagnostic_result["diagnosis"]["recommended_action"] = "Agent missing access token - Re-authenticate"
                elif not diagnostic_result["diagnosis"]["webrtc_configured"]:
                    diagnostic_result["diagnosis"]["recommended_action"] = "WebRTC not configured - Check network connectivity"
                elif diagnostic_result["diagnosis"]["recent_errors"]:
                    diagnostic_result["diagnosis"]["recommended_action"] = "Recent errors found - Check error logs and retry operations"
                else:
                    diagnostic_result["diagnosis"]["recommended_action"] = "Agent configuration appears correct - Check network/firewall"
            else:
                diagnostic_result["diagnosis"]["recommended_action"] = "Agent inactive - Contact vendor to re-register agent"
                
        except Exception as e:
            logger.error("Error running full diagnostic", cm_agent_id=cm_agent_id, error=str(e))
            diagnostic_result["error"] = str(e)
            diagnostic_result["diagnosis"]["recommended_action"] = f"Diagnostic failed: {str(e)}"
            
        return diagnostic_result
    
    async def check_multiple_agents(self, cm_agent_ids: List[str]) -> Dict[str, Dict[str, Any]]:
        """
        Check multiple agents at once for bulk diagnostics
        """
        results = {}
        for cm_agent_id in cm_agent_ids:
            try:
                results[cm_agent_id] = await self.run_full_diagnostic(cm_agent_id)
            except Exception as e:
                results[cm_agent_id] = {
                    "error": str(e),
                    "diagnosis": {"recommended_action": f"Diagnostic failed: {str(e)}"}
                }
        return results