# cm-collect-api-app error investigation (loanBookId: 1766575)

This repository branch contains investigation artifacts for the reported test-environment issue:

- **Summary**: error found in logs
- **Service**: `cm-collect-api-app`
- **LoanBook ID**: `1766575`
- **Environment**: test

## Quick start

### 1) Generate incident investigation report

```bash
python3 scripts/loanbook_log_analyzer.py 1766575 --service cm-collect-api-app --report
```

### 2) Generate search commands for the last 7 days

```bash
python3 scripts/loanbook_log_analyzer.py 1766575 --service cm-collect-api-app --days 7
```

### 3) Monitor local service logs for this ID

```bash
./scripts/monitor_cm_collect_api_app_errors.sh 1766575 24 true
```

### 4) Run investigation SQL checklist

```bash
# Adjust table names/columns to your environment if needed.
psql "$DATABASE_URL" -f scripts/database_queries.sql
```

## Files in this branch

- `LOANBOOK_ERROR_INVESTIGATION_1766575.md` - incident summary and investigation plan
- `RCA_LOANBOOK_1766575.md` - structured root cause analysis template and findings
- `scripts/loanbook_log_analyzer.py` - search pattern + query generator
- `scripts/monitor_cm_collect_api_app_errors.sh` - service-specific log monitor
- `scripts/database_queries.sql` - DB verification queries

## Investigation focus

Given that the issue references a specific `loanBookId` and service, this toolkit prioritizes:

1. Verifying whether `1766575` exists and is in a valid state in the database.
2. Correlating all logs for the same ID in `cm-collect-api-app` across ERROR/WARN/INFO.
3. Checking type/serialization mismatches (`1766575` numeric vs `"1766575"` string).
4. Verifying downstream dependencies and retries around the same timestamp window.

## Expected outcomes

- Fast triage checklist for on-call investigation.
- Repeatable command set for deeper RCA.
- Clear template to document findings and final resolution.
