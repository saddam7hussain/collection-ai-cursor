# Microservices Architecture - Credit Mate Platform

## Overview
This document maps out the microservices architecture based on the services involved in the loanBookId `1766575` investigation.

## Core Services

### 1. Campaign Management Services
#### cm-campaign-manager
- **Purpose**: Core campaign management and orchestration
- **Likely Functions**: 
  - Campaign creation and lifecycle management
  - Rule engine for campaign eligibility
  - Campaign status tracking
  - Integration with loan book services

#### cm-campaign-notification-forward-flow
- **Purpose**: Forward notification processing for campaigns
- **Likely Functions**:
  - Process outbound campaign notifications
  - Handle notification routing
  - Queue management for forward notifications

#### cm-campaign-notification-backward-flow  
- **Purpose**: Backward notification processing for campaigns
- **Likely Functions**:
  - Process response/callback notifications
  - Handle notification acknowledgments
  - Feedback loop processing

### 2. Loan Book Services
#### cm-loanbook-service
- **Purpose**: Core loan book management
- **Likely Functions**:
  - Loan book creation and maintenance
  - Loan book ID generation and validation
  - Loan book status tracking
  - Business rule validation for loan books

### 3. Delivery Services
#### cm-delivery-service-creator
- **Purpose**: Creates delivery instances/jobs
- **Likely Functions**:
  - Generate delivery tasks
  - Configure delivery parameters
  - Initiate delivery workflows

#### cm-delivery-service-vendor-forward-flow
- **Purpose**: Forward flow to vendor systems
- **Likely Functions**:
  - Send requests to external vendor APIs
  - Handle vendor communication protocols
  - Forward flow error handling

#### cm-delivery-service-vendor-backward-flow
- **Purpose**: Backward flow from vendor systems  
- **Likely Functions**:
  - Process vendor responses
  - Handle callbacks from vendors
  - Response validation and processing

### 4. Collection Services
#### cm-collect-api-app
- **Purpose**: Collection API and operations
- **Likely Functions**:
  - Debt collection workflows
  - Payment processing
  - Collection status management

### 5. Logging and Monitoring
#### cm-prod-emr-logs
- **Purpose**: Production EMR (Elastic MapReduce) logs
- **Likely Functions**:
  - Log aggregation and processing
  - Analytics on operational data
  - Production monitoring

## Data Flow Analysis

### Typical LoanBook Processing Flow
```
1. cm-campaign-manager → Creates campaign with loanBookId
2. cm-loanbook-service → Validates and manages loan book
3. cm-delivery-service-creator → Creates delivery tasks
4. cm-delivery-service-vendor-*-flow → Handles vendor interactions  
5. cm-campaign-notification-*-flow → Manages notifications
6. cm-collect-api-app → Handles collection processes
```

## Error Investigation Strategy

### Service Dependencies
- **Primary**: cm-loanbook-service (core loan book operations)
- **Secondary**: cm-campaign-manager (campaign orchestration)  
- **Tertiary**: Delivery and notification services
- **Support**: Logging and collection services

### Investigation Priority Order
1. **cm-collect-api-app** - Reported error source for loanBookId 1766575
2. **cm-loanbook-service** - Validate loan book read/write state and transitions
3. **cm-campaign-manager** - Verify campaign setup and eligibility rules
4. **cm-delivery-service-creator** - Check delivery task creation dependencies
5. **Notification services** - Check communication flow side effects
6. **Vendor flow services** - Check external integration errors and retries

## Common Error Patterns

### LoanBook ID Related Issues
- **Invalid Format**: ID doesn't match expected pattern
- **Not Found**: ID doesn't exist in database
- **Permission Issues**: Service lacks access to loan book data
- **State Mismatch**: Loan book in incorrect state for operation
- **Race Conditions**: Concurrent access to same loan book
- **Configuration Issues**: Missing or incorrect service configuration

### Inter-Service Communication Issues
- **Timeout**: Service calls timing out
- **Authentication**: Service-to-service auth failures  
- **Data Serialization**: JSON/message format issues
- **Queue Issues**: Message queue problems
- **Load Balancing**: Uneven service distribution

## Monitoring Recommendations

### Key Metrics to Monitor
- LoanBook ID validation rates
- Service-to-service call success rates
- Average response times per service
- Error rates by service and error type
- Queue depths and processing times

### Alerting Thresholds
- Error rate > 1% for core services
- Response time > 5s for critical paths
- Queue depth > 1000 messages
- Failed loanBook validations > 10/minute

## Investigation Tools

### Log Analysis Commands
```bash
# Check critical services for specific loanBookId
for service in cm-collect-api-app cm-loanbook-service cm-campaign-manager; do
  echo "=== Checking $service ==="
  rg -n "1766575|loanBookId|loan_book_id|error|exception|failed" "/var/log/$service"
done

# Check for inter-service communication errors
rg -n "loanBookId.*1766575|1766575.*loanBookId" /var/log/cm-* | rg -i "timeout|failed|error|exception"
```

### Database Queries
```sql
-- Check loan book existence and status
SELECT lb.*, c.status as campaign_status 
FROM loan_books lb 
LEFT JOIN campaigns c ON lb.campaign_id = c.id 
WHERE lb.id = 1766575;

-- Check audit trail
SELECT * FROM audit_logs 
WHERE entity_type = 'loan_book' AND entity_id = '1766575'
ORDER BY created_at DESC;
```

---
*Document updated: 2026-03-02*  
*Related Issue: cm-collect-api-app loanBookId 1766575 error investigation*