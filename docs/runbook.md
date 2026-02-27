# Connect Pro Incident Response Runbook

## 🚨 AchieversBpo Connect Pro Connectivity Issue - Response Guide

**Based on GitHub Issue**: Connect Pro not working - agents assigned to campaigns but not showing Connect Pro option

---

## 📋 Issue Classification

### **Priority Level**: 🔴 HIGH  
### **Issue Type**: Connectivity / IP Whitelisting
### **Affected Agency**: AchieversBpo
### **Impact**: 8 agents across 4 campaigns unable to access Connect Pro

---

## 🎯 Initial Response (0-15 minutes)

### 1. Acknowledge Issue
```bash
# Immediate acknowledgment template
Subject: [URGENT] Connect Pro Issue - AchieversBpo - Investigating

Hi Gagandeep,

Issue acknowledged: AchieversBpo agents not seeing Connect Pro option.
Investigation started. Initial ETA: 30 minutes.

Team assigned: Connect Pro Support
Incident ID: CPO-$(date +%Y%m%d)-001

Best regards,
Connect Pro Support Team
```

### 2. Quick Triage
```bash
# Run immediate diagnostic
python scripts/diagnose_achieversbpo.py

# Expected output indicators:
# ✅ = Normal operation  
# ⚠️  = Requires attention
# ❌ = Critical issue
```

### 3. Check System Status
```bash
# Verify Connect Pro service health
curl -X GET "http://localhost:8000/health"

# Check if this is a widespread issue
python scripts/connect_pro_monitor.py --report
```

---

## 🔍 Detailed Investigation (15-30 minutes)

### Phase 1: Agent Status Analysis

Run RCA diagnostic queries for affected agents:

```bash
# Check all affected agents
for agent in "vaniroy8207@gmail.com" "mosesdraj@gmail.com" "rangriznargis7@gmail.com" "kajaljaiswal08092005@gmail.com" "hemlata4353@gmail.com" "dp3253243@gmail.com" "sonikumari16804@gmail.com" "neha11ali00@gmail.com"; do
    echo "Checking $agent"
    python scripts/diagnose_achieversbpo.py --agent-email "$agent"
done
```

**Key Indicators:**
- `is_active = false` → Agent re-registration needed
- `AccessTokenPresent = No` → Authentication issue
- `agent_webrtc_id = null` → WebRTC configuration missing
- `403 Forbidden` in logs → IP whitelisting issue

### Phase 2: IP Whitelisting Analysis  

```bash
# Check IP whitelist status for AchieversBpo
curl -X GET "http://localhost:8000/api/v1/whitelist/achieversbpo-diagnosis"
```

**Expected Response:**
```json
{
  "agency": "AchieversBpo",
  "issue": "IP is not white listed with Paytm", 
  "current_status": {
    "total_entries": 0,
    "approved_entries": 0,
    "pending_entries": 1
  },
  "required_actions": [
    "Get current IP addresses from AchieversBpo IT team",
    "Add IPs to Paytm whitelist configuration",
    "Test Connect Pro connectivity after whitelisting"
  ]
}
```

### Phase 3: Campaign Configuration Check

```bash
# Check affected campaigns
for campaign in "17399935" "17399893" "17399885" "17399897"; do
    curl -X GET "http://localhost:8000/api/v1/agents/campaign/$campaign/health"
done
```

---

## 🛠️ Resolution Steps (30-60 minutes)

### Scenario A: IP Whitelisting Issue (Most Likely)

**Symptoms:**
- Agents show 403 Forbidden in CTI logs
- "IP is not white listed with Paytm" error
- Other agencies working normally

**Resolution:**

1. **Get AchieversBpo IP Addresses**
   ```bash
   # Contact agency IT (sangeeta.shokeen@achieversbpo.com)
   # Request current IP addresses
   # Expected format: 203.192.XXX.XXX, 115.118.XXX.XXX
   ```

2. **Add IPs to Whitelist**
   ```bash
   # Automated IP addition
   python scripts/auto_resolve.py --issue-type ip_whitelist --agency achieversbpo
   ```

