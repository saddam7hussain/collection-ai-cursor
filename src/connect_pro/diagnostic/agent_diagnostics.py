"""
Agent Diagnostic Service

High-level diagnostic service for Connect Pro connectivity issues
based on the specific problem described in the GitHub issue.
"""
from typing import List, Dict, Any, Optional
from dataclasses import dataclass
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
import structlog

from .rca_queries import RCAQueryService
from ..models import Agent, Campaign

logger = structlog.get_logger()


@dataclass
class ConnectProIssue:
    """Represents a Connect Pro connectivity issue"""
    campaign_id: str
    campaign_name: str
    agent_emails: List[str]
    issue_description: str
    severity: str = "medium"  # low, medium, high, critical
    
    def __str__(self):
        return f"Campaign {self.campaign_id}: {self.issue_description}"


class AgentDiagnosticService:
    """Service for diagnosing agent-related Connect Pro issues"""
    
    def __init__(self, db_session: Session):
        self.db = db_session
        self.rca_service = RCAQueryService(db_session)
    
    async def diagnose_achieversbpo_issue(self) -> Dict[str, Any]:
        """
        Diagnose the specific AchieversBpo issue mentioned in the GitHub issue
        
        Based on the issue description:
        - Campaign assignments exist but agents not showing Connect Pro option
        - Multiple campaigns affected
        - Specific agent emails provided
        """
        
        # Issues from the GitHub ticket
        affected_issues = [
            ConnectProIssue(
                campaign_id="17399935",
                campaign_name="Tamil Norm Lot8 (1:15pm)",
                agent_emails=["vaniroy8207@gmail.com", "mosesdraj@gmail.com"],
                issue_description="Campaign Assigned But Agents not showing Connect Pro Option",
                severity="high"
            ),
            ConnectProIssue(
                campaign_id="17399893", 
                campaign_name="Hindi Retain & Flow Lot6 (1:15pm)",
                agent_emails=["rangriznargis7@gmail.com", "kajaljaiswal08092005@gmail.com"],
                issue_description="Campaign Assigned But Agents not showing Connect Pro Option",
                severity="high"
            ),
            ConnectProIssue(
                campaign_id="17399885",
                campaign_name="Hindi DPD 4 On Lot1 (1:15pm)",
                agent_emails=["hemlata4353@gmail.com", "dp3253243@gmail.com"],
                issue_description="Campaign Assigned But Agents not showing Connect Pro Option", 
                severity="high"
            ),
            ConnectProIssue(
                campaign_id="17399897",
                campaign_name="Hindi Non Delinquent Lot1 (1:15pm)",
                agent_emails=["sonikumari16804@gmail.com", "neha11ali00@gmail.com"],
                issue_description="Campaign Assigned But Agents not showing Connect Pro Option",
                severity="high"
            )
        ]
        
        diagnostic_results = {
            "issue_summary": {
                "reporter": "Gagandeep Singh (gagandeep16.singh@paytm.com)",
                "agency": "AchieversBpo",
                "reported_time": "Dec 23, 2025 afternoon",
                "symptom": "Connect Pro option not showing for assigned agents",
                "creditmate_status": "Working properly"
            },
            "affected_campaigns": [],
            "agent_diagnostics": {},
            "network_analysis": {},
            "recommendations": []
        }
        
        # Diagnose each affected campaign and its agents
        for issue in affected_issues:
            campaign_result = {
                "campaign_id": issue.campaign_id,
                "campaign_name": issue.campaign_name,
                "issue_description": issue.issue_description,
                "severity": issue.severity,
                "agent_count": len(issue.agent_emails),
                "agents_diagnosed": 0,
                "agents_with_issues": 0
            }
            
            # Diagnose each agent in the campaign
            for agent_email in issue.agent_emails:
                try:
                    # Convert email to cm_agent_id (in real system, would query by email)
                    agent_diagnostic = await self.rca_service.run_full_diagnostic(agent_email)
                    diagnostic_results["agent_diagnostics"][agent_email] = agent_diagnostic
                    
                    campaign_result["agents_diagnosed"] += 1
                    
                    # Check if agent has issues
                    if not agent_diagnostic.get("diagnosis", {}).get("is_active", False):
                        campaign_result["agents_with_issues"] += 1
                        
                except Exception as e:
                    logger.error("Error diagnosing agent", agent_email=agent_email, error=str(e))
                    diagnostic_results["agent_diagnostics"][agent_email] = {
                        "error": str(e),
                        "diagnosis": {"recommended_action": f"Diagnostic failed: {str(e)}"}
                    }
            
            diagnostic_results["affected_campaigns"].append(campaign_result)
        
        # Network analysis based on the IP whitelisting issue mentioned
        diagnostic_results["network_analysis"] = await self._analyze_network_issues()
        
        # Generate recommendations based on findings
        diagnostic_results["recommendations"] = self._generate_recommendations(diagnostic_results)
        
        return diagnostic_results
    
    async def _analyze_network_issues(self) -> Dict[str, Any]:
        """
        Analyze network-related issues based on the GitHub issue discussion
        """
        return {
            "ip_whitelisting": {
                "issue_reported": True,
                "reporter": "sangeeta Shokeen (sangeeta.shokeen@achieversbpo.com)",
                "details": "IP is not white listed with Paytm",
                "cti_team_response": "Cannot whitelist IPs at CTI end - Dhiraj Kumar"
            },
            "connectivity_status": {
                "creditmate": "Working properly",
                "connect_pro": "Connection not established",
                "cti_service": "Working fine across rest all agencies - Hari Shankar"
            },
            "probable_causes": [
                "IP whitelisting issue at Paytm end", 
                "Firewall blocking Connect Pro specific endpoints",
                "Agency network configuration issue",
                "Connect Pro service configuration for AchieversBpo"
            ]
        }
    
    def _generate_recommendations(self, diagnostic_results: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Generate actionable recommendations based on diagnostic results"""
        
        recommendations = []
        
        # Based on IP whitelisting issue
        recommendations.append({
            "priority": "HIGH",
            "category": "Network",
            "action": "Verify IP Whitelisting",
            "description": "Check if AchieversBpo IPs are whitelisted at Paytm end",
            "steps": [
                "Get current IP addresses from AchieversBpo",
                "Verify against Paytm whitelist configuration", 
                "Add missing IPs to whitelist if required",
                "Test connectivity after whitelisting"
            ],
            "owner": "Paytm Network Team"
        })
        
        # Based on agent diagnostic results
        agent_issues_count = sum(1 for result in diagnostic_results["agent_diagnostics"].values() 
                               if not result.get("diagnosis", {}).get("is_active", False))
        
        if agent_issues_count > 0:
            recommendations.append({
                "priority": "HIGH", 
                "category": "Agent Management",
                "action": "Re-register Inactive Agents",
                "description": f"{agent_issues_count} agents found inactive in vendor system",
                "steps": [
                    "Contact vendor to re-register inactive agents",
                    "Verify agent credentials and access tokens",
                    "Test Connect Pro functionality after re-registration"
                ],
                "owner": "CTI Vendor Team"
            })
        
        # Based on Connect Pro specific issue
        recommendations.append({
            "priority": "MEDIUM",
            "category": "Configuration", 
            "action": "Verify Connect Pro Configuration",
            "description": "Check Connect Pro specific configuration for AchieversBpo",
            "steps": [
                "Verify Connect Pro feature is enabled for affected campaigns",
                "Check agency-specific Connect Pro configuration",
                "Validate WebRTC settings for the agency",
                "Test with known working agent from different agency"
            ],
            "owner": "Connect Pro Team"
        })
        
        # Monitoring recommendation
        recommendations.append({
            "priority": "LOW",
            "category": "Monitoring",
            "action": "Implement Proactive Monitoring", 
            "description": "Set up monitoring to catch similar issues early",
            "steps": [
                "Monitor Connect Pro availability per agency",
                "Alert on agent registration failures", 
                "Track campaign assignment vs Connect Pro option visibility",
                "Regular health checks for critical campaigns"
            ],
            "owner": "Operations Team"
        })
        
        return recommendations
    
    async def check_campaign_health(self, campaign_id: str) -> Dict[str, Any]:
        """Check the health of a specific campaign"""
        
        health_result = {
            "campaign_id": campaign_id,
            "status": "unknown",
            "agent_count": 0,
            "agents_online": 0,
            "agents_with_connect_pro": 0,
            "issues_found": [],
            "last_checked": datetime.utcnow().isoformat()
        }
        
        try:
            # In a real implementation, would query campaign and associated agents
            # For now, return a template structure
            health_result.update({
                "status": "needs_attention",
                "issues_found": [
                    "Some agents not showing Connect Pro option",
                    "Potential IP whitelisting issue"
                ]
            })
            
        except Exception as e:
            logger.error("Error checking campaign health", campaign_id=campaign_id, error=str(e))
            health_result["error"] = str(e)
            
        return health_result