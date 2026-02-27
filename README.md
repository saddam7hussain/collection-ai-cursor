# Campaign Engine V2

Enhanced campaign management system with robust error handling, parameter validation, and comprehensive monitoring capabilities.

## 🚀 Features

- **Campaign Lifecycle Management**: Complete CRUD operations for campaigns
- **Real-time Execution Monitoring**: Track campaign progress in real-time
- **Automatic Error Detection**: Detect and fix stuck campaigns automatically
- **Robust Parameter Validation**: Flexible parameter extraction with multiple naming conventions
- **Comprehensive Error Handling**: Structured error responses with detailed logging
- **Rate Limiting & Security**: Built-in rate limiting and security features
- **Health Monitoring**: Detailed system health checks and metrics
- **Batch Processing**: Efficient batch processing with retry logic
- **Legacy API Support**: Backward compatibility with existing systems

## 🛠️ Installation

### Prerequisites

- Node.js >= 18.0.0
- npm or yarn
- TypeScript knowledge

### Setup

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd campaign-engine-v2
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Environment Configuration**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

4. **Build the application**
   ```bash
   npm run build
   ```

5. **Run the application**
   ```bash
   # Development mode
   npm run dev
   
   # Production mode
   npm start
   ```

## 📋 Environment Variables

### Required Variables

```bash
# External API Configuration
CM_API_BASE_URL=https://api.creditmate.paytm.com
CM_API_KEY=your_cm_api_key_here
CM_API_SECRET=your_cm_api_secret_here
LMS_API_BASE_URL=https://api.lms.paytm.com
LMS_API_KEY=your_lms_api_key_here
LMS_API_SECRET=your_lms_api_secret_here
```

### Optional Variables

```bash
# Server Configuration
PORT=3000
NODE_ENV=development

# Campaign Configuration
CAMPAIGN_TIMEOUT_MINUTES=30
CAMPAIGN_STATUS_CHECK_INTERVAL_MS=60000
CAMPAIGN_MAX_RETRY_ATTEMPTS=3
CAMPAIGN_BATCH_SIZE=100

# Logging
LOG_LEVEL=info
LOG_FILE_PATH=./logs/campaign-engine-v2.log
```

## 🔗 API Endpoints

### Campaign Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v2/campaigns` | Search and list campaigns |
| `POST` | `/api/v2/campaigns` | Create a new campaign |
| `GET` | `/api/v2/campaigns/:id` | Get campaign by ID |
| `PUT` | `/api/v2/campaigns/:id` | Update campaign |
| `DELETE` | `/api/v2/campaigns/:id` | Delete/cancel campaign |
| `GET` | `/api/v2/campaigns/:id/stats` | Get campaign statistics |
| `POST` | `/api/v2/campaigns/:id/execute` | Start campaign execution |
| `POST` | `/api/v2/campaigns/:id/pause` | Pause campaign execution |
| `POST` | `/api/v2/campaigns/:id/resume` | Resume campaign execution |
| `POST` | `/api/v2/campaigns/:id/stop` | Stop campaign execution |

### Execution Monitoring

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v2/executions` | Get all executions |
| `GET` | `/api/v2/executions/active` | Get active executions |
| `GET` | `/api/v2/executions/stats` | Get execution statistics |
| `GET` | `/api/v2/executions/:id` | Get execution details |
| `GET` | `/api/v2/executions/:id/progress` | Get execution progress |
| `POST` | `/api/v2/executions/:id/pause` | Pause execution |
| `POST` | `/api/v2/executions/:id/cancel` | Cancel execution |

### System Monitoring

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v2/health` | System health check |
| `GET` | `/api/v2/monitoring/metrics` | System metrics |
| `GET` | `/api/v2/monitoring/stuck-campaigns` | Detect stuck campaigns |
| `POST` | `/api/v2/monitoring/stuck-campaigns/:id/fix` | Fix stuck campaign |
| `POST` | `/api/v2/monitoring/stuck-campaigns/fix-all` | Fix all stuck campaigns |
| `GET` | `/api/v2/monitoring/problematic-campaigns` | Get problematic campaigns |

## 📖 Usage Examples

### Creating a Campaign

```bash
curl -X POST http://localhost:3000/api/v2/campaigns \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Summer Sale 2026",
    "description": "Promotional campaign for summer sale",
    "campaign_type": "ACQUISITION",
    "service": "EMAIL",
    "priority": "HIGH",
    "target_audience": {
      "total_count": 10000,
      "filters": [
        {
          "field": "user_segment",
          "operator": "EQUALS",
          "value": "premium"
        }
      ],
      "segments": ["premium_users"]
    },
    "configuration": {
      "max_send_count": 10000,
      "delivery_settings": {
        "batch_size": 100,
        "delay_between_batches_ms": 1000,
        "max_concurrent_batches": 3
      },
      "retry_config": {
        "max_attempts": 3,
        "delay_ms": 5000,
        "backoff_multiplier": 2
      }
    },
    "scheduled_at": "2026-07-01T10:00:00Z",
    "expires_at": "2026-07-31T23:59:59Z"
  }'
```