3. **Request Approval**
   ```bash
   # Manual step - contact network admin
   # Approval URL: https://paytm-admin.com/ip-whitelist/approve
   # Estimated time: 15-30 minutes
   ```

4. **Test Resolution**
   ```bash
   # After approval, test with sample agent
   python scripts/diagnose_achieversbpo.py --agent-email vaniroy8207@gmail.com
   ```

### Scenario B: Agent Registration Issues

**Symptoms:**
- `is_active = false` in agent status
- `CTISaveAgentError` entries with registration failures

**Resolution:**

```bash
# Re-register affected agents
python scripts/auto_resolve.py --issue-type agent_registration --agent vaniroy8207@gmail.com
```

### Scenario C: Campaign Configuration Issues

**Symptoms:**
- Agents active but Connect Pro option still not visible
- Campaign settings show Connect Pro disabled

**Resolution:**

```sql
-- Check campaign configuration
SELECT campaign_id, campaign_name, connect_pro_enabled, connect_pro_required 
FROM campaigns 
WHERE campaign_id IN ('17399935', '17399893', '17399885', '17399897');

-- Enable Connect Pro if disabled
UPDATE campaigns 
SET connect_pro_enabled = TRUE, connect_pro_required = TRUE 
WHERE campaign_id IN ('17399935', '17399893', '17399885', '17399897');
```

---

## 🚀 Full Automated Resolution

For comprehensive fix of all identified issues:

```bash
# Run complete resolution workflow
python scripts/auto_resolve.py --full-resolution --agency achieversbpo

# Monitor resolution progress
tail -f logs/resolution.log
```

**Expected Timeline:**
- IP Whitelisting: 30-45 minutes (includes approval wait)
- Agent Re-registration: 10-15 minutes  
- Campaign Configuration: 5 minutes
- Testing & Validation: 15 minutes

---

## ✅ Verification & Testing (60-75 minutes)

### 1. System Verification
```bash
# Verify all agents are active
python scripts/diagnose_achieversbpo.py

# Expected: All agents showing ✅ status
```

### 2. Functional Testing
```bash
# Test with sample agents
# Manual steps:
# 1. Login as vaniroy8207@gmail.com
# 2. Navigate to campaign 17399935  
# 3. Verify Connect Pro option is visible
# 4. Test Connect Pro connection
```

### 3. Monitoring Setup
```bash
# Start continuous monitoring
python scripts/connect_pro_monitor.py &

# Verify AchieversBpo shows ✅ healthy status
```

---

## 📞 Communication Templates

### Issue Update Template
```
Subject: [UPDATE] Connect Pro Issue - AchieversBpo - Resolution in Progress

Hi Gagandeep/Team,

UPDATE on AchieversBpo Connect Pro issue:

CURRENT STATUS: Resolving IP whitelisting issue
PROGRESS: 70% complete
NEXT STEPS: 
- IP approval pending (15 min ETA)  
- Testing with sample agents
- Full verification

AFFECTED:
- 4 campaigns: 17399935, 17399893, 17399885, 17399897
- 8 agents: vaniroy8207@gmail.com, mosesdraj@gmail.com, etc.

ETA TO RESOLUTION: 30 minutes

Contact: [your-name]@paytm.com
Incident ID: CPO-$(date +%Y%m%d)-001
```

### Resolution Complete Template  
```
Subject: [RESOLVED] Connect Pro Issue - AchieversBpo - Back Online

Hi Gagandeep/Team,

✅ RESOLVED: AchieversBpo Connect Pro connectivity issue

RESOLUTION SUMMARY:
- Root cause: IP addresses not whitelisted at Paytm end
- Solution: Added AchieversBpo IPs to Paytm whitelist
- Testing: All 8 agents now have Connect Pro access
- Monitoring: Continuous monitoring enabled

AFFECTED SYSTEMS NOW OPERATIONAL:
✅ Campaign 17399935 - Tamil Norm Lot8 (1:15pm)
✅ Campaign 17399893 - Hindi Retain & Flow Lot6 (1:15pm)  
✅ Campaign 17399885 - Hindi DPD 4 On Lot1 (1:15pm)
✅ Campaign 17399897 - Hindi Non Delinquent Lot1 (1:15pm)

PREVENTIVE MEASURES:
- Added AchieversBpo to proactive monitoring
- Implemented automated IP whitelisting alerts
- Updated runbook with this scenario

Resolution Time: 75 minutes
Incident ID: CPO-$(date +%Y%m%d)-001

Thanks for your patience.

Best regards,
Connect Pro Support Team
```

