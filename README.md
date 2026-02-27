# Credit Mate Allocation System - February 2026 Error Fix

This system addresses the critical allocation errors reported in February 2026, specifically:
- SMFG Sub_Lender Personal Loan applications not visible in Credit Mate platform
- "Loan Book Id is required" allocation failures
- Campaign ID 77748 stuck in 'initiated' status
- LMS-CM platform synchronization issues

## Problem Summary

Based on the email chain from February 10, 2026, the following critical issues were identified:

1. **SMFG Visibility Issue**: SME lender application IDs for personal loan products (SMFG Sub_Lender) are visible in LMS platform but not appearing on CM platform
2. **Missing Loan Book IDs**: Allocations failing with "Loan Book Id is required" error
3. **Stuck Campaign**: Campaign ID 77748 stuck in 'initiated' status
4. **Data Sync**: Applications confirmed in RCM delinquency dump but not processed

## Solution Architecture

### Core Components

1. **Data Models** (`models.py`): Comprehensive data models for applications, loan books, and campaigns
2. **LMS Integration** (`lms_integration.py`): Service to fetch applications from LMS platform
3. **Credit Mate Integration** (`credit_mate_integration.py`): Service to manage CM platform and loan books
4. **Sync Service** (`sync_service.py`): Orchestrates synchronization between platforms
5. **Allocation Service** (`allocation_service.py`): Handles allocation processing with validation
6. **Monitoring** (`monitoring.py`): Comprehensive monitoring and diagnostics
7. **FastAPI Application** (`main.py`): REST API with endpoints for all operations

### Key Features

- **Automatic Loan Book Assignment**: Prevents "Loan Book Id is required" errors
- **SMFG Application Sync**: Ensures SMFG Sub_Lender applications are visible in CM
- **Campaign Status Recovery**: Fixes stuck campaigns automatically
- **Comprehensive Validation**: Pre-allocation validation prevents failures
- **Real-time Monitoring**: Health checks and performance monitoring
- **Error Recovery**: Automatic retry mechanisms for failed operations

## Installation & Setup

### Prerequisites

- Python 3.8+
- PostgreSQL database
- Redis (for background tasks)

### Installation

1. Install dependencies:
```bash
pip install -r requirements.txt
```

2. Set environment variables:
```bash
export DATABASE_URL="postgresql://user:password@localhost:5432/credit_mate_allocation"
export LMS_BASE_URL="https://lms-api.paytm.com/api/v1"
export LMS_API_KEY="your_lms_api_key"
export CM_BASE_URL="https://cm-api.paytm.com/api/v1"
export CM_API_KEY="your_cm_api_key"
```

3. Initialize database:
```bash
python database.py
```

4. Start the application:
```bash
python main.py
```

The API will be available at `http://localhost:8000`

## Quick Fix Guide

### Immediate Resolution of February Issues

**Option 1: One-Click Fix**
```bash
curl -X POST http://localhost:8000/fix-february-allocation-errors
```

**Option 2: Step-by-step Fix**

1. **Fix SMFG Visibility Issue**:
```bash
curl -X POST http://localhost:8000/sync-smfg-applications
```

2. **Fix Campaign 77748**:
```bash
curl -X POST http://localhost:8000/campaigns/77748/fix-stuck-status
```

3. **Validate Loan Books**:
```bash
curl -X POST http://localhost:8000/validate-loan-books
```

## API Endpoints

### Main Operations

| Endpoint | Method | Description |
|----------|---------|-------------|
| `/fix-february-allocation-errors` | POST | Main fix for all February issues |
| `/sync-smfg-applications` | POST | Sync SMFG applications to CM |
| `/campaigns/{id}/fix-stuck-status` | POST | Fix stuck campaign status |
| `/allocate` | POST | Process allocations with validation |

### Monitoring

| Endpoint | Method | Description |
|----------|---------|-------------|
| `/health` | GET | System health check |
| `/sync-status` | GET | Current sync status |
| `/applications/{id}/visibility` | GET | Check application visibility |

### Campaign Management

| Endpoint | Method | Description |
|----------|---------|-------------|
| `/campaigns/{id}` | GET | Get campaign details |
| `/campaigns/{id}/status` | PUT | Update campaign status |
| `/allocate/{campaign_id}/retry-failed` | POST | Retry failed allocations |

## Usage Examples

### Fix SMFG Application Visibility

```python
import requests

# Sync SMFG applications from LMS to CM
response = requests.post("http://localhost:8000/sync-smfg-applications")
result = response.json()

print(f"Synced {result['results']['synced_to_cm']} applications")
print(f"Failed: {result['results']['failed_sync']}")
```

