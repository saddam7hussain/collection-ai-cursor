# Credit Mate Allocation Service

## Overview

This service addresses the **Feb 2026 Allocation - Credit Mate Errors** issue by providing comprehensive solutions for:

1. **SME Lender Application ID Sync**: Fixes applications visible in LMS but not in CM platform
2. **Loan Book ID Validation**: Resolves "Loan Book Id is required" allocation failures  
3. **Campaign Status Management**: Fixes stuck campaigns like campaign ID 77748
4. **Data Synchronization**: Ensures consistency between LMS and Credit Mate platforms

## Issue Context

### Original Problem
- SME lender application IDs for personal loan products (SMFG Sub_Lender) not reflecting on CM platform
- Applications visible in LMS platform but missing from CM platform
- Allocation failures with error: "Loan Book Id is required"
- Campaign ID 77748 stuck in 'initiated' status

### Root Cause Analysis
- Inconsistent data synchronization between LMS and CM platforms
- Missing loan book ID validation before allocation processing
- Insufficient campaign timeout and error handling

## Quick Start

### Installation

```bash
# Install dependencies
npm install

# Copy environment configuration
cp .env.example .env

# Build the application
npm run build

# Start the service
npm start
```

### Development

```bash
# Start in development mode with hot reload
npm run dev

# Run tests
npm test

# Run linting
npm run lint
```

## API Endpoints

### Core Issue Fixes

#### 1. Fix All Feb 2026 Issues (One-Click Solution)
```bash
POST /api/v1/issue-fixes/feb-2026-allocation-errors
```
This endpoint addresses all the issues mentioned in the GitHub issue in one request.

#### 2. Sync SMFG Personal Loans
```bash
POST /api/v1/sync/smfg-personal-loans
```
Specifically fixes the main issue: SME lender application IDs not reflecting on CM platform.

#### 3. Fix Campaign 77748
```bash
POST /api/v1/campaigns/77748/fix
```
Fixes the specific campaign mentioned as stuck in 'initiated' status.

### Allocation Management

```bash
# Process allocation with proper loan book ID validation
POST /api/v1/allocations/process
{
  "applicationIds": ["APP001", "APP002"],
  "campaignId": "CAMP001",
  "requestedBy": "user@paytm.com"
}

# Pre-validate applications before allocation
POST /api/v1/allocations/validate
{
  "applicationIds": ["APP001", "APP002"]
}

# Fix application issues (mainly loan book ID problems)
POST /api/v1/allocations/fix-issues
{
  "applicationIds": ["APP001", "APP002"]
}

# Validate specific loan book ID
GET /api/v1/allocations/loan-book-id/{applicationId}/validate

# Ensure loan book ID is ready for allocation
GET /api/v1/allocations/loan-book-id/{applicationId}/ensure
```

### Campaign Management

```bash
# Monitor and fix all stuck campaigns
POST /api/v1/campaigns/monitor-stuck

# Fix specific campaign
POST /api/v1/campaigns/{campaignId}/fix

# Get campaign health status
GET /api/v1/campaigns/{campaignId}/health

# Get all problematic campaigns
GET /api/v1/campaigns/problematic
```

### Data Synchronization

```bash
# Comprehensive LMS to CM sync
POST /api/v1/sync/lms-to-cm
{
  "productType": "PERSONAL_LOAN",
  "subLender": "SMFG",
  "forceSync": true
}

# Sync delinquency applications
POST /api/v1/sync/delinquency
{
  "year": 2026,
  "month": 2
}

# Sync current month's delinquency
POST /api/v1/sync/delinquency/current-month

# Validate data consistency
POST /api/v1/sync/validate-consistency
{
  "applicationIds": ["APP001", "APP002"]
}

# Auto-heal data inconsistencies
POST /api/v1/sync/auto-heal
{
  "applicationIds": ["APP001", "APP002"]
}
```

## Configuration

### Environment Variables

Create a `.env` file based on `.env.example`:

```bash
# Server Configuration
NODE_ENV=production
PORT=3000

# Database Configuration
MONGODB_URI=mongodb://localhost:27017/credit_mate_allocation
REDIS_URL=redis://localhost:6379

# Credit Mate API Configuration
CM_API_BASE_URL=https://creditmate.paytm.com/api/v1
CM_API_KEY=your_credit_mate_api_key
CM_API_SECRET=your_credit_mate_api_secret

# LMS API Configuration
LMS_API_BASE_URL=https://lms.paytm.com/api/v1
LMS_API_KEY=your_lms_api_key
LMS_API_SECRET=your_lms_api_secret

# Processing Configuration
MAX_RETRY_ATTEMPTS=3
RETRY_DELAY_MS=5000
BATCH_PROCESSING_SIZE=100
CAMPAIGN_TIMEOUT_MINUTES=30
```