---

## 🔄 Post-Incident Actions

### 1. Incident Report
```bash
# Generate incident report
python scripts/generate_incident_report.py --incident CPO-$(date +%Y%m%d)-001
```

### 2. Update Monitoring
```bash
# Add AchieversBpo to enhanced monitoring
# Edit scripts/connect_pro_monitor.py
# Set check_interval_minutes=2 for AchieversBpo
```

### 3. Documentation Updates
- Update IP whitelist documentation
- Add AchieversBpo-specific notes
- Update escalation procedures

### 4. Knowledge Base Entry
```markdown
## Issue: Agents Not Showing Connect Pro Option

**Symptoms**: Campaign assigned but Connect Pro option not visible
**Root Cause**: IP whitelisting issue
**Resolution**: Add agency IPs to Paytm whitelist  
**Prevention**: Proactive IP monitoring for new agencies
**Time to Resolve**: ~75 minutes including approval wait
```

---

## 📊 Key Metrics & KPIs

### Response Metrics
- **MTTR (Mean Time To Repair)**: Target < 90 minutes
- **First Response Time**: Target < 15 minutes
- **Resolution Success Rate**: Target > 95%

### Issue Classification
- **P1 Critical**: Service completely down (all agencies)
- **P2 High**: Single agency completely affected (this case)  
- **P3 Medium**: Partial functionality impact
- **P4 Low**: Minor issues or single agent impact

### Escalation Matrix
| Time | Action | Contact |
|------|---------|---------|
| 0-15 min | Acknowledge & investigate | On-call engineer |
| 15-45 min | Active resolution | Team lead |  
| 45-90 min | Escalate if not resolved | Manager |
| 90+ min | Executive escalation | Director |

---

## 🔧 Tools & Commands Quick Reference

### Diagnostic Commands
```bash
# Quick health check
python scripts/diagnose_achieversbpo.py

# Specific agent check  
python scripts/diagnose_achieversbpo.py --agent-email [email]

# Campaign health
curl -X GET "http://localhost:8000/api/v1/agents/campaign/[id]/health"
```

### Resolution Commands
```bash  
# IP whitelisting
python scripts/auto_resolve.py --issue-type ip_whitelist --agency achieversbpo

# Agent re-registration
python scripts/auto_resolve.py --issue-type agent_registration --agent [email]

# Full resolution
python scripts/auto_resolve.py --full-resolution --agency achieversbpo
```

### Monitoring Commands
```bash
# Start monitoring
python scripts/connect_pro_monitor.py

# Generate report
python scripts/connect_pro_monitor.py --report
```

---

## 🆘 Emergency Contacts

| Role | Primary | Secondary | Escalation |
|------|---------|-----------|------------|
| **Connect Pro Team** | oncall@paytm.com | team-lead@paytm.com | manager@paytm.com |
| **Network Team** | network@paytm.com | network-oncall@paytm.com | network-manager@paytm.com |
| **CTI Team** | dhiraj.kumar@paytm.com | cti-team@paytm.com | cti-manager@paytm.com |

### Agency Contacts (AchieversBpo)
| Role | Contact | Email |
|------|---------|-------|
| **IT Lead** | Sangeeta Shokeen | sangeeta.shokeen@achieversbpo.com |
| **Manager** | Pratibha | manager@achieversbpo.com |
| **Operations** | Jatin | Jatin@achieversbpo.com |

---

## 📚 References

- [GitHub Issue Thread](link-to-issue)
- [Connect Pro Architecture](link-to-docs)  
- [IP Whitelisting Process](link-to-process)
- [Agent Management Guide](link-to-guide)
- [Escalation Procedures](link-to-escalation)

---

**Document Version**: 1.0  
**Last Updated**: December 2025  
**Next Review**: March 2026  
**Owner**: Connect Pro DevOps Team