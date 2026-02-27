import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

export const config = {
  // Server Configuration
  port: process.env.PORT ? parseInt(process.env.PORT, 10) : 3000,
  nodeEnv: process.env.NODE_ENV || 'development',

  // Database Configuration
  mongodb: {
    uri: process.env.MONGODB_URI || 'mongodb://localhost:27017/credit_mate_allocation'
  },
  
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379'
  },

  // Credit Mate API Configuration
  creditMate: {
    baseUrl: process.env.CM_API_BASE_URL || 'https://creditmate.paytm.com/api/v1',
    apiKey: process.env.CM_API_KEY || '',
    apiSecret: process.env.CM_API_SECRET || '',
    timeout: 30000
  },

  // LMS API Configuration
  lms: {
    baseUrl: process.env.LMS_API_BASE_URL || 'https://lms.paytm.com/api/v1',
    apiKey: process.env.LMS_API_KEY || '',
    apiSecret: process.env.LMS_API_SECRET || '',
    timeout: 30000
  },

  // Logging Configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    filePath: process.env.LOG_FILE_PATH || 'logs/application.log'
  },

  // Allocation Processing Configuration
  allocation: {
    maxRetryAttempts: process.env.MAX_RETRY_ATTEMPTS ? parseInt(process.env.MAX_RETRY_ATTEMPTS, 10) : 3,
    retryDelayMs: process.env.RETRY_DELAY_MS ? parseInt(process.env.RETRY_DELAY_MS, 10) : 5000,
    batchProcessingSize: process.env.BATCH_PROCESSING_SIZE ? parseInt(process.env.BATCH_PROCESSING_SIZE, 10) : 100
  },

  // Campaign Processing Configuration
  campaign: {
    timeoutMinutes: process.env.CAMPAIGN_TIMEOUT_MINUTES ? parseInt(process.env.CAMPAIGN_TIMEOUT_MINUTES, 10) : 30,
    statusCheckIntervalMs: process.env.CAMPAIGN_STATUS_CHECK_INTERVAL_MS ? parseInt(process.env.CAMPAIGN_STATUS_CHECK_INTERVAL_MS, 10) : 60000
  }
};

export default config;