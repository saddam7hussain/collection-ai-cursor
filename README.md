# LoanBook Error Investigation Toolkit

This repository contains comprehensive tools and documentation for investigating loanBook ID errors in the Credit Mate platform.

## Issue Overview
- **LoanBook ID**: 1766305
- **Issue**: Error found in logs but no ERROR/WARN/EXCEPTION logs found across microservices
- **Investigation Branch**: cursor/loanbook-id-error-7bef

## Repository Structure

```
.
├── README.md                           # This file
├── LOANBOOK_ERROR_INVESTIGATION.md     # Main investigation document
├── RCA_LOANBOOK_1766305.md            # Detailed Root Cause Analysis
├── MICROSERVICES_ARCHITECTURE.md      # Platform architecture documentation
└── scripts/
    ├── loanbook_log_analyzer.py       # Python tool for log analysis
    ├── monitor_loanbook_errors.sh     # Real-time monitoring script
    └── database_queries.sql           # SQL queries for investigation
```

## Quick Start

### 1. Run Initial Investigation
```bash
# Generate detailed investigation report for loanBook ID 1766305
python3 scripts/loanbook_log_analyzer.py 1766305 --report

# Monitor current logs for the specific loanBook ID
./scripts/monitor_loanbook_errors.sh 1766305 72 true
```

### 2. Database Analysis
```bash
# Execute database queries (adjust connection parameters as needed)
mysql -h your_db_host -u username -p < scripts/database_queries.sql
```

### 3. Extended Log Search
```bash
# Monitor all loanBook errors in the last 24 hours
./scripts/monitor_loanbook_errors.sh

# Monitor specific ID with INFO logs included for 7 days
./scripts/monitor_loanbook_errors.sh 1766305 168 true
```

## Tools Documentation

### Log Analyzer (`loanbook_log_analyzer.py`)
Python script that generates comprehensive search patterns and investigation commands.

**Features**:
- Multiple search pattern generation
- Elasticsearch/Kibana query generation
- Investigation report templates
- Service-specific analysis

**Usage**:
```bash
# Generate investigation report
python3 scripts/loanbook_log_analyzer.py 1766305 --report

# Generate search commands for 14 days
python3 scripts/loanbook_log_analyzer.py 1766305 --days 14
```

### Error Monitor (`monitor_loanbook_errors.sh`)
Real-time monitoring script for tracking loanBook errors across all microservices.

**Features**:
- Multi-service log monitoring
- Configurable time ranges
- Pattern-based searching
- Summary report generation

**Usage**:
```bash
# Basic monitoring (last 24 hours)
./scripts/monitor_loanbook_errors.sh

# Specific loanBook ID with extended range
./scripts/monitor_loanbook_errors.sh 1766305 72

# Include INFO logs in search
./scripts/monitor_loanbook_errors.sh 1766305 24 true
```

### Database Queries (`database_queries.sql`)
Comprehensive SQL queries for database investigation.

**Sections**:
1. Core loanBook data validation
2. Related records analysis
3. Audit trail investigation
4. Data integrity checks
5. Business rule validation
6. Recent activity analysis
7. Similar issues detection

## Investigation Workflow

### Phase 1: Initial Assessment
1. Read `LOANBOOK_ERROR_INVESTIGATION.md`
2. Review `RCA_LOANBOOK_1766305.md`
3. Understand platform architecture in `MICROSERVICES_ARCHITECTURE.md`

### Phase 2: Extended Log Analysis
1. Run log analyzer with extended time range
2. Use monitoring script for real-time tracking
3. Check INFO level logs for silent failures

### Phase 3: Database Investigation
1. Execute database queries from `scripts/database_queries.sql`
2. Verify loanBook existence and state
3. Check related records and audit trail

### Phase 4: Business Logic Analysis
1. Review campaign rules and eligibility
2. Validate business rule compliance
3. Check for state transition issues

## Microservices Architecture

The platform consists of 9 core microservices:

**Campaign Management**:
- cm-campaign-manager
- cm-campaign-notification-forward-flow  
- cm-campaign-notification-backward-flow

**Loan & Delivery Services**:
- cm-loanbook-service
- cm-delivery-service-creator
- cm-delivery-service-vendor-forward-flow
- cm-delivery-service-vendor-backward-flow

**Collection & Logging**:
- cm-collect-api-app
- cm-prod-emr-logs

## Investigation Hypotheses

1. **Silent Failure**: Error occurred but not logged at ERROR level
2. **Time Range Issue**: Error outside 3-day search window
3. **Business Logic Error**: Validation failure without error logging
4. **Data Corruption**: Inconsistent loanBook data
5. **External System Issue**: Vendor system problems

## Monitoring & Alerting

### Key Metrics to Track
- LoanBook ID validation rates
- Service-to-service call success rates
- Error rates by service
- Queue depths and processing times

### Recommended Alerts
- Error rate > 1% for core services
- Response time > 5s for critical paths
- Failed loanBook validations > 10/minute

## Next Steps

1. Execute extended log analysis (14+ days)
2. Run comprehensive database queries
3. Check business rule validation logic
4. Review vendor system logs
5. Implement enhanced monitoring

## Support & Contact

For questions or assistance with this investigation:
- Review documentation in this repository
- Execute provided scripts and queries
- Follow investigation workflow phases
- Update RCA document with findings

---

**Investigation Status**: In Progress  
**Last Updated**: 2026-02-27  
**Branch**: cursor/loanbook-id-error-7bef