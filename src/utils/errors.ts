import { Response } from 'express';
import { ApiError, ErrorCode, UUID } from '@/types';
import { logger } from './logger';

// Re-export ErrorCode for convenience
export { ErrorCode };

// Base error class for Campaign Engine V2
export class CampaignEngineError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, any>;
  public readonly traceId?: UUID;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode: number = 500,
    details?: Record<string, any>,
    traceId?: UUID
  ) {
    super(message);
    this.name = 'CampaignEngineError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.traceId = traceId;

    // Ensure the stack trace is captured properly
    Error.captureStackTrace(this, CampaignEngineError);
  }
}

// Specific error classes
export class ValidationError extends CampaignEngineError {
  constructor(message: string, details?: Record<string, any>, traceId?: UUID) {
    super(ErrorCode.INVALID_REQUEST, message, 400, details, traceId);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends CampaignEngineError {
  constructor(resource: string, identifier?: string, traceId?: UUID) {
    const message = identifier
      ? `${resource} with identifier '${identifier}' not found`
      : `${resource} not found`;
    super(ErrorCode.CAMPAIGN_NOT_FOUND, message, 404, { resource, identifier }, traceId);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends CampaignEngineError {
  constructor(message: string, details?: Record<string, any>, traceId?: UUID) {
    super(ErrorCode.CAMPAIGN_ALREADY_EXISTS, message, 409, details, traceId);
    this.name = 'ConflictError';
  }
}

export class UnauthorizedError extends CampaignEngineError {
  constructor(message: string = 'Unauthorized access', traceId?: UUID) {
    super(ErrorCode.AUTHENTICATION_ERROR, message, 401, undefined, traceId);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends CampaignEngineError {
  constructor(message: string = 'Access forbidden', traceId?: UUID) {
    super(ErrorCode.AUTHORIZATION_ERROR, message, 403, undefined, traceId);
    this.name = 'ForbiddenError';
  }
}

export class RateLimitError extends CampaignEngineError {
  constructor(message: string = 'Rate limit exceeded', retryAfter?: number, traceId?: UUID) {
    super(ErrorCode.RATE_LIMIT_EXCEEDED, message, 429, { retry_after: retryAfter }, traceId);
    this.name = 'RateLimitError';
  }
}

export class ExternalApiError extends CampaignEngineError {
  constructor(
    service: string,
    message: string,
    statusCode?: number,
    details?: Record<string, any>,
    traceId?: UUID
  ) {
    super(
      ErrorCode.EXTERNAL_API_ERROR,
      `External API error from ${service}: ${message}`,
      statusCode || 502,
      { service, ...details },
      traceId
    );
    this.name = 'ExternalApiError';
  }
}

export class TimeoutError extends CampaignEngineError {
  constructor(operation: string, timeoutMs: number, traceId?: UUID) {
    super(
      ErrorCode.TIMEOUT_ERROR,
      `Operation '${operation}' timed out after ${timeoutMs}ms`,
      408,
      { operation, timeout_ms: timeoutMs },
      traceId
    );
    this.name = 'TimeoutError';
  }
}

export class ConfigurationError extends CampaignEngineError {
  constructor(message: string, details?: Record<string, any>, traceId?: UUID) {
    super(ErrorCode.CONFIGURATION_ERROR, message, 500, details, traceId);
    this.name = 'ConfigurationError';
  }
}

// Error factory functions
export function createValidationError(
  field: string,
  value: any,
  reason: string,
  traceId?: UUID
): ValidationError {
  return new ValidationError(
    `Validation failed for field '${field}': ${reason}`,
    { field, value, reason },
    traceId
  );
}

export function createParameterError(
  parameter: string,
  expectedType: string,
  actualValue: any,
  traceId?: UUID
): ValidationError {
  return new ValidationError(
    `Invalid parameter '${parameter}': expected ${expectedType}, got ${typeof actualValue}`,
    { parameter, expected_type: expectedType, actual_type: typeof actualValue, actual_value: actualValue },
    traceId
  );
}

export function createMissingParameterError(
  parameter: string,
  location: 'query' | 'body' | 'params' | 'headers',
  traceId?: UUID
): ValidationError {
  return new ValidationError(
    `Missing required parameter '${parameter}' in ${location}`,
    { parameter, location },
    traceId
  );
}

// Error response formatter
export function formatApiError(error: any, traceId?: UUID): ApiError {
  if (error instanceof CampaignEngineError) {
    return {
      code: error.code,
      message: error.message,
      details: error.details,
      trace_id: error.traceId || traceId
    };
  }

  // Handle known error types
  if (error.name === 'ValidationError' || error.name === 'ZodError') {
    return {
      code: ErrorCode.INVALID_REQUEST,
      message: error.message,
      details: error.details || error.errors,
      trace_id: traceId
    };
  }

  if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
    return {
      code: ErrorCode.SERVICE_UNAVAILABLE,
      message: 'External service unavailable',
      details: { error_code: error.code },
      trace_id: traceId
    };
  }

  if (error.code === 'ETIMEDOUT' || error.name === 'TimeoutError') {
    return {
      code: ErrorCode.TIMEOUT_ERROR,
      message: 'Request timeout',
      details: { timeout: true },
      trace_id: traceId
    };
  }

  // Default to internal server error
  return {
    code: ErrorCode.INTERNAL_SERVER_ERROR,
    message: 'An internal server error occurred',
    details: { original_error: error.message },
    trace_id: traceId
  };
}

// Error response sender
export function sendErrorResponse(
  res: Response,
  error: any,
  traceId?: UUID
): void {
  const apiError = formatApiError(error, traceId);
  
  // Determine status code
  let statusCode = 500;
  if (error instanceof CampaignEngineError) {
    statusCode = error.statusCode;
  } else if (error.statusCode || error.status) {
    statusCode = error.statusCode || error.status;
  }

  // Log the error
  logger.error(`API Error Response: ${apiError.message}`, {
    error_code: apiError.code,
    status_code: statusCode,
    trace_id: traceId,
    details: apiError.details,
    stack: error.stack
  });

  // Send response
  res.status(statusCode).json({
    success: false,
    error: apiError,
    timestamp: new Date().toISOString()
  });
}

// Error handler middleware factory
export function createErrorHandler() {
  return (error: any, req: any, res: Response, next: any) => {
    const traceId = req.trace_id || req.headers['x-trace-id'];
    sendErrorResponse(res, error, traceId);
  };
}

// Async error wrapper
export function asyncHandler(fn: Function) {
  return (req: any, res: Response, next: any) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// Validation helper functions
export function validateRequired<T>(
  value: T,
  fieldName: string,
  traceId?: UUID
): NonNullable<T> {
  if (value === null || value === undefined || value === '') {
    throw createMissingParameterError(fieldName, 'body', traceId);
  }
  return value as NonNullable<T>;
}

export function validateType<T>(
  value: any,
  expectedType: string,
  fieldName: string,
  traceId?: UUID
): T {
  const actualType = typeof value;
  if (actualType !== expectedType) {
    throw createParameterError(fieldName, expectedType, value, traceId);
  }
  return value as T;
}

export function validateEnum<T extends Record<string, string>>(
  value: string,
  enumObject: T,
  fieldName: string,
  traceId?: UUID
): T[keyof T] {
  const validValues = Object.values(enumObject);
  if (!validValues.includes(value as T[keyof T])) {
    throw createValidationError(
      fieldName,
      value,
      `Must be one of: ${validValues.join(', ')}`,
      traceId
    );
  }
  return value as T[keyof T];
}

export function validateUUID(
  value: string,
  fieldName: string,
  traceId?: UUID
): UUID {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(value)) {
    throw createValidationError(
      fieldName,
      value,
      'Must be a valid UUID',
      traceId
    );
  }
  return value as UUID;
}

export function validatePositiveInteger(
  value: number,
  fieldName: string,
  traceId?: UUID
): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw createValidationError(
      fieldName,
      value,
      'Must be a positive integer',
      traceId
    );
  }
  return value;
}

export function validateDateString(
  value: string,
  fieldName: string,
  traceId?: UUID
): Date {
  const date = new Date(value);
  if (isNaN(date.getTime())) {
    throw createValidationError(
      fieldName,
      value,
      'Must be a valid ISO date string',
      traceId
    );
  }
  return date;
}

// Error reporting helper
export function reportError(
  error: Error,
  context: string,
  metadata?: Record<string, any>
): void {
  logger.error(`Error reported: ${error.message}`, {
    context,
    error_name: error.name,
    error_stack: error.stack,
    metadata
  });

  // Here you could integrate with external error reporting services
  // like Sentry, Bugsnag, or custom monitoring systems
}