### Process Allocation with Validation

```python
import requests

allocation_data = {
    "application_ids": ["SMFG_PL_20260210_001", "SMFG_PL_20260210_002"],
    "campaign_id": "77748",
    "force_allocation": False
}

response = requests.post(
    "http://localhost:8000/allocate", 
    json=allocation_data
)
result = response.json()

print(f"Allocated: {len(result['allocated_applications'])}")
print(f"Failed: {len(result['failed_applications'])}")
```

### Check System Health

```python
import requests

response = requests.get("http://localhost:8000/health")
health = response.json()

print(f"Overall status: {health['status']}")
print(f"LMS: {health['services']['lms']}")
print(f"Credit Mate: {health['services']['credit_mate']}")
```

## Monitoring & Diagnostics

### System Health Monitoring

The system provides comprehensive monitoring:

```python
from monitoring import MonitoringService

monitor = MonitoringService()

# Check system health
health = monitor.check_system_health()

# Diagnose February issues
diagnosis = monitor.diagnose_february_issues()

# Generate full report
report = monitor.generate_system_report()
```

### Key Metrics Monitored

- **Application Sync Status**: LMS vs CM visibility
- **Loan Book Coverage**: Applications with/without loan books
- **Campaign Health**: Stuck campaigns detection
- **Allocation Success Rate**: Success/failure ratios
- **System Performance**: Response times and errors

## Troubleshooting

### Common Issues

**1. "Loan Book Id is required" Error**
- **Cause**: Application not assigned to any loan book
- **Fix**: Run `/validate-loan-books` or `/applications/{id}/assign-loan-book`

**2. SMFG Applications Not Visible in CM**
- **Cause**: Sync issue between LMS and CM platforms
- **Fix**: Run `/sync-smfg-applications`

**3. Campaign Stuck in 'Initiated' Status**
- **Cause**: Campaign processing interruption
- **Fix**: Use `/campaigns/{id}/fix-stuck-status`

**4. Allocation Failures**
- **Cause**: Missing validation or sync issues
- **Fix**: Use `/allocate/{campaign_id}/retry-failed` after fixing underlying issues

### Diagnostic Commands

```bash
# Check overall system status
curl http://localhost:8000/sync-status

# Check specific application visibility
curl http://localhost:8000/applications/SMFG_PL_20260210_001/visibility

# Get campaign details
curl http://localhost:8000/campaigns/77748

# Check delinquency dump data
curl http://localhost:8000/delinquency-dump/2026-02
```

## Development

### Running Tests

```bash
# Test LMS integration
python lms_integration.py

# Test CM integration
python credit_mate_integration.py

# Test sync service
python sync_service.py

# Test allocation service
python allocation_service.py

# Test monitoring
python monitoring.py
```

### Database Schema

The system uses the following main tables:
- `loan_applications`: Application records with sync status
- `loan_books`: Loan book definitions and assignments
- `allocation_campaigns`: Campaign tracking and status
- `sync_logs`: Operation logging for troubleshooting

## Production Considerations

### Security
- Use proper API authentication for LMS and CM integrations
- Secure database connections with SSL
- Implement rate limiting for API endpoints

### Performance
- Database indexing on application_id and loan_book_id
- Connection pooling for database and external APIs
- Background task processing for large sync operations

### Monitoring
- Set up alerts for sync failures and stuck campaigns
- Monitor API response times and error rates
- Regular health checks and automated recovery

## Support

For issues related to the February 2026 allocation errors:

1. Check system status: `GET /sync-status`
2. Run diagnostics: `GET /health`
3. Review logs in `sync_logs` table
4. Use monitoring tools in `monitoring.py`

### Emergency Recovery

If critical issues persist:

```bash
# Full system recovery
curl -X POST http://localhost:8000/fix-february-allocation-errors

# Monitor progress
curl http://localhost:8000/sync-status
```

## Architecture Decisions

### Why This Approach

1. **Separation of Concerns**: Each service handles specific integration
2. **Fault Tolerance**: Comprehensive validation prevents cascade failures
3. **Observability**: Detailed logging and monitoring for troubleshooting
4. **Scalability**: Background processing and database optimization
5. **Recovery**: Automatic retry and manual recovery options

### Trade-offs

- **Complexity**: More components but better maintainability
- **Performance**: More validation but fewer failures
- **Storage**: More logging but better troubleshooting

This solution directly addresses all issues identified in the February 2026 email chain and provides a robust foundation for preventing similar issues in the future.