### Searching Campaigns

The system supports flexible parameter naming for backward compatibility:

```bash
# Standard parameter names
curl "http://localhost:3000/api/v2/campaigns?campaign_status=ACTIVE&service=EMAIL&limit=10"

# Alternative parameter names (legacy support)
curl "http://localhost:3000/api/v2/campaigns?status=ACTIVE&serviceType=EMAIL&pageSize=10"

# Mixed parameter names
curl "http://localhost:3000/api/v2/campaigns?campaignId=123&campaign_type=ACQUISITION"
```

### Health Check

```bash
curl http://localhost:3000/api/v2/health
```

### Monitoring Stuck Campaigns

```bash
# Detect stuck campaigns
curl http://localhost:3000/api/v2/monitoring/stuck-campaigns

# Fix all stuck campaigns automatically
curl -X POST http://localhost:3000/api/v2/monitoring/stuck-campaigns/fix-all
```

## 🔧 Parameter Validation & Error Handling

### Flexible Parameter Names

The system automatically handles various parameter naming conventions:

- `campaign_id` / `campaignId` / `id`
- `campaign_status` / `campaignStatus` / `status`
- `campaign_type` / `campaignType` / `type`
- `service` / `serviceType`
- `created_by` / `createdBy` / `user_id` / `userId`

### Error Response Format

All errors follow a consistent format:

```json
{
  "success": false,
  "error": {
    "code": "INVALID_REQUEST",
    "message": "Validation failed for field 'campaign_type': Invalid value",
    "details": {
      "field": "campaign_type",
      "value": "INVALID_TYPE",
      "allowed_values": ["ACQUISITION", "RETENTION", "REACTIVATION"]
    },
    "trace_id": "550e8400-e29b-41d4-a716-446655440000"
  },
  "timestamp": "2026-02-27T10:00:00.000Z"
}
```

## 🚨 Troubleshooting

### Common Issues

1. **Parameter Extraction Errors**
   - **Issue**: "Could not extract search parameters"
   - **Solution**: The system now supports multiple parameter naming conventions. Use any of the supported formats.

2. **Internal Server Errors**
   - **Issue**: 500 Internal Server Error
   - **Solution**: Check logs for detailed error information. All errors include trace IDs for tracking.

3. **Stuck Campaigns**
   - **Issue**: Campaigns stuck in processing states
   - **Solution**: Use the monitoring endpoints to detect and automatically fix stuck campaigns.

### Health Check Endpoints

- `/health` - Basic health check
- `/api/v2/health` - Comprehensive health check with service details
- `/ping` - Simple connectivity check

### Logging

Logs are available in:
- Console output (development)
- Log files (configurable path)
- Structured JSON format for production

### Monitoring

- Real-time metrics at `/api/v2/monitoring/metrics`
- System health at `/api/v2/monitoring/health`
- Stuck campaign detection runs automatically every 60 seconds

## 🔐 Security Features

- **Rate Limiting**: Configurable rate limits for different endpoints
- **Request Validation**: Comprehensive input validation and sanitization
- **Security Headers**: Standard security headers (CSP, XSS protection, etc.)
- **CORS Configuration**: Configurable CORS settings
- **Request Size Limits**: Configurable request size limitations
- **Authentication Ready**: Placeholder for JWT/API key authentication

## 📊 Monitoring & Metrics

### Available Metrics

- Campaign counts by status
- Execution statistics and success rates
- System resource usage
- API response times
- Error rates and types

### Health Checks

The system performs health checks on:
- Campaign Service functionality
- Execution Service status
- System resources (memory, CPU)
- External API dependencies

### Alerting

- Automatic stuck campaign detection
- High memory usage alerts
- API error rate monitoring
- Service availability checks

## 🧪 Testing

```bash
# Run all tests
npm test

# Run tests with coverage
npm run test:coverage

# Run tests in watch mode
npm run test:watch
```

## 📚 Development

### Project Structure

```
src/
├── config/          # Configuration management
├── controllers/     # HTTP request handlers
├── middleware/      # Express middleware
├── routes/          # API route definitions
├── services/        # Business logic layer
├── types/           # TypeScript type definitions
├── utils/           # Utility functions and helpers
└── index.ts         # Application entry point
```

### Adding New Features

1. Define types in `src/types/`
2. Implement business logic in `src/services/`
3. Create HTTP handlers in `src/controllers/`
4. Add validation middleware if needed
5. Define routes in `src/routes/`
6. Update documentation

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Implement changes with tests
4. Update documentation
5. Submit a pull request

## 📄 License

ISC License - see LICENSE file for details

## 📞 Support

For issues related to Campaign Engine V2:

1. Check this README for common solutions
2. Review the logs for detailed error information
3. Use the health check endpoints for system diagnostics
4. Contact the development team with trace IDs for specific errors

---

**Campaign Engine V2** - Enhanced campaign management with robust error handling and monitoring capabilities.