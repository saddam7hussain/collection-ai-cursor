import winston, { Logger, LoggerOptions } from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { config } from '@/config';
import { UUID } from '@/types';

// Custom log levels
const logLevels = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
  trace: 4
};

// Custom log colors
const logColors = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  debug: 'blue',
  trace: 'magenta'
};

// Add colors to winston
winston.addColors(logColors);

// Custom log format
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.prettyPrint()
);

// Console format for development
const consoleFormat = winston.format.combine(
  winston.format.colorize({ all: true }),
  winston.format.timestamp({ format: 'HH:mm:ss.SSS' }),
  winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
    let log = `${timestamp} [${level}] ${message}`;
    if (stack) {
      log += `\n${stack}`;
    }
    if (Object.keys(meta).length > 0) {
      log += `\n${JSON.stringify(meta, null, 2)}`;
    }
    return log;
  })
);

// Create transports
const transports: winston.transport[] = [];

// File transport with rotation
if (config.LOG_FILE_PATH) {
  transports.push(
    new DailyRotateFile({
      filename: config.LOG_FILE_PATH,
      datePattern: 'YYYY-MM-DD',
      maxSize: config.LOG_MAX_SIZE,
      maxFiles: config.LOG_MAX_FILES,
      format: logFormat,
      level: config.LOG_LEVEL,
      zippedArchive: true
    })
  );
}

// Console transport for non-production environments
if (!config.NODE_ENV || config.NODE_ENV !== 'production') {
  transports.push(
    new winston.transports.Console({
      format: consoleFormat,
      level: config.LOG_LEVEL
    })
  );
} else {
  // In production, use JSON format for console as well
  transports.push(
    new winston.transports.Console({
      format: logFormat,
      level: config.LOG_LEVEL
    })
  );
}

// Logger configuration
const loggerOptions: LoggerOptions = {
  levels: logLevels,
  level: config.LOG_LEVEL,
  transports,
  exitOnError: false,
  handleExceptions: true,
  handleRejections: true
};

// Create the main logger
const mainLogger: Logger = winston.createLogger(loggerOptions);

// Enhanced logger interface
export interface EnhancedLogger {
  error(message: string, meta?: any): void;
  warn(message: string, meta?: any): void;
  info(message: string, meta?: any): void;
  debug(message: string, meta?: any): void;
  trace(message: string, meta?: any): void;
  child(defaultMeta: any): EnhancedLogger;
}

// Create enhanced logger wrapper
function createEnhancedLogger(defaultMeta: any = {}): EnhancedLogger {
  return {
    error: (message: string, meta: any = {}) => {
      mainLogger.error(message, { ...defaultMeta, ...meta });
    },
    warn: (message: string, meta: any = {}) => {
      mainLogger.warn(message, { ...defaultMeta, ...meta });
    },
    info: (message: string, meta: any = {}) => {
      mainLogger.info(message, { ...defaultMeta, ...meta });
    },
    debug: (message: string, meta: any = {}) => {
      mainLogger.debug(message, { ...defaultMeta, ...meta });
    },
    trace: (message: string, meta: any = {}) => {
      mainLogger.log('trace', message, { ...defaultMeta, ...meta });
    },
    child: (childMeta: any = {}) => {
      return createEnhancedLogger({ ...defaultMeta, ...childMeta });
    }
  };
}

// Export the main logger
export const logger = createEnhancedLogger({
  service: 'campaign-engine-v2',
  version: config.CAMPAIGN_ENGINE_VERSION
});

// Utility functions for structured logging
export function createRequestLogger(traceId: UUID, userId?: string) {
  return logger.child({
    trace_id: traceId,
    user_id: userId
  });
}

export function createCampaignLogger(campaignId: UUID, traceId?: UUID) {
  return logger.child({
    campaign_id: campaignId,
    trace_id: traceId
  });
}

export function createServiceLogger(serviceName: string, traceId?: UUID) {
  return logger.child({
    service_name: serviceName,
    trace_id: traceId
  });
}

// Performance logging utilities
export function logPerformance(
  operation: string,
  durationMs: number,
  meta: any = {}
) {
  logger.info(`Performance: ${operation}`, {
    operation,
    duration_ms: durationMs,
    ...meta
  });
}

export async function measurePerformance<T>(
  operation: string,
  fn: () => Promise<T>,
  meta: any = {}
): Promise<T> {
  const startTime = Date.now();
  try {
    const result = await fn();
    const durationMs = Date.now() - startTime;
    logPerformance(operation, durationMs, { ...meta, success: true });
    return result;
  } catch (error) {
    const durationMs = Date.now() - startTime;
    logPerformance(operation, durationMs, { ...meta, success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    throw error;
  }
}

// Error logging utilities
export function logError(
  error: Error,
  context: string,
  meta: any = {}
) {
  logger.error(`Error in ${context}: ${error.message}`, {
    context,
    error_name: error.name,
    error_message: error.message,
    error_stack: error.stack,
    ...meta
  });
}

export function logApiError(
  error: Error,
  method: string,
  url: string,
  status?: number,
  meta: any = {}
) {
  logger.error(`API Error: ${method} ${url}`, {
    http_method: method,
    url,
    status_code: status,
    error_name: error.name,
    error_message: error.message,
    error_stack: error.stack,
    ...meta
  });
}

// Audit logging
export function logAudit(
  action: string,
  resource: string,
  userId: string,
  meta: any = {}
) {
  logger.info(`Audit: ${action} ${resource}`, {
    audit_action: action,
    resource,
    user_id: userId,
    timestamp: new Date().toISOString(),
    ...meta
  });
}

// Security logging
export function logSecurity(
  event: string,
  severity: 'low' | 'medium' | 'high' | 'critical',
  meta: any = {}
) {
  logger.warn(`Security: ${event}`, {
    security_event: event,
    severity,
    timestamp: new Date().toISOString(),
    ...meta
  });
}

export default logger;