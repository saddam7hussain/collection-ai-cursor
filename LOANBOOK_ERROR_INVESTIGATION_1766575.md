# LoanBook error investigation: 1766575

## Incident details

- **Ticket hint**: wide 760
- **Summary**: error found somewhere in logs (test)
- **Description**: error found in `cm-collect-api-app` with `loanBookId 1766575`
- **Environment**: test
- **Status**: in investigation

## Initial hypotheses

1. **Type mismatch**
   - `loanBookId` emitted as number in one component and expected as string in another.
2. **Data non-existence or stale reference**
   - `loanBookId 1766575` is referenced but not present (or soft-deleted) in source tables.
3. **State transition error**
   - loan book exists but is in a disallowed status for collection operation.
4. **Serialization/parsing issue**
   - malformed payload, null field, or key name mismatch (`loanBookId` vs `loan_book_id`).
5. **Silent failure pattern**
   - operation fails, but only INFO-level logs are written.

## Investigation checklist

### A) Log correlation (service first)

- [ ] Search `cm-collect-api-app` logs for exact ID `1766575`
- [ ] Include `ERROR`, `WARN`, and `INFO` level entries
- [ ] Pull +/- 5 min context around first and last hit
- [ ] Correlate by request id / trace id / correlation id
- [ ] Capture endpoint, actor, and payload shape

### B) Cross-service dependency check

- [ ] Check upstream caller logs for same correlation id
- [ ] Check downstream DB/API errors at same timestamps
- [ ] Validate retry/fallback behavior for failed calls

### C) Data validation

- [ ] Confirm `loanBookId 1766575` exists in DB
- [ ] Verify status and ownership fields are valid
- [ ] Check audit history for last state update
- [ ] Check for duplicate/conflicting records

### D) Code-path validation

- [ ] Review parser/DTO for numeric vs string ID handling
- [ ] Ensure logging includes both ID and correlation id at failure points
- [ ] Validate error handling does not suppress exceptions

## Suggested log patterns

Use all of these patterns to avoid false negatives:

- `loanBookId:1766575`
- `loanBookId: 1766575`
- `"loanBookId":"1766575"`
- `"loanBookId":1766575`
- `loan_book_id=1766575`
- `loanBookId.*1766575`

## Immediate mitigation suggestions

1. If type mismatch is confirmed, normalize all IDs to string at service boundaries.
2. Temporarily elevate validation failures from INFO to ERROR for this flow.
3. Add structured log fields: `loanBookId`, `traceId`, `endpoint`, `errorCode`.
4. Enable alerting for repeated failures on same `loanBookId`.

## Evidence log

_Fill this as commands are executed and findings are collected._

| Time (UTC) | Source | Command/Query | Finding |
|---|---|---|---|
| pending | cm-collect-api-app | pending | pending |
