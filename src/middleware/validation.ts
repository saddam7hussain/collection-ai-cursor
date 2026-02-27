import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { 
  ValidatedRequest, 
  UUID,
  CampaignSearchParams 
} from '@/types';
import { 
  ValidationError,
  createMissingParameterError,
  createParameterError,
  sendErrorResponse 
} from '@/utils/errors';
import { 
  extractAndValidateSearchParams,
  validateCampaignCreate,
  validateCampaignId 
} from '@/utils/validation';
import { validateCampaignUpdate as utilValidateCampaignUpdate } from '@/utils/validation';
import { generateTraceId } from '@/utils/helpers';
import { logger } from '@/utils/logger';

/**
 * Middleware to add trace ID to requests
 */
export function addTraceId() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    // Use existing trace ID from header or generate new one
    req.trace_id = (req.headers['x-trace-id'] as string) || generateTraceId();
    
    // Add trace ID to response headers
    res.set('X-Trace-ID', req.trace_id);
    
    // Log request start
    logger.info('Request started', {
      trace_id: req.trace_id,
      method: req.method,
      url: req.url,
      user_agent: req.headers['user-agent'],
      ip: req.ip
    });

    next();
  };
}

/**
 * Generic validation middleware factory
 */
export function validateSchema(schema: Joi.Schema, target: 'body' | 'query' | 'params' = 'body') {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    try {
      const dataToValidate = req[target];
      
      const { error, value } = schema.validate(dataToValidate, {
        abortEarly: false,
        stripUnknown: true,
        convert: true
      });

      if (error) {
        const validationError = new ValidationError(
          `Validation failed for ${target}: ${error.details.map(d => d.message).join(', ')}`,
          {
            validation_errors: error.details.map(detail => ({
              field: detail.path.join('.'),
              message: detail.message,
              value: detail.context?.value
            })),
            target
          },
          req.trace_id
        );

        return sendErrorResponse(res, validationError, req.trace_id);
      }

      // Store validated data
      if (target === 'body') req.validatedBody = value;
      if (target === 'query') req.validatedQuery = value;
      if (target === 'params') req.validatedParams = value;

      next();
    } catch (error) {
      sendErrorResponse(res, error, req.trace_id);
    }
  };
}

/**
 * Campaign search parameters extraction and validation middleware
 * This specifically addresses the parameter extraction issues mentioned in the error report
 */
export function validateCampaignSearchParams() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    try {
      logger.debug('Extracting and validating campaign search parameters', {
        trace_id: req.trace_id,
        raw_query: req.query,
        query_keys: Object.keys(req.query)
      });

      // Extract and validate search parameters with flexible parameter names
      // This handles various parameter naming conventions that might be used
      const validatedParams = extractAndValidateSearchParams(req.query, req.trace_id);
      
      req.validatedQuery = validatedParams;

      logger.debug('Campaign search parameters validated successfully', {
        trace_id: req.trace_id,
        validated_params: validatedParams,
        param_count: Object.keys(validatedParams as object).length
      });

      next();
    } catch (error) {
      logger.warn('Campaign search parameter validation failed', {
        trace_id: req.trace_id,
        raw_query: req.query,
        error: error instanceof Error ? error.message : 'Unknown error'
      });

      sendErrorResponse(res, error, req.trace_id);
    }
  };
}

/**
 * Campaign ID parameter validation middleware
 */
export function validateCampaignIdParam() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    try {
      const campaignId = req.params.campaignId || req.params.id || req.params.campaign_id;
      
      if (!campaignId) {
        throw createMissingParameterError('campaignId', 'params', req.trace_id);
      }

      // Validate UUID format
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(campaignId)) {
        throw createParameterError(
          'campaignId',
          'valid UUID',
          campaignId,
          req.trace_id
        );
      }

      req.validatedParams = { campaignId: campaignId as UUID };

      logger.debug('Campaign ID validated successfully', {
        trace_id: req.trace_id,
        campaign_id: campaignId
      });

      next();
    } catch (error) {
      sendErrorResponse(res, error, req.trace_id);
    }
  };
}

/**
 * Campaign creation validation middleware
 */
export function validateCampaignCreation() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    try {
      logger.debug('Validating campaign creation request', {
        trace_id: req.trace_id,
        body_keys: Object.keys(req.body || {})
      });

      if (!req.body || Object.keys(req.body).length === 0) {
        throw createMissingParameterError('request body', 'body', req.trace_id);
      }

      const validatedData = validateCampaignCreate(req.body, req.trace_id);
      req.validatedBody = validatedData;

      logger.info('Campaign creation request validated successfully', {
        trace_id: req.trace_id,
        campaign_name: (validatedData as any).name,
        campaign_type: (validatedData as any).campaign_type,
        service: (validatedData as any).service
      });

      next();
    } catch (error) {
      sendErrorResponse(res, error, req.trace_id);
    }
  };
}

/**
 * Campaign update validation middleware
 */
