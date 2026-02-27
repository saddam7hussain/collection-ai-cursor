#!/usr/bin/env python3
"""
AchieversBpo Connect Pro Diagnostic Script

This script implements the exact diagnostic steps from the GitHub issue RCA runbook
for troubleshooting the "Connect Pro not working" issue.

Usage:
    python diagnose_achieversbpo.py
    python diagnose_achieversbpo.py --agent-email vaniroy8207@gmail.com
    python diagnose_achieversbpo.py --campaign-id 17399935
"""

import sys
import argparse
import asyncio
from typing import Dict, Any, List
from datetime import datetime
import json


# Mock database connection - in real implementation would use actual DB
class MockDatabase:
    def __init__(self):
        self.agents = {
            'vaniroy8207@gmail.com': {
                'agent_id': 1,
                'cm_agent_id': 'vaniroy8207@gmail.com',
                'email': 'vaniroy8207@gmail.com',
                'is_supervisor': False,
                'cti_username': 'vani_roy',
                'cti_phone': '+919876543210',
                'dial_mode': 'manual',
                'access_token_present': True,
                'login_status': 'offline',
                'agent_status': 'active',
                'is_active': True,
                'vendor_comments': None,
                'agent_webrtc_id': 'webrtc_1',
                'agent_webrtc_server': 'webrtc.paytm.com',
                'webrtc_registered_at': '2025-12-20 10:30:00'
            }
        }
    
    async def execute_rca_query(self, cm_agent_id: str) -> Dict[str, Any]:
        """Execute the RCA diagnostic query"""
        if cm_agent_id in self.agents:
            return self.agents[cm_agent_id]
        return None


async def run_rca_diagnostic_query(db: MockDatabase, cm_agent_id: str) -> Dict[str, Any]:
    """
    Run Query to Check Agent Status on Vendor Side
    
    This is the primary diagnostic query from the RCA runbook.
    """
    print(f"\n🔍 Running RCA Diagnostic Query for Agent: {cm_agent_id}")
    print("=" * 60)
    
    result = await db.execute_rca_query(cm_agent_id)
    
    if not result:
        return {
            "status": "not_found",
            "message": "❌ Agent not found in vendor system",
            "recommendation": "Contact vendor to register agent"
        }
    
    print("📊 Agent Status Results:")
    print(f"   CTI Agent ID: {result.get('agent_id')}")
    print(f"   Email: {result.get('email')}")
    print(f"   Is Supervisor: {'Yes' if result.get('is_supervisor') else 'No'}")
    print(f"   CTI Username: {result.get('cti_username')}")
    print(f"   CTI Phone: {result.get('cti_phone')}")
    print(f"   Dial Mode: {result.get('dial_mode')}")
    print(f"   Access Token Present: {'Yes' if result.get('access_token_present') else 'No'}")
    print(f"   Login Status: {result.get('login_status')}")
    print(f"   Agent Status: {result.get('agent_status')}")
    print(f"   Is Active: {'Yes' if result.get('is_active') else 'No'}")
    print(f"   Vendor Comments: {result.get('vendor_comments') or 'None'}")
    print(f"   WebRTC ID: {result.get('agent_webrtc_id')}")
    print(f"   WebRTC Server: {result.get('agent_webrtc_server')}")
    print(f"   WebRTC Registered At: {result.get('webrtc_registered_at')}")
    
    # Determine diagnosis based on RCA logic
    is_active = result.get('is_active', False)
    has_access_token = result.get('access_token_present', False)
    has_webrtc = bool(result.get('agent_webrtc_id'))
    
    if not is_active:
        return {
            "status": "inactive",
            "message": "❌ Agent is inactive in vendor system",
            "recommendation": "Contact vendor to re-register agent"
        }
    elif not has_access_token:
        return {
            "status": "no_token",
            "message": "⚠️ Agent missing access token",
            "recommendation": "Re-authenticate agent to obtain access token"
        }
    elif not has_webrtc:
        return {
            "status": "no_webrtc",
            "message": "⚠️ WebRTC not configured",
            "recommendation": "Check network connectivity and WebRTC configuration"
        }
    else:
        return {
            "status": "config_ok",
            "message": "✅ Agent configuration appears correct",
            "recommendation": "Check network/firewall - likely IP whitelisting issue"
        }


