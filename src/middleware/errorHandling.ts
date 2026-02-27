import { Request, Response, NextFunction } from 'express';
import { ValidatedRequest } from '@/types';
import { sendErrorResponse, CampaignEngineError, ErrorCode } from '@/utils/errors';
import { logger } from '@/utils/logger';

/**
 * Global error handling middleware
 * This should be the last middleware in the chain
 */
export function globalErrorHandler() {
  return (error: any, req: ValidatedRequest, res: Response, next: NextFunction) => {
    // Skip if response already sent
    if (res.headersSent) {
      return next(error);
    }

    logger.error('Unhandled error in request', {
      trace_id: req.trace_id,
      error_name: error.name,
      error_message: error.message,
      error_stack: error.stack,
      url: req.url,
      method: req.method,
      user_id: req.user_id
    });

    sendErrorResponse(res, error, req.trace_id);
  };
}

/**
 * 404 Not Found handler
 */
export function notFoundHandler() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    const error = new CampaignEngineError(
      ErrorCode.CAMPAIGN_NOT_FOUND,
      `Endpoint ${req.method} ${req.url} not found`,
      404,
      {
        method: req.method,
        url: req.url,
        available_endpoints: [
          'GET /api/v2/health',
          'GET /api/v2/campaigns',
          'POST /api/v2/campaigns',
          'GET /api/v2/campaigns/:id',
          'PUT /api/v2/campaigns/:id',
          'DELETE /api/v2/campaigns/:id',
          'POST /api/v2/campaigns/:id/execute',
          'GET /api/v2/executions/:id',
          'POST /api/v2/monitoring/stuck-campaigns',
          'GET /api/v2/monitoring/health'
        ]
      },
      req.trace_id
    );

    logger.warn('404 Not Found', {
      trace_id: req.trace_id,
      method: req.method,
      url: req.url,
      ip: req.ip,
      user_agent: req.headers['user-agent']
    });

    sendErrorResponse(res, error, req.trace_id);
  };
}

/**
 * Async error wrapper for route handlers
 */
export function asyncErrorHandler(fn: Function) {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Timeout middleware
 */
export function requestTimeout(timeoutMs: number = 30000) {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    const timeout = setTimeout(() => {
      if (!res.headersSent) {
        const error = new CampaignEngineError(
          ErrorCode.TIMEOUT_ERROR,
          `Request timeout after ${timeoutMs}ms`,
          408,
          { timeout_ms: timeoutMs },
          req.trace_id
        );

        logger.error('Request timeout', {
          trace_id: req.trace_id,
          timeout_ms: timeoutMs,
          url: req.url,
          method: req.method
        });

        sendErrorResponse(res, error, req.trace_id);
      }
    }, timeoutMs);

    // Clear timeout when response finishes
    res.on('finish', () => {
      clearTimeout(timeout);
    });

    next();
  };
}

/**
 * Security headers middleware
 */
export function securityHeaders() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    // Basic security headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    
    // Don't cache sensitive endpoints
    if (req.url.includes('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }

    next();
  };
}

/**
 * CORS middleware with specific configuration for Campaign Engine V2
 */
export function corsHandler() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    // Allow specific origins (configure based on environment)
    const allowedOrigins = [
      'http://localhost:3000',
      'http://localhost:3001',
      'https://dashboard.paytm.com',
      'https://admin.paytm.com'
    ];

    const origin = req.headers.origin;
    
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else if (!origin) {
      // Allow same-origin requests
      res.setHeader('Access-Control-Allow-Origin', '*');
    }

    // Allow specific headers
    res.setHeader('Access-Control-Allow-Headers', [
      'Content-Type',
      'Authorization',
      'X-API-Key',
      'X-Trace-ID',
      'X-User-ID'
    ].join(', '));

    // Allow specific methods
    res.setHeader('Access-Control-Allow-Methods', [
      'GET',
      'POST',
      'PUT',
      'DELETE',
      'PATCH',
      'OPTIONS'
    ].join(', '));

    // Allow credentials
    res.setHeader('Access-Control-Allow-Credentials', 'true');

    // Set preflight cache time
    res.setHeader('Access-Control-Max-Age', '86400'); // 24 hours

    // Handle preflight requests
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

/**
 * Request size limit middleware
 */
