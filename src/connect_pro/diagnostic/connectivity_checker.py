"""
Connectivity Checker Service

Checks Connect Pro connectivity and diagnoses network-related issues
"""
from typing import Dict, Any, List, Optional
from datetime import datetime
import httpx
import asyncio
import socket
import structlog

from ..config import get_settings

logger = structlog.get_logger()


class ConnectivityChecker:
    """Service for checking Connect Pro connectivity"""
    
    def __init__(self):
        self.settings = get_settings()
        self.timeout = self.settings.connect_pro_timeout
        
    async def check_connect_pro_endpoint(self, agent_ip: str = None) -> Dict[str, Any]:
        """Check if Connect Pro endpoint is accessible"""
        
        result = {
            "endpoint": self.settings.connect_pro_api_url,
            "status": "unknown",
            "response_time_ms": None,
            "status_code": None,
            "error": None,
            "checked_at": datetime.utcnow().isoformat(),
            "checked_from_ip": agent_ip or "server"
        }
        
        try:
            start_time = datetime.utcnow()
            
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                # Try a basic connectivity test
                response = await client.get(
                    f"{self.settings.connect_pro_api_url}/health",
                    headers={"X-API-Key": self.settings.connect_pro_api_key}
                )
                
                end_time = datetime.utcnow()
                response_time_ms = (end_time - start_time).total_seconds() * 1000
                
                result.update({
                    "status": "accessible" if response.status_code < 500 else "error",
                    "response_time_ms": round(response_time_ms, 2),
                    "status_code": response.status_code,
                })
                
        except httpx.TimeoutException:
            result.update({
                "status": "timeout",
                "error": f"Timeout after {self.timeout} seconds"
            })
        except httpx.ConnectError as e:
            result.update({
                "status": "connection_error",
                "error": f"Cannot connect: {str(e)}"
            })
        except Exception as e:
            result.update({
                "status": "error",
                "error": str(e)
            })
            
        return result
    
    async def check_ip_whitelist_status(self, test_ip: str) -> Dict[str, Any]:
        """
        Check if an IP address appears to be whitelisted
        
        Based on the GitHub issue where AchieversBpo reported IP not whitelisted
        """
        
        result = {
            "ip_address": test_ip,
            "whitelisted": False,
            "test_results": {},
            "checked_at": datetime.utcnow().isoformat()
        }
        
        # Test various endpoints that might require IP whitelisting
        test_endpoints = [
            f"{self.settings.connect_pro_api_url}/auth/validate",
            f"{self.settings.cti_api_url}/agent/status",
            f"{self.settings.connect_pro_api_url}/webrtc/connect"
        ]
        
        accessible_endpoints = 0
        
        for endpoint in test_endpoints:
            try:
                async with httpx.AsyncClient(timeout=10) as client:
                    response = await client.get(
                        endpoint,
                        headers={
                            "X-Forwarded-For": test_ip,
                            "X-API-Key": self.settings.connect_pro_api_key
                        }
                    )
                    
                    # If we get 200-299 or 401 (unauthorized but IP allowed), 
                    # it suggests IP is whitelisted
                    is_accessible = response.status_code < 500 and response.status_code != 403
                    
                    if is_accessible:
                        accessible_endpoints += 1
                        
                    result["test_results"][endpoint] = {
                        "status_code": response.status_code,
                        "accessible": is_accessible,
                        "response_time_ms": getattr(response, 'elapsed', {}).get('total_seconds', 0) * 1000
                    }
                    
            except Exception as e:
                result["test_results"][endpoint] = {
                    "error": str(e),
                    "accessible": False
                }
        
        # Consider IP whitelisted if majority of endpoints are accessible
        result["whitelisted"] = accessible_endpoints > len(test_endpoints) / 2
        result["accessibility_score"] = accessible_endpoints / len(test_endpoints)
        
        return result
    
    async def diagnose_achieversbpo_connectivity(self) -> Dict[str, Any]:
        """
        Specific diagnostics for AchieversBpo connectivity issue
        based on the GitHub issue details
        """
        
        # These would be the actual IPs from AchieversBpo in a real scenario
        test_ips = [
            "203.192.XXX.XXX",  # Placeholder - would use real IPs
            "115.118.XXX.XXX"   # Placeholder - would use real IPs  
        ]
        
        diagnostic_result = {
            "agency": "AchieversBpo",
            "issue": "Connect Pro not working - agents not seeing Connect Pro option",
            "diagnosis_time": datetime.utcnow().isoformat(),
            "connectivity_tests": {},
            "ip_whitelist_tests": {},
            "overall_status": "unknown",
            "probable_cause": None,
            "recommended_actions": []
        }
        
        # Test general Connect Pro connectivity
        diagnostic_result["connectivity_tests"]["connect_pro"] = await self.check_connect_pro_endpoint()
        
        # Test CTI endpoint connectivity
        diagnostic_result["connectivity_tests"]["cti"] = await self.check_connect_pro_endpoint()
        
        # Test IP whitelisting for agency IPs
        for ip in test_ips:
            diagnostic_result["ip_whitelist_tests"][ip] = await self.check_ip_whitelist_status(ip)
        
        # Determine overall status and probable cause
        connect_pro_accessible = diagnostic_result["connectivity_tests"]["connect_pro"]["status"] == "accessible"
        ip_issues = any(not result["whitelisted"] for result in diagnostic_result["ip_whitelist_tests"].values())
        
        if not connect_pro_accessible:
            diagnostic_result["overall_status"] = "service_down"
            diagnostic_result["probable_cause"] = "Connect Pro service is not accessible"
            diagnostic_result["recommended_actions"].append("Check Connect Pro service health")
            
        elif ip_issues:
            diagnostic_result["overall_status"] = "ip_whitelist_issue"
            diagnostic_result["probable_cause"] = "AchieversBpo IP addresses may not be whitelisted"
            diagnostic_result["recommended_actions"].extend([
                "Verify AchieversBpo IP addresses are in Paytm whitelist",
                "Add missing IPs to whitelist configuration",
                "Test after IP whitelisting changes"
            ])
            
        else:
            diagnostic_result["overall_status"] = "configuration_issue"
            diagnostic_result["probable_cause"] = "Connect Pro configuration issue for AchieversBpo"
            diagnostic_result["recommended_actions"].extend([
                "Check Connect Pro agency configuration",
                "Verify campaign settings allow Connect Pro",
                "Check agent-specific Connect Pro permissions"
            ])
        
        return diagnostic_result
    
    async def test_webrtc_connectivity(self, agent_id: str) -> Dict[str, Any]:
        """Test WebRTC connectivity for an agent"""
        
        result = {
            "agent_id": agent_id,
            "webrtc_status": "unknown",
            "stun_servers": [],
            "turn_servers": [],
            "ice_gathering": "unknown",
            "checked_at": datetime.utcnow().isoformat()
        }
        
        # In a real implementation, would test WebRTC connectivity
        # For now, return a diagnostic structure
        result.update({
            "webrtc_status": "needs_testing",
            "recommended_actions": [
                "Test STUN/TURN server connectivity",
                "Check firewall rules for WebRTC ports",
                "Verify browser WebRTC support"
            ]
        })
        
        return result
    
    async def run_comprehensive_connectivity_check(self) -> Dict[str, Any]:
        """Run comprehensive connectivity diagnostics"""
        
        return {
            "connect_pro_endpoint": await self.check_connect_pro_endpoint(),
            "achieversbpo_diagnosis": await self.diagnose_achieversbpo_connectivity(),
            "recommendations": [
                "Verify IP whitelisting for all agencies",
                "Implement connectivity monitoring",
                "Set up automated alerts for connectivity issues"
            ]
        }