// Test setup configuration
import { config } from '@/config';

// Set test environment
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error'; // Reduce log noise during tests

// Mock external dependencies
jest.mock('@/config', () => ({
  config: {
    NODE_ENV: 'test',
    PORT: 3000,
    API_VERSION: 'v2',
    API_BASE_PATH: '/api/v2',
    CAMPAIGN_ENGINE_VERSION: '2.0.0',
    CAMPAIGN_TIMEOUT_MINUTES: 30,
    CAMPAIGN_STATUS_CHECK_INTERVAL_MS: 60000,
    CAMPAIGN_MAX_RETRY_ATTEMPTS: 3,
    CAMPAIGN_RETRY_DELAY_MS: 5000,
    CAMPAIGN_BATCH_SIZE: 100,
    CM_API_BASE_URL: 'https://api.creditmate.test.com',
    CM_API_KEY: 'test_cm_key',
    CM_API_SECRET: 'test_cm_secret',
    CM_API_TIMEOUT_MS: 30000,
    LMS_API_BASE_URL: 'https://api.lms.test.com',
    LMS_API_KEY: 'test_lms_key',
    LMS_API_SECRET: 'test_lms_secret',
    LMS_API_TIMEOUT_MS: 30000,
    LOG_LEVEL: 'error',
    LOG_FILE_PATH: './logs/test.log',
    LOG_MAX_SIZE: '20m',
    LOG_MAX_FILES: '1d',
    RATE_LIMIT_WINDOW_MS: 900000,
    RATE_LIMIT_MAX_REQUESTS: 100,
    HEALTH_CHECK_INTERVAL_MS: 300000,
    METRICS_ENABLED: true,
    ALERTS_ENABLED: true
  },
  validateConfig: () => ({ isValid: true, errors: [] }),
  isDevelopment: () => false,
  isProduction: () => false,
  isTest: () => true
}));

// Global test utilities
global.testHelpers = {
  createMockCampaign: () => ({
    campaign_id: '550e8400-e29b-41d4-a716-446655440000',
    name: 'Test Campaign',
    description: 'Test campaign description',
    campaign_type: 'ACQUISITION',
    status: 'DRAFT',
    priority: 'MEDIUM',
    service: 'EMAIL',
    created_at: new Date(),
    updated_at: new Date(),
    created_by: 'test-user',
    target_audience: {
      total_count: 1000,
      filters: [{
        field: 'user_segment',
        operator: 'EQUALS',
        value: 'premium'
      }],
      segments: ['premium_users']
    },
    configuration: {
      delivery_settings: {
        batch_size: 100,
        delay_between_batches_ms: 1000,
        max_concurrent_batches: 3
      },
      retry_config: {
        max_attempts: 3,
        delay_ms: 5000,
        backoff_multiplier: 2,
        max_delay_ms: 300000
      }
    },
    metrics: {
      total_targeted: 1000,
      total_sent: 0,
      total_delivered: 0,
      total_failed: 0,
      total_bounced: 0,
      success_rate: 0,
      failure_rate: 0,
      last_updated: new Date()
    }
  }),

  createMockRequest: (overrides = {}) => ({
    trace_id: '550e8400-e29b-41d4-a716-446655440001',
    user_id: 'test-user',
    validatedQuery: {},
    validatedBody: {},
    validatedParams: {},
    query: {},
    body: {},
    params: {},
    headers: {},
    ...overrides
  }),

  createMockResponse: () => {
    const res: any = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      setHeader: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis()
    };
    return res;
  },

  delay: (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
};

// Extend global type definitions
declare global {
  namespace globalThis {
    var testHelpers: {
      createMockCampaign: () => any;
      createMockRequest: (overrides?: any) => any;
      createMockResponse: () => any;
      delay: (ms: number) => Promise<void>;
    };
  }
}

// Setup and teardown
beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
});