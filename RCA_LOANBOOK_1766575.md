# Root Cause Analysis: LoanBook ID 1766575 Error

## Issue Summary
- **Issue ID**: cm-collect-api-app-error-34c8
- **LoanBook ID**: 1766575
- **Primary Service**: cm-collect-api-app
- **Environment**: Test
- **Date Reported**: 2026-03-02
- **Severity**: TBD (under active investigation)

## Problem Statement
An error has been reported in `cm-collect-api-app` for `loanBookId=1766575`.
Initial ticket context confirms the error exists in logs, but does not include the exact error line or stack trace.

## Scope of Investigation
1. Validate log evidence in `cm-collect-api-app` first.
2. Correlate timeline with upstream/downstream services:
   - cm-loanbook-service
   - cm-campaign-manager
   - delivery and notification services
3. Confirm loanBook data integrity in the database.

## Current Findings (as of 2026-03-02)
- Incident context captured and investigation toolkit prepared.
- Targeted log and SQL commands are ready to run.
- Root cause not yet confirmed (awaiting concrete log extraction + DB evidence).

## Working Hypotheses

### Hypothesis 1: LoanBook state mismatch
`cm-collect-api-app` received a valid ID but the loanBook was in a state that failed collection workflow validation.

### Hypothesis 2: Serialization or type mismatch
The ID may be handled inconsistently (numeric vs string) across request boundaries or event payloads.

### Hypothesis 3: Downstream dependency error
The collect API call path may fail due to timeout/auth/data contract issues when calling dependent services.

### Hypothesis 4: Silent failure path
Failure may be logged at INFO level or via partial error patterns rather than standard ERROR/WARN entries.

### Hypothesis 5: Data integrity issue
Related records (deliveries/collections/notifications/audit) may be missing or inconsistent for loanBookId 1766575.

## Investigation Plan

### Phase 1: Focused log extraction (Day 1)
- [ ] Run service-focused monitor:
  - `./scripts/monitor_loanbook_errors.sh 1766575 72 true cm-collect-api-app`
- [ ] Capture exact error text, request ID, endpoint, timestamp.
- [ ] Identify whether exception is application, validation, or integration-related.

### Phase 2: Cross-service correlation (Day 1)
- [ ] Run broad monitor across all services:
  - `./scripts/monitor_loanbook_errors.sh 1766575 168 true`
- [ ] Match request/correlation IDs around the same timestamp window.
- [ ] Confirm whether failure originated upstream or inside collect-api.

### Phase 3: Database validation (Day 1-2)
- [ ] Execute `scripts/database_queries.sql`.
- [ ] Verify loanBook existence, status, campaign linkage, and related records.
- [ ] Review audit/system error records for this ID.

### Phase 4: Code-path and config review (Day 2)
- [ ] Check `cm-collect-api-app` validation and error handling paths.
- [ ] Verify config/deployment changes around reported incident time.
- [ ] Confirm schema/contract alignment with dependency services.

## Operational Commands

### Service-focused search
```bash
./scripts/monitor_loanbook_errors.sh 1766575 72 true cm-collect-api-app
```

### Analyzer report and generated queries
```bash
python3 scripts/loanbook_log_analyzer.py 1766575 --report
python3 scripts/loanbook_log_analyzer.py 1766575 --days 14 --service cm-collect-api-app
```

### Broader service sweep
```bash
./scripts/monitor_loanbook_errors.sh 1766575 168 true
```

## Evidence Log
| Timestamp | Source | Finding | Impact |
|-----------|--------|---------|--------|
| 2026-03-02 | User incident report | Error exists for loanBookId 1766575 in cm-collect-api-app | Triggered investigation |

## Risk Assessment
- **Short-term risk**: Repeated workflow failures for affected loanBook(s)
- **Medium-term risk**: Similar IDs could fail if root cause is logic/config issue
- **Long-term risk**: Poor observability if error surfaces only at INFO/non-standard patterns

## Success Criteria
- [ ] Exact failing log sequence identified
- [ ] Root cause validated with evidence
- [ ] Corrective change proposed/implemented
- [ ] Monitoring rule added to catch recurrence
- [ ] RCA updated with final resolution

---
**Status**: Investigation Started  
**Owner**: TBD  
**Next Update**: After first focused log extraction run