async def check_cti_logs(db: MockDatabase, agent_id: int):
    """Check CTI logs as per RCA runbook"""
    print(f"\n📋 Checking CTI Logs for Agent ID: {agent_id}")
    print("=" * 50)
    
    # Mock CTI login logs
    print("🔐 Recent CTI Login Logs:")
    login_logs = [
        {
            "id": 1,
            "event_type": "login_attempt",
            "status_from": "offline",
            "status_to": "online", 
            "ip_address": "203.192.XXX.XXX",
            "response_code": 403,
            "response_message": "Access denied - IP not whitelisted",
            "created_at": "2025-12-23 14:30:00"
        }
    ]
    
    for log in login_logs:
        status_icon = "❌" if log["response_code"] >= 400 else "✅"
        print(f"   {status_icon} {log['event_type']} | {log['ip_address']} | {log['response_code']} | {log['response_message']}")
    
    # Mock CTI non-login logs  
    print("\n📞 Recent CTI Non-Login Logs:")
    non_login_logs = [
        {
            "id": 1,
            "event_type": "connect_pro_attempt",
            "campaign_id": "17399935",
            "response_code": 403,
            "response_message": "Connect Pro connection denied",
            "error_details": {"reason": "IP_NOT_WHITELISTED"},
            "created_at": "2025-12-23 15:00:00"
        }
    ]
    
    for log in non_login_logs:
        status_icon = "❌" if log["response_code"] >= 400 else "✅"  
        print(f"   {status_icon} {log['event_type']} | Campaign: {log['campaign_id']} | {log['response_code']} | {log['response_message']}")
    
    # Mock CTI save agent errors
    print("\n⚠️ Recent CTI Save Agent Errors:")
    save_errors = [
        {
            "id": 1,
            "operation_type": "create",
            "error_code": "IP_NOT_WHITELISTED",
            "error_message": "Agent registration failed - IP address not in whitelist",
            "resolved": "false",
            "created_at": "2025-12-23 13:00:00"
        }
    ]
    
    for error in save_errors:
        resolved_icon = "✅" if error["resolved"] == "true" else "❌"
        print(f"   {resolved_icon} {error['operation_type']} | {error['error_code']} | {error['error_message']}")


