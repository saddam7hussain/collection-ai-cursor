import dotenv from 'dotenv';
import { z } from 'zod';

// Load environment variables
dotenv.config();

// Configuration schema validation
const configSchema = z.object({
  // Server Configuration
  PORT: z.number().min(1000).max(65535).default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  
  // API Configuration
  API_VERSION: z.string().default('v2'),
  API_BASE_PATH: z.string().default('/api/v2'),
  
  // Campaign Engine Configuration
  CAMPAIGN_ENGINE_VERSION: z.string().default('2.0.0'),
  CAMPAIGN_TIMEOUT_MINUTES: z.number().min(1).max(1440).default(30),
  CAMPAIGN_STATUS_CHECK_INTERVAL_MS: z.number().min(1000).default(60000),
  CAMPAIGN_MAX_RETRY_ATTEMPTS: z.number().min(1).max(10).default(3),
  CAMPAIGN_RETRY_DELAY_MS: z.number().min(1000).default(5000),
  CAMPAIGN_BATCH_SIZE: z.number().min(1).max(1000).default(100),
  
  // External API Configuration
  CM_API_BASE_URL: z.string().url(),
  CM_API_KEY: z.string().min(1),
  CM_API_SECRET: z.string().min(1),
  CM_API_TIMEOUT_MS: z.number().min(1000).default(30000),
  
  LMS_API_BASE_URL: z.string().url(),
  LMS_API_KEY: z.string().min(1),
  LMS_API_SECRET: z.string().min(1),
  LMS_API_TIMEOUT_MS: z.number().min(1000).default(30000),
  
  // Logging Configuration
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
  LOG_FILE_PATH: z.string().default('./logs/campaign-engine-v2.log'),
  LOG_MAX_SIZE: z.string().default('20m'),
  LOG_MAX_FILES: z.string().default('14d'),
  
  // Security Configuration
  JWT_SECRET: z.string().min(32).optional(),
  JWT_EXPIRY: z.string().default('24h'),
  RATE_LIMIT_WINDOW_MS: z.number().min(1000).default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.number().min(1).default(100),
  
  // Monitoring Configuration
  HEALTH_CHECK_INTERVAL_MS: z.number().min(10000).default(300000),
  METRICS_ENABLED: z.boolean().default(true),
  ALERTS_ENABLED: z.boolean().default(true),
});

// Parse and validate environment variables
function parseConfig() {
  const rawConfig = {
    PORT: parseInt(process.env['PORT'] || '3000', 10),
    NODE_ENV: process.env['NODE_ENV'] as 'development' | 'production' | 'test',
    API_VERSION: process.env['API_VERSION'],
    API_BASE_PATH: process.env['API_BASE_PATH'],
    CAMPAIGN_ENGINE_VERSION: process.env['CAMPAIGN_ENGINE_VERSION'],
    CAMPAIGN_TIMEOUT_MINUTES: parseInt(process.env['CAMPAIGN_TIMEOUT_MINUTES'] || '30', 10),
    CAMPAIGN_STATUS_CHECK_INTERVAL_MS: parseInt(process.env['CAMPAIGN_STATUS_CHECK_INTERVAL_MS'] || '60000', 10),
    CAMPAIGN_MAX_RETRY_ATTEMPTS: parseInt(process.env['CAMPAIGN_MAX_RETRY_ATTEMPTS'] || '3', 10),
    CAMPAIGN_RETRY_DELAY_MS: parseInt(process.env['CAMPAIGN_RETRY_DELAY_MS'] || '5000', 10),
    CAMPAIGN_BATCH_SIZE: parseInt(process.env['CAMPAIGN_BATCH_SIZE'] || '100', 10),
    CM_API_BASE_URL: process.env['CM_API_BASE_URL'] || 'https://api.creditmate.paytm.com',
    CM_API_KEY: process.env['CM_API_KEY'] || '',
    CM_API_SECRET: process.env['CM_API_SECRET'] || '',
    CM_API_TIMEOUT_MS: parseInt(process.env['CM_API_TIMEOUT_MS'] || '30000', 10),
    LMS_API_BASE_URL: process.env['LMS_API_BASE_URL'] || 'https://api.lms.paytm.com',
    LMS_API_KEY: process.env['LMS_API_KEY'] || '',
    LMS_API_SECRET: process.env['LMS_API_SECRET'] || '',
    LMS_API_TIMEOUT_MS: parseInt(process.env['LMS_API_TIMEOUT_MS'] || '30000', 10),
    LOG_LEVEL: process.env['LOG_LEVEL'] as 'error' | 'warn' | 'info' | 'debug',
    LOG_FILE_PATH: process.env['LOG_FILE_PATH'],
    LOG_MAX_SIZE: process.env['LOG_MAX_SIZE'],
    LOG_MAX_FILES: process.env['LOG_MAX_FILES'],
    JWT_SECRET: process.env['JWT_SECRET'],
    JWT_EXPIRY: process.env['JWT_EXPIRY'],
    RATE_LIMIT_WINDOW_MS: parseInt(process.env['RATE_LIMIT_WINDOW_MS'] || '900000', 10),
    RATE_LIMIT_MAX_REQUESTS: parseInt(process.env['RATE_LIMIT_MAX_REQUESTS'] || '100', 10),
    HEALTH_CHECK_INTERVAL_MS: parseInt(process.env['HEALTH_CHECK_INTERVAL_MS'] || '300000', 10),
    METRICS_ENABLED: process.env['METRICS_ENABLED'] !== 'false',
    ALERTS_ENABLED: process.env['ALERTS_ENABLED'] !== 'false',
  };

  try {
    return configSchema.parse(rawConfig);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errors = error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
      throw new Error(`Configuration validation failed: ${errors}`);
    }
    throw error;
  }
}

// Export configuration
export const config = parseConfig();

// Configuration validation function
export function validateConfig(): { isValid: boolean; errors: string[] } {
  try {
    parseConfig();
    return { isValid: true, errors: [] };
  } catch (error) {
    return {
      isValid: false,
      errors: error instanceof Error ? [error.message] : ['Unknown configuration error']
    };
  }
}

// Environment helper functions
export const isDevelopment = () => config.NODE_ENV === 'development';
export const isProduction = () => config.NODE_ENV === 'production';
export const isTest = () => config.NODE_ENV === 'test';