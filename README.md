# Credit Mate Allocation System

A comprehensive solution to fix February allocation errors between LMS (Loan Management System) and Credit Mate platforms, specifically addressing SMFG Sub_Lender product allocation issues.

## Problem Statement

This system addresses critical issues identified in February 2026 allocations:

1. **Missing Loan Book IDs**: SME lender application IDs for personal loan products (SMFG Sub_Lender) are visible in LMS but not appearing on the CM platform
2. **Allocation Failures**: Related allocations failing with "Loan Book Id is required" error
3. **Stuck Campaigns**: Campaign IDs getting stuck in 'initiated' status (e.g., campaign 77748)
4. **Data Synchronization**: Poor integration between LMS and CM platforms

## Features

- **Automated LMS-CM Synchronization**: Continuous sync of loan applications between platforms
- **Loan Book ID Management**: Automatic generation and validation of loan book IDs
- **SMFG Sub_Lender Support**: Specialized handling for SMFG personal loan products
- **Stuck Allocation Recovery**: Automatic detection and retry of stuck allocations
- **Comprehensive Monitoring**: Real-time health monitoring with Prometheus metrics
- **Manual Fix Tools**: Scripts for manual intervention and troubleshooting
- **REST API**: Full API for managing applications and allocations

## Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   LMS Platform  │    │  Credit Mate    │    │   Allocation    │
│                 │    │   Allocation    │    │    System       │
│   Application   │◄──►│     System      │◄──►│                 │
│   Management    │    │                 │    │   - Sync Svc    │
│                 │    │                 │    │   - Monitor Svc  │
└─────────────────┘    └─────────────────┘    │   - API Layer    │
                                              │   - Background   │
                                              │     Tasks        │
                                              └─────────────────┘
                                                        ▲
                                                        │
                                              ┌─────────────────┐
                                              │   Database      │
                                              │   + Redis       │
                                              └─────────────────┘
```

## Installation & Setup

### Prerequisites

- Python 3.8+
- PostgreSQL 12+
- Redis 6+
- Git

### Installation Steps

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd credit-mate-allocation-system
   ```

2. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

3. **Configure environment**:
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

4. **Initialize database**:
   ```bash
   # Create PostgreSQL database
   createdb creditmate_allocation
   
   # Initialize tables
   python -c "from src.core.database import init_db; init_db()"
   ```

5. **Start services**:
   ```bash
   # Start the API server
   python main.py
   
   # Start Celery worker (in another terminal)
   celery -A src.core.tasks worker --loglevel=info
   
   # Start Celery beat scheduler (in another terminal)
   celery -A src.core.tasks beat --loglevel=info
   ```

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:password@localhost/creditmate` |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379/0` |
| `LMS_API_URL` | LMS API base URL | `https://lms.paytm.com/api/v1` |
| `CM_API_URL` | Credit Mate API base URL | `https://creditmate.paytm.com/api/v1` |
| `LMS_API_KEY` | LMS API authentication key | - |
| `CM_API_KEY` | Credit Mate API authentication key | - |
| `SYNC_BATCH_SIZE` | Number of records to process per batch | `100` |
| `SYNC_INTERVAL_SECONDS` | Sync frequency in seconds | `300` |

### API Keys Setup

1. Obtain API keys from LMS and CM platforms
2. Add them to your `.env` file or environment variables
3. Ensure keys have appropriate permissions for:
   - Reading application data from LMS
   - Creating/updating records in CM
   - Managing allocations

## Usage

### API Endpoints

#### Health Check
```bash
GET /health
```

#### Synchronization
```bash
# Trigger LMS to CM sync
POST /api/v1/sync/lms-to-cm?batch_size=50

# Process stuck allocations
POST /api/v1/sync/process-stuck-allocations
```

#### Applications Management
```bash
# Get applications
GET /api/v1/applications?lender_type=SMFG_SUB_LENDER&sync_status=failed

# Get specific application
GET /api/v1/applications/{application_id}

# Generate loan book ID
POST /api/v1/applications/{application_id}/generate-loan-book-id
```

#### Allocations Management
```bash
# Get allocations
GET /api/v1/allocations?status=initiated&campaign_id=77748

# Create allocation
POST /api/v1/allocations
{
    "campaign_id": "77748",
    "application_id": "APP123456",
    "allocation_amount": 50000.00
}

# Update allocation
PATCH /api/v1/allocations/{allocation_id}
{
    "status": "completed",
    "allocated_at": "2026-02-27T10:30:00Z"
}
```

#### Reports & Monitoring
```bash
# Sync status report
GET /api/v1/reports/sync-status

# Stuck campaigns report
GET /api/v1/reports/stuck-campaigns

# Sync logs
GET /api/v1/logs/sync?sync_type=LMS_TO_CM&limit=100

# Prometheus metrics
GET /metrics
```

### Manual Fix Scripts

#### SMFG Allocation Fixer
```bash
# Comprehensive fix for all SMFG issues
python scripts/fix_smfg_allocations.py comprehensive

# Diagnose issues only
python scripts/fix_smfg_allocations.py diagnose

# Fix missing loan book IDs
python scripts/fix_smfg_allocations.py fix-loan-book-ids

# Force sync to CM
python scripts/fix_smfg_allocations.py sync-to-cm

# Fix specific campaign
python scripts/fix_smfg_allocations.py fix-campaign 77748
```