export function requestSizeLimit(maxSize: string = '10mb') {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    const sizeInBytes = parseSizeString(maxSize);
    const contentLength = parseInt(req.headers['content-length'] || '0', 10);

    if (contentLength > sizeInBytes) {
      const error = new CampaignEngineError(
        ErrorCode.INVALID_REQUEST,
        `Request size ${contentLength} bytes exceeds limit of ${maxSize}`,
        413,
        { 
          content_length: contentLength,
          max_size: maxSize,
          max_size_bytes: sizeInBytes
        },
        req.trace_id
      );

      logger.warn('Request size limit exceeded', {
        trace_id: req.trace_id,
        content_length: contentLength,
        max_size: maxSize,
        url: req.url
      });

      return sendErrorResponse(res, error, req.trace_id);
    }

    next();
  };
}

/**
 * Method not allowed handler
 */
export function methodNotAllowed(allowedMethods: string[] = ['GET', 'POST', 'PUT', 'DELETE']) {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    if (!allowedMethods.includes(req.method)) {
      const error = new CampaignEngineError(
        ErrorCode.INVALID_REQUEST,
        `Method ${req.method} not allowed for this endpoint`,
        405,
        {
          method: req.method,
          allowed_methods: allowedMethods
        },
        req.trace_id
      );

      res.setHeader('Allow', allowedMethods.join(', '));

      logger.warn('Method not allowed', {
        trace_id: req.trace_id,
        method: req.method,
        url: req.url,
        allowed_methods: allowedMethods
      });

      return sendErrorResponse(res, error, req.trace_id);
    }

    next();
  };
}

/**
 * Health check bypass middleware
 * Skip heavy middleware for health check endpoints
 */
export function healthCheckBypass() {
  return (req: ValidatedRequest, res: Response, next: NextFunction): void => {
    if (req.url === '/health' || req.url === '/api/v2/health') {
      // Simple health check response
      res.json({
        status: 'healthy',
        service: 'campaign-engine-v2',
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
      });
      return;
    }

    next();
  };
}

/**
 * Process monitoring middleware
 */
export function processMonitoring() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    const memUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();

    // Log resource usage for monitoring
    logger.debug('Process resources', {
      trace_id: req.trace_id,
      memory_usage: {
        rss_mb: Math.round(memUsage.rss / 1024 / 1024),
        heap_used_mb: Math.round(memUsage.heapUsed / 1024 / 1024),
        heap_total_mb: Math.round(memUsage.heapTotal / 1024 / 1024),
        external_mb: Math.round(memUsage.external / 1024 / 1024)
      },
      cpu_usage: {
        user_ms: cpuUsage.user / 1000,
        system_ms: cpuUsage.system / 1000
      },
      uptime_seconds: Math.round(process.uptime())
    });

    // Check for memory leaks (simple threshold check)
    const memUsageMB = memUsage.rss / 1024 / 1024;
    if (memUsageMB > 1024) { // 1GB threshold
      logger.warn('High memory usage detected', {
        trace_id: req.trace_id,
        memory_usage_mb: memUsageMB,
        threshold_mb: 1024
      });
    }

    next();
  };
}

/**
 * Graceful shutdown handler
 */
let isShuttingDown = false;

export function gracefulShutdown() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    if (isShuttingDown) {
      const error = new CampaignEngineError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'Service is shutting down, please try again later',
        503,
        { shutting_down: true },
        req.trace_id
      );

      return sendErrorResponse(res, error, req.trace_id);
    }

    next();
  };
}

export function initiateShutdown() {
  isShuttingDown = true;
  logger.info('Graceful shutdown initiated');
}

// Helper function to parse size strings like "10mb", "1gb", etc.
function parseSizeString(sizeStr: string): number {
  const units = {
    b: 1,
    kb: 1024,
    mb: 1024 * 1024,
    gb: 1024 * 1024 * 1024
  };

  const match = sizeStr.toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/);
  
  if (!match) {
    throw new Error(`Invalid size format: ${sizeStr}`);
  }

  const value = parseFloat(match[1]);
  const unit = (match[2] || 'b') as keyof typeof units;

  return Math.floor(value * units[unit]);
}

// Export shutdown function for app cleanup
export { isShuttingDown };