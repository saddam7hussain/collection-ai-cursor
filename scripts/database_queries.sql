-- Investigation SQL checklist for loanBookId 1766575
-- Service context: cm-collect-api-app
--
-- Note:
-- 1) Replace table/column names where your schema differs.
-- 2) Keep this script read-only in production environments.

-- =====================================================================
-- Parameters (manual substitution if your DB doesn't support variables)
-- =====================================================================
-- Target LoanBook ID: 1766575

-- =====================================================================
-- 1) Core existence and current state
-- =====================================================================
SELECT
    id,
    status,
    created_at,
    updated_at
FROM loan_books
WHERE id::text = '1766575';

-- =====================================================================
-- 2) Collection-case references
-- =====================================================================
SELECT
    id,
    loan_book_id,
    case_status,
    assigned_to,
    updated_at
FROM collection_cases
WHERE loan_book_id::text = '1766575'
ORDER BY updated_at DESC
LIMIT 200;

-- =====================================================================
-- 3) Recent API/service errors referencing this ID
-- =====================================================================
SELECT
    service_name,
    error_level,
    error_code,
    message,
    correlation_id,
    created_at
FROM service_error_logs
WHERE service_name = 'cm-collect-api-app'
  AND (
      entity_id::text = '1766575'
      OR message ILIKE '%1766575%'
  )
ORDER BY created_at DESC
LIMIT 500;

-- =====================================================================
-- 4) Audit trail for loan book and collection entities
-- =====================================================================
SELECT
    entity_type,
    entity_id,
    action,
    changed_by,
    correlation_id,
    created_at
FROM audit_logs
WHERE (
    (entity_type = 'loan_book' AND entity_id::text = '1766575')
    OR message ILIKE '%1766575%'
)
ORDER BY created_at DESC
LIMIT 500;

-- =====================================================================
-- 5) Type mismatch and malformed payload hints
-- =====================================================================
SELECT
    id,
    request_id,
    endpoint,
    request_payload,
    response_status,
    created_at
FROM api_request_logs
WHERE service_name = 'cm-collect-api-app'
  AND (
      request_payload ILIKE '%"loanBookId":1766575%'
      OR request_payload ILIKE '%"loanBookId":"1766575"%'
      OR request_payload ILIKE '%loan_book_id%'
  )
ORDER BY created_at DESC
LIMIT 500;

-- =====================================================================
-- 6) Near-neighbor ID checks (gap/sequence context)
-- =====================================================================
SELECT
    id,
    status,
    created_at
FROM loan_books
WHERE id BETWEEN 1766565 AND 1766585
ORDER BY id;

-- =====================================================================
-- 7) Duplicate/conflicting active references
-- =====================================================================
SELECT
    loan_book_id,
    COUNT(*) AS active_case_count
FROM collection_cases
WHERE loan_book_id::text = '1766575'
  AND case_status IN ('ACTIVE', 'OPEN', 'IN_PROGRESS')
GROUP BY loan_book_id;