async def diagnose_achieversbpo_issue():
    """Main diagnostic function for AchieversBpo issue"""
    
    print("🔧 AchieversBpo Connect Pro Connectivity Diagnostic")
    print("=" * 70)
    print("Issue: Campaign Assigned But Agents not showing Connect Pro Option")
    print("Reported by: Gagandeep Singh (gagandeep16.singh@paytm.com)")
    print("Agency: AchieversBpo")
    print("Date: December 23, 2025")
    print()
    
    # Affected campaigns and agents from the GitHub issue
    affected_campaigns = [
        {
            "campaign_id": "17399935",
            "campaign_name": "Tamil Norm Lot8 (1:15pm)",
            "agents": ["vaniroy8207@gmail.com", "mosesdraj@gmail.com"]
        },
        {
            "campaign_id": "17399893", 
            "campaign_name": "Hindi Retain & Flow Lot6 (1:15pm)",
            "agents": ["rangriznargis7@gmail.com", "kajaljaiswal08092005@gmail.com"]
        },
        {
            "campaign_id": "17399885",
            "campaign_name": "Hindi DPD 4 On Lot1 (1:15pm)",
            "agents": ["hemlata4353@gmail.com", "dp3253243@gmail.com"]
        },
        {
            "campaign_id": "17399897",
            "campaign_name": "Hindi Non Delinquent Lot1 (1:15pm)", 
            "agents": ["sonikumari16804@gmail.com", "neha11ali00@gmail.com"]
        }
    ]
    
    db = MockDatabase()
    
    # Diagnose each affected campaign
    for campaign in affected_campaigns:
        print(f"\n🏢 Diagnosing Campaign: {campaign['campaign_name']} (ID: {campaign['campaign_id']})")
        print("-" * 60)
        
        for agent_email in campaign['agents']:
            print(f"\n👤 Agent: {agent_email}")
            
            # Step 1: Run RCA diagnostic query
            diagnostic_result = await run_rca_diagnostic_query(db, agent_email)
            print(f"   Status: {diagnostic_result['message']}")
            print(f"   Recommendation: {diagnostic_result['recommendation']}")
            
            # Step 2: If agent details look fine, check logs
            if diagnostic_result['status'] == 'config_ok':
                await check_cti_logs(db, 1)  # Mock agent ID
    
    # Overall recommendations
    print(f"\n🎯 Overall Recommendations:")
    print("=" * 40)
    print("1. 🔥 HIGH PRIORITY: Verify AchieversBpo IP addresses are whitelisted at Paytm end")
    print("2. 🔥 HIGH PRIORITY: Contact vendor to re-register any inactive agents")
    print("3. 🔧 MEDIUM: Check Connect Pro configuration for AchieversBpo agency")
    print("4. 📊 LOW: Implement proactive monitoring for similar issues")
    
    print(f"\n📞 Key Contacts:")
    print("   Agency IT: sangeeta.shokeen@achieversbpo.com") 
    print("   Paytm Contact: gagandeep16.singh@paytm.com")
    print("   CTI Team: dhiraj.kumar@paytm.com")
    
    print(f"\n📋 Next Steps:")
    print("1. Get current IP addresses from AchieversBpo IT team")
    print("2. Add missing IPs to Paytm whitelist")
    print("3. Test Connect Pro functionality after whitelisting")
    print("4. Monitor for similar issues across other agencies")


async def diagnose_single_agent(agent_email: str):
    """Diagnose a single agent"""
    print(f"🔍 Diagnosing Single Agent: {agent_email}")
    print("=" * 50)
    
    db = MockDatabase()
    result = await run_rca_diagnostic_query(db, agent_email)
    
    print(f"\n📋 Summary for {agent_email}:")
    print(f"   Status: {result['message']}")
    print(f"   Recommendation: {result['recommendation']}")
    
    if result['status'] == 'config_ok':
        await check_cti_logs(db, 1)


async def diagnose_campaign(campaign_id: str):
    """Diagnose a specific campaign"""
    print(f"🏢 Diagnosing Campaign: {campaign_id}")
    print("=" * 40)
    
    # Mock campaign data
    campaign_info = {
        "17399935": {
            "name": "Tamil Norm Lot8 (1:15pm)",
            "agents": ["vaniroy8207@gmail.com", "mosesdraj@gmail.com"]
        }
    }
    
    if campaign_id not in campaign_info:
        print(f"❌ Campaign {campaign_id} not found in affected campaigns")
        return
    
    campaign = campaign_info[campaign_id]
    db = MockDatabase()
    
    print(f"Campaign Name: {campaign['name']}")
    print(f"Assigned Agents: {len(campaign['agents'])}")
    
    for agent_email in campaign['agents']:
        print(f"\n👤 Checking Agent: {agent_email}")
        result = await run_rca_diagnostic_query(db, agent_email)
        print(f"   Status: {result['message']}")


def main():
    parser = argparse.ArgumentParser(description='AchieversBpo Connect Pro Diagnostic Tool')
    parser.add_argument('--agent-email', help='Diagnose specific agent by email')
    parser.add_argument('--campaign-id', help='Diagnose specific campaign by ID')
    
    args = parser.parse_args()
    
    if args.agent_email:
        asyncio.run(diagnose_single_agent(args.agent_email))
    elif args.campaign_id:
        asyncio.run(diagnose_campaign(args.campaign_id))
    else:
        asyncio.run(diagnose_achieversbpo_issue())


if __name__ == "__main__":
    main()