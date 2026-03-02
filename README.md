# LoanBook Error Investigation Toolkit

Toolkit for investigating reported loanBook errors in Credit Mate services.

## Incident Overview
- **LoanBook ID**: 1766575
- **Service with reported error**: cm-collect-api-app
- **Environment**: Test
- **Summary**: Error found in logs (exact stack trace not attached yet)
- **Investigation Branch**: cursor/cm-collect-api-app-error-34c8

## Repository Structure

```
.
├── README.md                           # This file
├── LOANBOOK_ERROR_INVESTIGATION.md     # Current incident tracker
├── RCA_LOANBOOK_1766575.md             # Root cause analysis working doc
├── MICROSERVICES_ARCHITECTURE.md       # Service map and dependency notes
└── scripts/
    ├── loanbook_log_analyzer.py        # Search pattern and query generator
    ├── monitor_loanbook_errors.sh      # Multi-service log monitor
    └── database_queries.sql            # SQL investigation query set
```

## Quick Start

### 1) Generate triage report
```bash
python3 scripts/loanbook_log_analyzer.py 1766575 --report
```

### 2) Focused monitoring for cm-collect-api-app
```bash
./scripts/monitor_loanbook_errors.sh 1766575 72 true cm-collect-api-app
```

### 3) Broader 9-service sweep
```bash
./scripts/monitor_loanbook_errors.sh 1766575 168 true
```

### 4) Database checks
```bash
mysql -h your_db_host -u username -p < scripts/database_queries.sql
```

## Tool Notes

### `scripts/loanbook_log_analyzer.py`
- Generates search patterns for different logging formats.
- Produces Kibana-style query snippets by service.
- Can print a report template for investigation tracking.

Examples:
```bash
python3 scripts/loanbook_log_analyzer.py 1766575 --report
python3 scripts/loanbook_log_analyzer.py 1766575 --days 14
```

### `scripts/monitor_loanbook_errors.sh`
- Scans recent logs across services and writes per-service outputs to `/tmp`.
- Supports service filtering for faster targeted triage.
- Supports optional inclusion of INFO-level logs.

Examples:
```bash
./scripts/monitor_loanbook_errors.sh
./scripts/monitor_loanbook_errors.sh 1766575 24 false
./scripts/monitor_loanbook_errors.sh 1766575 24 true cm-collect-api-app
```

### `scripts/database_queries.sql`
Includes investigation queries for:
1. LoanBook existence/state validation
2. Related records (deliveries/collections/notifications)
3. Audit trail and system errors
4. Data integrity/orphan checks
5. Business rule checks
6. Recent activity timeline
7. Similar-ID pattern detection

## Investigation Workflow
1. Review `LOANBOOK_ERROR_INVESTIGATION.md` for current state.
2. Update `RCA_LOANBOOK_1766575.md` with findings from logs/DB.
3. Run focused checks on `cm-collect-api-app` first, then dependent services.
4. Validate loanBook data integrity and workflow state transitions.
5. Capture fix recommendation and prevention actions.

---

**Investigation Status**: In Progress  
**Last Updated**: 2026-03-02  
**Branch**: cursor/cm-collect-api-app-error-34c8