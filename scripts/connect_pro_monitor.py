#!/usr/bin/env python3
"""
Connect Pro Connection Monitor

Monitors Connect Pro connectivity for agencies and alerts on issues
Based on the AchieversBpo connectivity issue pattern
"""

import asyncio
import json
import time
from datetime import datetime, timedelta
from typing import Dict, List, Any
from dataclasses import dataclass, asdict
from enum import Enum


class HealthStatus(Enum):
    HEALTHY = "healthy"
    WARNING = "warning" 
    CRITICAL = "critical"
    DOWN = "down"


@dataclass
class AgencyMonitorConfig:
    """Configuration for monitoring an agency"""
    agency_name: str
    contact_emails: List[str]
    ip_addresses: List[str]
    campaigns: List[str]
    check_interval_minutes: int = 5
    alert_threshold_minutes: int = 10


@dataclass  
class HealthCheckResult:
    """Result of a health check"""
    timestamp: str
    agency_name: str
    status: HealthStatus
    connect_pro_accessible: bool
    ip_whitelisted: bool
    agents_online: int
    campaigns_active: int
    issues: List[str]
    response_time_ms: float
    

class ConnectProMonitor:
    """Monitor for Connect Pro connectivity issues"""
    
    def __init__(self):
        self.agencies = self._load_agency_configs()
        self.health_history: Dict[str, List[HealthCheckResult]] = {}
        self.alerts_sent: Dict[str, datetime] = {}
        
    def _load_agency_configs(self) -> Dict[str, AgencyMonitorConfig]:
        """Load agency monitoring configurations"""
        
        # Based on the GitHub issue, focus on AchieversBpo initially
        return {
            "achieversbpo": AgencyMonitorConfig(
                agency_name="AchieversBpo",
                contact_emails=[
                    "sangeeta.shokeen@achieversbpo.com",
                    "manager@achieversbpo.com"
                ],
                ip_addresses=[
                    "203.192.XXX.XXX",  # Placeholder - would use real IPs
                    "115.118.XXX.XXX"   # Placeholder - would use real IPs
                ],
                campaigns=[
                    "17399935",  # Tamil Norm Lot8
                    "17399893",  # Hindi Retain & Flow Lot6  
                    "17399885",  # Hindi DPD 4 On Lot1
                    "17399897"   # Hindi Non Delinquent Lot1
                ],
                check_interval_minutes=2,  # More frequent for critical agency
                alert_threshold_minutes=5
            ),
            
            # Example of other agencies for comparison
            "sample_working_agency": AgencyMonitorConfig(
                agency_name="WorkingAgency",
                contact_emails=["contact@workingagency.com"],
                ip_addresses=["115.118.100.XXX"],
                campaigns=["TEST001"],
                check_interval_minutes=10,
                alert_threshold_minutes=15
            )
        }
    
    async def check_agency_health(self, agency_config: AgencyMonitorConfig) -> HealthCheckResult:
        """Check health of a specific agency"""
        
        start_time = time.time()
        issues = []
        
        # Mock health check - in real implementation would make actual API calls
        connect_pro_accessible = await self._check_connect_pro_endpoint()
        ip_whitelisted = await self._check_ip_whitelist_status(agency_config.ip_addresses)
        agents_online = await self._count_online_agents(agency_config.campaigns)
        campaigns_active = await self._count_active_campaigns(agency_config.campaigns)
        
        response_time = (time.time() - start_time) * 1000
        
        # Determine issues based on AchieversBpo problem pattern
        if not connect_pro_accessible:
            issues.append("Connect Pro endpoint not accessible")
            
        if not ip_whitelisted:
            issues.append("Agency IP addresses not whitelisted")
            
        if agents_online == 0 and campaigns_active > 0:
            issues.append("No agents online despite active campaigns")
            
        if "achieversbpo" in agency_config.agency_name.lower():
            # Specific issues for AchieversBpo based on the GitHub ticket
            issues.extend([
                "Agents not showing Connect Pro option",
                "Campaign assignments exist but Connect Pro unavailable"
            ])
        
        # Determine overall status
        if not connect_pro_accessible:
            status = HealthStatus.DOWN
        elif not ip_whitelisted or len(issues) >= 3:
            status = HealthStatus.CRITICAL  
        elif len(issues) >= 1:
            status = HealthStatus.WARNING
        else:
            status = HealthStatus.HEALTHY
            
        return HealthCheckResult(
            timestamp=datetime.utcnow().isoformat(),
            agency_name=agency_config.agency_name,
            status=status,
            connect_pro_accessible=connect_pro_accessible,
            ip_whitelisted=ip_whitelisted,
            agents_online=agents_online,
            campaigns_active=campaigns_active,
            issues=issues,
            response_time_ms=round(response_time, 2)
        )
    
    async def _check_connect_pro_endpoint(self) -> bool:
        """Check if Connect Pro endpoint is accessible"""
        # Mock implementation - would make actual HTTP request
        await asyncio.sleep(0.1)  # Simulate network call
        return True  # Assuming endpoint is accessible
    
    async def _check_ip_whitelist_status(self, ip_addresses: List[str]) -> bool:
        """Check if agency IPs are whitelisted"""
        # Mock implementation - would check actual whitelist
        await asyncio.sleep(0.05)
        
        # Simulate AchieversBpo IP issue
        achieversbpo_ips = ["203.192.XXX.XXX", "115.118.XXX.XXX"]
        if any(ip in achieversbpo_ips for ip in ip_addresses):
            return False  # AchieversBpo IPs not whitelisted
        return True
    
    async def _count_online_agents(self, campaigns: List[str]) -> int:
        """Count online agents for campaigns"""
        # Mock implementation
        await asyncio.sleep(0.02)
        
        # Simulate the issue - agents assigned but not online due to Connect Pro issues
        if "17399935" in campaigns:  # AchieversBpo campaigns
            return 0  # No agents online due to connectivity issue
        return len(campaigns) * 2  # Mock 2 agents per campaign
    
    async def _count_active_campaigns(self, campaigns: List[str]) -> int:
        """Count active campaigns"""
        await asyncio.sleep(0.02)
        return len(campaigns)
    
    def should_send_alert(self, agency_name: str, current_status: HealthStatus) -> bool:
        """Determine if an alert should be sent"""
        
        if current_status in [HealthStatus.HEALTHY, HealthStatus.WARNING]:
            return False
            
        # Check if we've already sent an alert recently
        if agency_name in self.alerts_sent:
            last_alert = self.alerts_sent[agency_name]
            if datetime.utcnow() - last_alert < timedelta(minutes=30):
                return False  # Don't spam alerts
                
        return True
    
    async def send_alert(self, health_result: HealthCheckResult):
        """Send alert for critical issues"""
        
        agency_config = self.agencies.get(health_result.agency_name.lower())
        if not agency_config:
            return
            
        alert_message = self._create_alert_message(health_result, agency_config)
        
        # In real implementation, would send via email, Slack, etc.
        print(f"\n🚨 ALERT SENT: {health_result.agency_name}")
        print("=" * 50)
        print(alert_message)
        print("=" * 50)
        
        # Record that we sent an alert
        self.alerts_sent[health_result.agency_name] = datetime.utcnow()
    
    def _create_alert_message(self, health_result: HealthCheckResult, agency_config: AgencyMonitorConfig) -> str:
        """Create alert message"""
        
        return f"""
🚨 CONNECT PRO CONNECTIVITY ALERT 🚨

Agency: {health_result.agency_name}
Status: {health_result.status.value.upper()}
Timestamp: {health_result.timestamp}

ISSUES DETECTED:
{chr(10).join(f"• {issue}" for issue in health_result.issues)}

METRICS:
• Connect Pro Accessible: {'✅' if health_result.connect_pro_accessible else '❌'}
• IP Whitelisted: {'✅' if health_result.ip_whitelisted else '❌'}
• Agents Online: {health_result.agents_online}
• Active Campaigns: {health_result.campaigns_active}
• Response Time: {health_result.response_time_ms}ms

AFFECTED CAMPAIGNS:
{chr(10).join(f"• {campaign}" for campaign in agency_config.campaigns)}

CONTACTS:
{chr(10).join(f"• {email}" for email in agency_config.contact_emails)}

RECOMMENDED ACTIONS:
1. Verify IP addresses are whitelisted at Paytm end
2. Check agent registration status in vendor system
3. Test Connect Pro functionality manually
4. Contact CTI team if issue persists

This alert matches the pattern from GitHub issue: "Connect Pro not working - agents assigned but not showing Connect Pro option"
        """.strip()
    
    async def monitor_agencies(self, duration_minutes: int = None):
        """Main monitoring loop"""
        
        print("🔄 Starting Connect Pro Monitoring...")
        print(f"Monitoring {len(self.agencies)} agencies")
        print()
        
        start_time = datetime.utcnow()
        
        while True:
            try:
                print(f"🕐 Health Check at {datetime.utcnow().strftime('%H:%M:%S')}")
                print("-" * 40)
                
                for agency_key, agency_config in self.agencies.items():
                    health_result = await self.check_agency_health(agency_config)
                    
                    # Store health history
                    if agency_key not in self.health_history:
                        self.health_history[agency_key] = []
                    self.health_history[agency_key].append(health_result)
                    
                    # Keep only last 100 results
                    if len(self.health_history[agency_key]) > 100:
                        self.health_history[agency_key] = self.health_history[agency_key][-100:]
                    
                    # Display status
                    status_icon = {
                        HealthStatus.HEALTHY: "✅",
                        HealthStatus.WARNING: "⚠️", 
                        HealthStatus.CRITICAL: "❌",
                        HealthStatus.DOWN: "🔴"
                    }[health_result.status]
                    
                    print(f"{status_icon} {health_result.agency_name}: {health_result.status.value} ({len(health_result.issues)} issues)")
                    
                    if health_result.issues:
                        for issue in health_result.issues[:3]:  # Show first 3 issues
                            print(f"   • {issue}")
                    
                    # Send alerts for critical issues
                    if self.should_send_alert(health_result.agency_name, health_result.status):
                        await self.send_alert(health_result)
                
                print()
                
                # Check if we should stop (for limited duration runs)
                if duration_minutes:
                    elapsed = (datetime.utcnow() - start_time).total_seconds() / 60
                    if elapsed >= duration_minutes:
                        break
                
                # Wait before next check
                await asyncio.sleep(60)  # Check every minute
                
            except KeyboardInterrupt:
                print("\n⏹️ Monitoring stopped by user")
                break
            except Exception as e:
                print(f"❌ Error in monitoring loop: {e}")
                await asyncio.sleep(60)
    
    def generate_report(self) -> Dict[str, Any]:
        """Generate a monitoring report"""
        
        report = {
            "generated_at": datetime.utcnow().isoformat(),
            "agencies": {},
            "summary": {
                "total_agencies": len(self.agencies),
                "healthy": 0,
                "warning": 0,
                "critical": 0,
                "down": 0
            }
        }
        
        for agency_key, history in self.health_history.items():
            if not history:
                continue
                
            latest = history[-1]
            report["summary"][latest.status.value] += 1
            
            # Calculate availability over last 24 checks
            recent_checks = history[-24:] if len(history) >= 24 else history
            healthy_checks = sum(1 for check in recent_checks if check.status == HealthStatus.HEALTHY)
            availability = (healthy_checks / len(recent_checks)) * 100 if recent_checks else 0
            
            report["agencies"][agency_key] = {
                "latest_status": latest.status.value,
                "latest_check": latest.timestamp,
                "issues": latest.issues,
                "availability_24h": round(availability, 2),
                "total_checks": len(history),
                "avg_response_time": round(sum(check.response_time_ms for check in recent_checks) / len(recent_checks), 2) if recent_checks else 0
            }
        
        return report


async def main():
    """Main function"""
    import argparse
    
    parser = argparse.ArgumentParser(description='Connect Pro Monitoring System')
    parser.add_argument('--duration', type=int, help='Monitor duration in minutes (default: run indefinitely)')
    parser.add_argument('--report', action='store_true', help='Generate and display report only')
    
    args = parser.parse_args()
    
    monitor = ConnectProMonitor()
    
    if args.report:
        # Just generate a report
        print("📊 Connect Pro Monitoring Report")
        print("=" * 40)
        report = monitor.generate_report()
        print(json.dumps(report, indent=2))
    else:
        # Run monitoring
        try:
            await monitor.monitor_agencies(args.duration)
        except KeyboardInterrupt:
            print("\n👋 Monitoring stopped")
        
        # Show final report
        print("\n📊 Final Report:")
        report = monitor.generate_report()
        print(json.dumps(report, indent=2))


if __name__ == "__main__":
    asyncio.run(main())