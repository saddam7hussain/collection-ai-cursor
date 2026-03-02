# Root Cause Analysis (RCA): loanBookId 1766575

## 1) Problem statement

An error involving `loanBookId=1766575` was reported in `cm-collect-api-app` (test environment).  
At intake time, the exact stack trace and timestamp were not included.

## 2) Scope

- Service under investigation: `cm-collect-api-app`
- Identifier: `loanBookId 1766575`
- Environment: test
- Impact type: unknown (needs validation against request and downstream outcomes)

## 3) Key questions

1. Does `loanBookId 1766575` exist and have a valid lifecycle state?
2. Was request payload shape valid at the failing entrypoint?
3. Did the service parse the ID consistently as string/number?
4. Was failure swallowed/logged at INFO instead of ERROR?
5. Was this isolated or part of a repeated failure pattern?

## 4) Probable technical causes (to confirm)

### Cause A: Numeric/string mismatch (high-probability candidate)

**Pattern**: one module emits `1766575` (number), another expects `"1766575"` (string), causing validation failure or query mismatch.

**Validation**:
- Check request payload logs for both forms.
- Check parser and DB query code path for strict type checks.

### Cause B: Missing/invalid DB record

**Pattern**: ID referenced in logs but no current valid record in DB.

**Validation**:
- Run lookup, status, and audit queries for `1766575`.

### Cause C: Non-actionable logging

**Pattern**: business validation fails but logs remain INFO-level with no stack or error code.

**Validation**:
- Compare validation outcomes vs emitted log levels and fields.

## 5) Data to collect

- Full request/response envelope for the failing operation
- Correlation id / trace id / request id
- Error code and stack trace (if present)
- DB row snapshot + audit history
- Deployment/config changes near incident time

## 6) Remediation plan

1. **Normalize ID handling**
   - Convert incoming `loanBookId` to canonical string type at service boundary.
2. **Harden validation logging**
   - Any validation failure affecting processing should log at ERROR with structured fields.
3. **Add guardrails**
   - Reject malformed payloads with explicit error code and message.
4. **Improve observability**
   - Mandatory `traceId`, `loanBookId`, and endpoint on every failure log.

## 7) Verification plan

- Re-run failing scenario with `loanBookId=1766575` as number and as string.
- Confirm identical successful behavior after normalization.
- Confirm logs now include structured error details.
- Confirm no regression for existing string-based IDs.

## 8) Status tracker

- [x] Investigation toolkit added to branch
- [ ] Logs collected and correlated
- [ ] DB state confirmed
- [ ] Root cause validated with evidence
- [ ] Fix implemented in service repository
- [ ] Post-fix monitoring green for 24h
