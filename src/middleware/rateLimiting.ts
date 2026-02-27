import { Response, NextFunction } from 'express';
import { ValidatedRequest } from '@/types';
import { RateLimitError, sendErrorResponse } from '@/utils/errors';
import { logger } from '@/utils/logger';
import { config } from '@/config';
import { RateLimiter } from '@/utils/helpers';

// In-memory rate limiter storage
// In production, use Redis for distributed rate limiting
const rateLimiters = new Map<string, RateLimiter>();
const rateLimitStats = new Map<string, { requests: number; lastReset: number }>();

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  skipHealthChecks?: boolean;
  skipSuccessfulRequests?: boolean;
  keyGenerator?: (req: ValidatedRequest) => string;
  message?: string;
  headers?: boolean;
}

/**
 * Rate limiting middleware factory
 */
export function rateLimit(options: Partial<RateLimitOptions> = {}) {
  const opts: RateLimitOptions = {
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    maxRequests: config.RATE_LIMIT_MAX_REQUESTS,
    skipHealthChecks: true,
    skipSuccessfulRequests: false,
    keyGenerator: (req) => req.ip || 'unknown',
    message: 'Too many requests, please try again later',
    headers: true,
    ...options
  };

  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    // Skip health check endpoints if configured
    if (opts.skipHealthChecks && isHealthCheckEndpoint(req.url)) {
      return next();
    }

    const key = opts.keyGenerator!(req);
    const now = Date.now();
    const windowStart = now - opts.windowMs;

    // Get or create rate limiter for this key
    let limiter = rateLimiters.get(key);
    if (!limiter) {
      limiter = new RateLimiter(
        opts.maxRequests,
        opts.maxRequests / (opts.windowMs / 1000) // requests per second
      );
      rateLimiters.set(key, limiter);
    }

    // Get or create stats for this key
    let stats = rateLimitStats.get(key);
    if (!stats || stats.lastReset < windowStart) {
      stats = { requests: 0, lastReset: now };
      rateLimitStats.set(key, stats);
    }

    // Check if request is allowed
    const allowed = limiter.tryConsume(1);
    stats.requests++;

    if (!allowed) {
      const error = new RateLimitError(
        opts.message!,
        Math.ceil(opts.windowMs / 1000),
        req.trace_id
      );

      // Add rate limit headers
      if (opts.headers) {
        res.setHeader('X-RateLimit-Limit', opts.maxRequests);
        res.setHeader('X-RateLimit-Remaining', 0);
        res.setHeader('X-RateLimit-Reset', Math.ceil(windowStart / 1000));
        res.setHeader('Retry-After', Math.ceil(opts.windowMs / 1000));
      }

      logger.warn('Rate limit exceeded', {
        trace_id: req.trace_id,
        key,
        requests: stats.requests,
        max_requests: opts.maxRequests,
        window_ms: opts.windowMs,
        url: req.url,
        method: req.method,
        user_agent: req.headers['user-agent']
      });

      return sendErrorResponse(res, error, req.trace_id);
    }

    // Add rate limit headers for successful requests
    if (opts.headers) {
      const remaining = Math.max(0, opts.maxRequests - stats.requests);
      res.setHeader('X-RateLimit-Limit', opts.maxRequests);
      res.setHeader('X-RateLimit-Remaining', remaining);
      res.setHeader('X-RateLimit-Reset', Math.ceil((now + opts.windowMs) / 1000));
    }

    // Log rate limit info for monitoring
    logger.debug('Rate limit check passed', {
      trace_id: req.trace_id,
      key,
      requests: stats.requests,
      max_requests: opts.maxRequests,
      remaining: Math.max(0, opts.maxRequests - stats.requests)
    });

    next();
  };
}

/**
 * API-specific rate limiting
 */
export function apiRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 1000, // 1000 requests per 15 minutes
    keyGenerator: (req) => {
      // Use API key if available, otherwise fall back to IP
      const apiKey = req.headers['x-api-key'] as string;
      return apiKey || req.ip || 'unknown';
    },
    message: 'API rate limit exceeded. Maximum 1000 requests per 15 minutes.'
  });
}

/**
 * Authentication rate limiting (for login attempts)
 */
export function authRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 5, // 5 attempts per 15 minutes
    keyGenerator: (req) => `auth:${req.ip}`,
    message: 'Too many authentication attempts. Please try again in 15 minutes.',
    skipHealthChecks: false
  });
}

/**
 * Campaign creation rate limiting
 */
export function campaignCreationRateLimit() {
  return rateLimit({
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 10, // 10 campaigns per minute
    keyGenerator: (req) => {
      const userId = req.user_id || req.headers['x-user-id'] as string;
      return `campaign:create:${userId || req.ip}`;
    },
    message: 'Campaign creation rate limit exceeded. Maximum 10 campaigns per minute.'
  });
}

/**
 * Campaign execution rate limiting
 */
