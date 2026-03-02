-- Database Investigation Queries for LoanBook ID 1766575
-- Execute these queries to investigate the loanBook error

-- =====================================
-- 1. CORE LOANBOOK DATA VALIDATION
-- =====================================

-- Check if loanBookId exists and its current state
SELECT 
    id as loan_book_id,
    status,
    created_at,
    updated_at,
    campaign_id,
    customer_id,
    amount,
    currency,
    DATEDIFF(NOW(), created_at) as age_in_days
FROM loan_books 
WHERE id = 1766575;

-- Check related campaign information
SELECT 
    c.id as campaign_id,
    c.name as campaign_name,
    c.status as campaign_status,
    c.created_at as campaign_created,
    c.rules as campaign_rules,
    lb.id as loan_book_id,
    lb.status as loan_book_status
FROM campaigns c
INNER JOIN loan_books lb ON c.id = lb.campaign_id
WHERE lb.id = 1766575;

-- =====================================
-- 2. RELATED RECORDS ANALYSIS
-- =====================================

-- Check for delivery records
SELECT 
    'deliveries' as table_name,
    COUNT(*) as record_count,
    MIN(created_at) as earliest_record,
    MAX(created_at) as latest_record,
    GROUP_CONCAT(DISTINCT status) as statuses
FROM deliveries 
WHERE loan_book_id = 1766575

UNION ALL

-- Check for collection records  
SELECT 
    'collections' as table_name,
    COUNT(*) as record_count,
    MIN(created_at) as earliest_record,
    MAX(created_at) as latest_record,
    GROUP_CONCAT(DISTINCT status) as statuses
FROM collections 
WHERE loan_book_id = 1766575

UNION ALL

-- Check for notification records
SELECT 
    'notifications' as table_name,
    COUNT(*) as record_count,
    MIN(created_at) as earliest_record,
    MAX(created_at) as latest_record,
    GROUP_CONCAT(DISTINCT status) as statuses
FROM notifications 
WHERE loan_book_id = 1766575;

-- =====================================
-- 3. AUDIT TRAIL INVESTIGATION
-- =====================================

-- Check audit logs for this loanBookId
SELECT 
    id,
    action,
    entity_type,
    entity_id,
    old_values,
    new_values,
    user_id,
    service_name,
    created_at,
    ip_address
FROM audit_logs 
WHERE entity_type = 'loan_book' 
  AND entity_id = '1766575'
ORDER BY created_at DESC
LIMIT 25;

-- Check for any system errors related to this ID
SELECT 
    id,
    error_type,
    error_message,
    service_name,
    entity_type,
    entity_id,
    stack_trace,
    created_at
FROM system_errors 
WHERE entity_id = '1766575' 
   OR error_message LIKE '%1766575%'
ORDER BY created_at DESC
LIMIT 20;

-- =====================================
-- 4. DATA INTEGRITY CHECKS
-- =====================================

-- Check for orphaned records
SELECT 
    'Orphaned Deliveries' as issue_type,
    COUNT(*) as count
FROM deliveries d
LEFT JOIN loan_books lb ON d.loan_book_id = lb.id
WHERE d.loan_book_id = 1766575 AND lb.id IS NULL

UNION ALL

SELECT 
    'Orphaned Collections' as issue_type,
    COUNT(*) as count
FROM collections c
LEFT JOIN loan_books lb ON c.loan_book_id = lb.id  
WHERE c.loan_book_id = 1766575 AND lb.id IS NULL

UNION ALL

SELECT 
    'Orphaned Notifications' as issue_type,
    COUNT(*) as count
FROM notifications n
LEFT JOIN loan_books lb ON n.loan_book_id = lb.id
WHERE n.loan_book_id = 1766575 AND lb.id IS NULL;

-- =====================================
-- 5. BUSINESS RULE VALIDATION
-- =====================================

-- Check campaign eligibility rules for this loanBook
SELECT 
    lb.id as loan_book_id,
    c.rules as campaign_rules,
    lb.amount,
    lb.customer_id,
    cust.credit_score,
    cust.risk_category,
    CASE 
        WHEN lb.amount > JSON_EXTRACT(c.rules, '$.max_loan_amount') THEN 'AMOUNT_EXCEEDED'
        WHEN cust.credit_score < JSON_EXTRACT(c.rules, '$.min_credit_score') THEN 'CREDIT_SCORE_LOW'
        WHEN cust.risk_category = 'HIGH' AND JSON_EXTRACT(c.rules, '$.allow_high_risk') = false THEN 'HIGH_RISK_REJECTED'
        ELSE 'RULES_SATISFIED'
    END as rule_validation_status
FROM loan_books lb
INNER JOIN campaigns c ON lb.campaign_id = c.id
LEFT JOIN customers cust ON lb.customer_id = cust.id
WHERE lb.id = 1766575;

-- =====================================
-- 6. RECENT ACTIVITY ANALYSIS
-- =====================================

-- Check for recent activity (last 14 days) related to this loanBook
SELECT 
    'loan_books' as source_table,
    'UPDATE' as activity_type,
    updated_at as activity_time,
    status as current_status
FROM loan_books 
WHERE id = 1766575 
  AND updated_at >= DATE_SUB(NOW(), INTERVAL 14 DAY)

UNION ALL

SELECT 
    'deliveries' as source_table,
    CONCAT('DELIVERY_', status) as activity_type,
    created_at as activity_time,
    status as current_status
FROM deliveries 
WHERE loan_book_id = 1766575
  AND created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY)

UNION ALL

SELECT 
    'collections' as source_table,
    CONCAT('COLLECTION_', status) as activity_type,
    created_at as activity_time,
    status as current_status
FROM collections 
WHERE loan_book_id = 1766575
  AND created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY)

ORDER BY activity_time DESC;

-- =====================================
-- 7. SIMILAR ISSUES DETECTION
-- =====================================

-- Look for similar loanBookIds with issues (nearby IDs)
SELECT 
    id as loan_book_id,
    status,
    created_at,
    updated_at,
    CASE 
        WHEN id BETWEEN 1766570 AND 1766580 THEN 'NEARBY_ID'
        ELSE 'OTHER'
    END as id_proximity
FROM loan_books 
WHERE id BETWEEN 1766570 AND 1766580
ORDER BY id;

-- Check for patterns in system errors around the same time
SELECT 
    DATE(created_at) as error_date,
    service_name,
    error_type,
    COUNT(*) as error_count,
    GROUP_CONCAT(DISTINCT entity_id) as affected_entities
FROM system_errors 
WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
  AND (entity_id LIKE '%176657%' OR error_message LIKE '%loanBook%')
GROUP BY DATE(created_at), service_name, error_type
ORDER BY error_date DESC, error_count DESC;