## Architecture

### Service Components

1. **LoanBookService**: Validates and manages loan book IDs
2. **AllocationProcessor**: Handles allocation requests with comprehensive error handling
3. **CampaignStatusManager**: Monitors and fixes stuck campaigns
4. **DataSyncService**: Synchronizes data between LMS and CM platforms
5. **LMSApiClient**: Interface for LMS platform API
6. **CMApiClient**: Interface for Credit Mate platform API

### Key Features

- **Automatic Retry Logic**: Failed allocations are retried with exponential backoff
- **Batch Processing**: Large datasets are processed in configurable batches
- **Real-time Monitoring**: Background services monitor campaign health
- **Data Validation**: Comprehensive validation before allocation processing
- **Error Recovery**: Automatic fixing of common data inconsistencies

## Monitoring and Logging

### Health Check
```bash
GET /api/v1/health
```

### Service Status
```bash
GET /api/v1/sync/status
```

### Logs
- Application logs: `logs/application.log`
- Error logs: `logs/error.log`
- Console output in development mode

## Troubleshooting

### Common Issues

#### 1. "Loan Book Id is required" Error
**Solution**: Use the loan book ID validation and sync endpoints:
```bash
# Check if loan book ID is valid
GET /api/v1/allocations/loan-book-id/{applicationId}/validate

# Fix missing loan book IDs for SMFG
POST /api/v1/allocations/fix-smfg-personal-loans
```

#### 2. Campaigns Stuck in 'INITIATED' Status
**Solution**: Use campaign monitoring and fix endpoints:
```bash
# Monitor all stuck campaigns
POST /api/v1/campaigns/monitor-stuck

# Fix specific campaign (e.g., 77748)
POST /api/v1/campaigns/77748/fix
```

#### 3. Applications Missing from CM but Present in LMS
**Solution**: Use data synchronization endpoints:
```bash
# Sync SMFG personal loans
POST /api/v1/sync/smfg-personal-loans

# Full LMS to CM sync
POST /api/v1/sync/lms-to-cm
```

### Background Services

The service automatically runs:
- **Campaign Monitoring**: Checks for stuck campaigns every minute
- **Data Synchronization**: Daily sync between LMS and CM platforms
- **Health Monitoring**: Continuous service health checks

## Testing

### Running Tests
```bash
# Run all tests
npm test

# Run tests with coverage
npm run test:coverage

# Run tests in watch mode
npm run test:watch
```

### Manual Testing

1. **Test Loan Book ID Validation**:
   ```bash
   curl -X GET http://localhost:3000/api/v1/allocations/loan-book-id/APP001/validate
   ```

2. **Test SMFG Personal Loans Fix**:
   ```bash
   curl -X POST http://localhost:3000/api/v1/sync/smfg-personal-loans
   ```

3. **Test Campaign 77748 Fix**:
   ```bash
   curl -X POST http://localhost:3000/api/v1/campaigns/77748/fix
   ```

## Development

### Adding New Features

1. **Create Service**: Add new service in `src/services/`
2. **Create Controller**: Add controller in `src/controllers/`
3. **Add Routes**: Update `src/routes/index.ts`
4. **Add Tests**: Create tests in `__tests__/`
5. **Update Documentation**: Update this README

### Code Structure

```
src/
├── config/         # Configuration management
├── controllers/    # HTTP request handlers
├── services/       # Business logic services
├── models/         # Data models (if using database)
├── types/          # TypeScript type definitions
├── utils/          # Utility functions
├── middleware/     # Express middleware
├── routes/         # API route definitions
└── jobs/           # Background jobs
```

## Deployment

### Production Deployment

1. **Build the application**:
   ```bash
   npm run build
   ```

2. **Set environment variables**:
   ```bash
   export NODE_ENV=production
   export CM_API_KEY=your_production_key
   # ... other variables
   ```

3. **Start the service**:
   ```bash
   npm start
   ```

### Docker Deployment

```dockerfile
# Dockerfile example
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY dist ./dist
EXPOSE 3000
CMD ["npm", "start"]
```

## Support

For issues related to the Feb 2026 Allocation - Credit Mate Errors:

1. Check the logs in `logs/` directory
2. Use the health check endpoint: `GET /api/v1/health`
3. Run the comprehensive fix: `POST /api/v1/issue-fixes/feb-2026-allocation-errors`
4. Contact the development team with specific error messages

## Contributing

1. Create feature branch from `main`
2. Implement changes with tests
3. Run linting and tests: `npm run lint && npm test`
4. Submit pull request with detailed description
5. Ensure all CI checks pass

---

*This service specifically addresses the Credit Mate allocation errors reported in Feb 2026, providing both immediate fixes and long-term monitoring solutions.*