export function validateCampaignUpdate() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    try {
      logger.debug('Validating campaign update request', {
        trace_id: req.trace_id,
        campaign_id: req.params.campaignId,
        body_keys: Object.keys(req.body || {})
      });

      if (!req.body || Object.keys(req.body).length === 0) {
        throw new ValidationError(
          'Update request body cannot be empty',
          { provided_keys: Object.keys(req.body || {}) },
          req.trace_id
        );
      }

      const validatedData = utilValidateCampaignUpdate(req.body, req.trace_id);
      req.validatedBody = validatedData;

      logger.info('Campaign update request validated successfully', {
        trace_id: req.trace_id,
        campaign_id: req.params.campaignId,
        update_fields: Object.keys(validatedData as object)
      });

      next();
    } catch (error) {
      sendErrorResponse(res, error, req.trace_id);
    }
  };
}

/**
 * Request size limitation middleware
 */
export function limitRequestSize(maxSizeBytes: number = 1024 * 1024) { // 1MB default
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    const contentLength = parseInt(req.headers['content-length'] || '0', 10);
    
    if (contentLength > maxSizeBytes) {
      const error = new ValidationError(
        `Request size ${contentLength} bytes exceeds maximum allowed size of ${maxSizeBytes} bytes`,
        { 
          content_length: contentLength, 
          max_size: maxSizeBytes 
        },
        req.trace_id
      );
      
      return sendErrorResponse(res, error, req.trace_id);
    }

    next();
  };
}

/**
 * Authentication validation middleware (placeholder for future implementation)
 */
export function validateAuthentication() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    // For now, we'll skip authentication and set a default user
    // In production, this should validate JWT tokens or API keys
    
    const authHeader = req.headers.authorization;
    const apiKey = req.headers['x-api-key'];
    
    if (!authHeader && !apiKey) {
      logger.warn('Request without authentication', {
        trace_id: req.trace_id,
        url: req.url,
        method: req.method
      });
    }

    // Set default user for now
    req.user_id = 'system-user';
    
    next();
  };
}

/**
 * Content type validation middleware
 */
export function validateContentType(allowedTypes: string[] = ['application/json']) {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'DELETE') {
      return next();
    }

    const contentType = req.headers['content-type'];
    
    if (!contentType) {
      const error = createMissingParameterError('Content-Type', 'headers', req.trace_id);
      return sendErrorResponse(res, error, req.trace_id);
    }

    const isValidContentType = allowedTypes.some(type => 
      contentType.toLowerCase().includes(type.toLowerCase())
    );

    if (!isValidContentType) {
      const error = createParameterError(
        'Content-Type',
        `one of: ${allowedTypes.join(', ')}`,
        contentType,
        req.trace_id
      );
      return sendErrorResponse(res, error, req.trace_id);
    }

    next();
  };
}

/**
 * Query parameter sanitization middleware
 */
export function sanitizeQuery() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    if (req.query) {
      // Remove potentially dangerous characters and normalize parameter names
      const sanitizedQuery: any = {};
      
      for (const [key, value] of Object.entries(req.query)) {
        // Normalize key names (remove special characters, convert to snake_case)
        const normalizedKey = key
          .replace(/[^a-zA-Z0-9_]/g, '_')
          .toLowerCase()
          .replace(/_{2,}/g, '_')
          .replace(/^_|_$/g, '');

        if (normalizedKey && value !== undefined && value !== null) {
          // Sanitize string values
          if (typeof value === 'string') {
            sanitizedQuery[normalizedKey] = value
              .trim()
              .replace(/[\x00-\x1F\x7F]/g, ''); // Remove control characters
          } else {
            sanitizedQuery[normalizedKey] = value;
          }
        }
      }

      req.query = sanitizedQuery;

      logger.debug('Query parameters sanitized', {
        trace_id: req.trace_id,
        original_keys: Object.keys(req.query),
        sanitized_keys: Object.keys(sanitizedQuery)
      });
    }

    next();
  };
}

/**
 * Error handling middleware for validation errors
 */
export function handleValidationErrors() {
  return (error: any, req: ValidatedRequest, res: Response, next: NextFunction) => {
    // Log validation error details
    logger.error('Validation error occurred', {
      trace_id: req.trace_id,
      error_name: error.name,
      error_message: error.message,
      url: req.url,
      method: req.method,
      body: req.method !== 'GET' ? req.body : undefined,
      query: req.query,
      params: req.params
    });

    sendErrorResponse(res, error, req.trace_id);
  };
}

/**
 * Request logging middleware
 */
export function logRequest() {
  return (req: ValidatedRequest, res: Response, next: NextFunction) => {
    const startTime = Date.now();
    
    // Override res.end to capture response details
    const originalEnd = res.end;
    res.end = function(chunk?: any, encoding?: any): any {
      const duration = Date.now() - startTime;
      
      logger.info('Request completed', {
        trace_id: req.trace_id,
        method: req.method,
        url: req.url,
        status_code: res.statusCode,
        duration_ms: duration,
        content_length: res.get('content-length'),
        user_agent: req.headers['user-agent']
      });

      return originalEnd.call(this, chunk, encoding);
    };

    next();
  };
}