## Troubleshooting

### Common Issues

#### 1. "Loan Book Id is required" Error

**Cause**: Application exists in LMS but not properly synced to CM with loan book ID.

**Solution**:
```bash
# Generate missing loan book IDs
python scripts/fix_smfg_allocations.py fix-loan-book-ids

# Force sync to CM
python scripts/fix_smfg_allocations.py sync-to-cm
```

#### 2. Campaigns Stuck in 'Initiated' Status

**Cause**: Allocation process failed or timed out.

**Solution**:
```bash
# Process all stuck allocations
curl -X POST http://localhost:8000/api/v1/sync/process-stuck-allocations

# Or fix specific campaign
python scripts/fix_smfg_allocations.py fix-campaign 77748
```

#### 3. SMFG Applications Not Visible in CM

**Cause**: Synchronization failure between LMS and CM.

**Solution**:
```bash
# Run comprehensive SMFG fix
python scripts/fix_smfg_allocations.py comprehensive

# Check sync logs
curl http://localhost:8000/api/v1/logs/sync?sync_type=LMS_TO_CM
```

### Monitoring & Alerts

#### Health Check
```bash
curl http://localhost:8000/health
```

#### Key Metrics to Monitor
- Application sync rate (should be >95%)
- SMFG sync rate (should be >98%)
- Stuck campaign count (should be <5)
- Recent sync success rate (should be >90%)

#### Log Analysis
```bash
# View recent sync operations
curl http://localhost:8000/api/v1/logs/sync | jq '.[] | select(.status == "FAILED")'

# Check stuck campaigns
curl http://localhost:8000/api/v1/reports/stuck-campaigns
```

## Data Flow

### 1. LMS to CM Synchronization
1. Fetch applications from LMS API
2. Check if application exists in local database
3. Generate loan book ID if missing
4. Register application in CM platform
5. Update local status

### 2. Allocation Processing
1. Receive allocation request
2. Validate loan book ID exists
3. Create allocation record
4. Submit to CM platform
5. Monitor and retry if needed

### 3. Stuck Allocation Recovery
1. Identify allocations stuck >1 hour
2. Retry allocation with fresh loan book ID
3. Update status based on result
4. Alert if retry fails 3+ times

## Database Schema

### Key Tables

#### `loan_applications`
- `application_id`: Unique identifier from LMS
- `loan_book_id`: Generated or received loan book ID
- `lender_type`: Type of lender (e.g., SMFG_SUB_LENDER)
- `product_type`: Product type (e.g., PERSONAL_LOAN)
- `lms_visible`: Whether visible in LMS
- `cm_visible`: Whether synced to CM
- `sync_status`: Current sync status

#### `allocation_records`
- `campaign_id`: Campaign identifier
- `application_id`: Link to loan application
- `status`: Allocation status (initiated, completed, failed)
- `retry_count`: Number of retry attempts

#### `sync_logs`
- `sync_type`: Type of sync operation
- `status`: Operation result
- `processing_time_ms`: Performance metric

## Production Deployment

### Docker Deployment
```bash
# Build image
docker build -t creditmate-allocation .

# Run with docker-compose
docker-compose up -d
```

### Kubernetes Deployment
```yaml
# Deploy to K8s cluster
kubectl apply -f k8s/
```

### Environment Setup
1. **Database**: Use managed PostgreSQL (RDS, Cloud SQL)
2. **Cache**: Use managed Redis (ElastiCache, Cloud Memorystore)
3. **Monitoring**: Integrate with Prometheus/Grafana
4. **Logging**: Use structured logging with ELK stack
5. **Secrets**: Store API keys in secure secret management

### Performance Tuning
- **Batch Size**: Adjust `SYNC_BATCH_SIZE` based on API limits
- **Concurrency**: Scale Celery workers based on load
- **Database**: Add indexes for frequently queried fields
- **Caching**: Cache frequently accessed data in Redis

## Contributing

### Development Setup
```bash
# Install dev dependencies
pip install -r requirements-dev.txt

# Run tests
pytest

# Code formatting
black src/
isort src/

# Type checking
mypy src/
```

### Code Standards
- Use type hints for all functions
- Follow PEP 8 style guidelines
- Write comprehensive tests
- Document all public functions
- Use structured logging

## Security Considerations

1. **API Keys**: Store securely, rotate regularly
2. **Database**: Use connection pooling, encrypted connections
3. **Network**: Restrict access to internal networks
4. **Monitoring**: Log all access attempts
5. **Data**: Encrypt sensitive data at rest

## Support & Maintenance

### Regular Tasks
- Monitor sync success rates daily
- Review error logs weekly
- Update API keys quarterly
- Performance review monthly

### Contact Information
- **Development Team**: [team-email]
- **Operations**: [ops-email]
- **Emergency**: [emergency-contact]

## License

[Add your license information here]

---

**Version**: 1.0.0  
**Last Updated**: February 27, 2026  
**Status**: Production Ready