export function campaignExecutionRateLimit() {
  return rateLimit({
    windowMs: 5 * 60 * 1000, // 5 minutes
    maxRequests: 50, // 50 executions per 5 minutes
    keyGenerator: (req) => {
      const userId = req.user_id || req.headers['x-user-id'] as string;
      return `campaign:execute:${userId || req.ip}`;
    },
    message: 'Campaign execution rate limit exceeded. Maximum 50 executions per 5 minutes.'
  });
}

/**
 * Monitoring endpoints rate limiting
 */
export function monitoringRateLimit() {
  return rateLimit({
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 60, // 60 requests per minute (1 per second)
    keyGenerator: (req) => `monitoring:${req.ip}`,
    message: 'Monitoring API rate limit exceeded. Maximum 1 request per second.'
  });
}

/**
 * Progressive rate limiting based on user behavior
 */
export function progressiveRateLimit() {
  const suspiciousIPs = new Set<string>();
  const ipRequestCounts = new Map<string, number>();

  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    const currentCount = ipRequestCounts.get(ip) || 0;
    
    // Update request count
    ipRequestCounts.set(ip, currentCount + 1);

    // Check for suspicious activity
    if (currentCount > 1000 && !suspiciousIPs.has(ip)) {
      suspiciousIPs.add(ip);
      logger.warn('Suspicious IP activity detected', {
        trace_id: req.trace_id,
        ip,
        request_count: currentCount,
        url: req.url,
        user_agent: req.headers['user-agent']
      });
    }

    // Apply stricter limits to suspicious IPs
    if (suspiciousIPs.has(ip)) {
      return rateLimit({
        windowMs: 60 * 1000, // 1 minute
        maxRequests: 10, // Very strict limit
        keyGenerator: () => `suspicious:${ip}`,
        message: 'Account temporarily restricted due to suspicious activity'
      })(req, res, next);
    }

    // Regular rate limiting
    return rateLimit()(req, res, next);
  };
}

/**
 * Burst rate limiting for handling traffic spikes
 */
export function burstRateLimit() {
  return rateLimit({
    windowMs: 1000, // 1 second window
    maxRequests: 20, // 20 requests per second burst
    keyGenerator: (req) => `burst:${req.ip}`,
    message: 'Burst rate limit exceeded. Please slow down your requests.'
  });
}

/**
 * Rate limiting for specific endpoints
 */
export function endpointRateLimit(endpoint: string, maxRequests: number, windowMs: number) {
  return rateLimit({
    windowMs,
    maxRequests,
    keyGenerator: (req) => `endpoint:${endpoint}:${req.ip}`,
    message: `Rate limit for ${endpoint} exceeded. Maximum ${maxRequests} requests per ${Math.ceil(windowMs / 1000)} seconds.`
  });
}

/**
 * Cleanup rate limiter storage (call periodically)
 */
export function cleanupRateLimiters(): void {
  const now = Date.now();
  const cleanupThreshold = 24 * 60 * 60 * 1000; // 24 hours

  let cleanedLimiters = 0;
  let cleanedStats = 0;

  // Clean up old rate limiters
  for (const [key, limiter] of rateLimiters.entries()) {
    // Simple cleanup: if no activity in last 24 hours, remove
    const stats = rateLimitStats.get(key);
    if (stats && (now - stats.lastReset) > cleanupThreshold) {
      rateLimiters.delete(key);
      cleanedLimiters++;
    }
  }

  // Clean up old stats
  for (const [key, stats] of rateLimitStats.entries()) {
    if ((now - stats.lastReset) > cleanupThreshold) {
      rateLimitStats.delete(key);
      cleanedStats++;
    }
  }

  if (cleanedLimiters > 0 || cleanedStats > 0) {
    logger.info('Rate limiter cleanup completed', {
      cleaned_limiters: cleanedLimiters,
      cleaned_stats: cleanedStats,
      active_limiters: rateLimiters.size,
      active_stats: rateLimitStats.size
    });
  }
}

/**
 * Get rate limiting statistics for monitoring
 */
export function getRateLimitStats(): {
  active_limiters: number;
  active_stats: number;
  memory_usage: number;
  top_ips: Array<{ ip: string; requests: number }>;
} {
  const topIPs = Array.from(rateLimitStats.entries())
    .map(([key, stats]) => ({
      ip: key.replace(/^[^:]+:/, ''), // Remove prefix if any
      requests: stats.requests
    }))
    .sort((a, b) => b.requests - a.requests)
    .slice(0, 10);

  return {
    active_limiters: rateLimiters.size,
    active_stats: rateLimitStats.size,
    memory_usage: JSON.stringify([...rateLimiters.entries(), ...rateLimitStats.entries()]).length,
    top_ips: topIPs
  };
}

/**
 * Check if URL is a health check endpoint
 */
function isHealthCheckEndpoint(url: string): boolean {
  const healthEndpoints = [
    '/health',
    '/api/v2/health',
    '/ping',
    '/status',
    '/ready',
    '/live'
  ];

  return healthEndpoints.some(endpoint => url === endpoint || url.startsWith(endpoint));
}

// Start cleanup interval
setInterval(cleanupRateLimiters, 60 * 60 * 1000); // Clean up every hour

export {
  rateLimiters,
  rateLimitStats
};