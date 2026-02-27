import Joi from 'joi';
import { 
  CampaignStatus, 
  CampaignType, 
  CampaignPriority, 
  ServiceType,
  FilterOperator,
  UUID 
} from '@/types';
import { ValidationError } from './errors';

// Custom Joi extensions
const joiUUID = Joi.string().uuid({ version: 'uuidv4' });
const joiTimestamp = Joi.alternatives().try(
  Joi.date(),
  Joi.string().isoDate()
);

// Base validation schemas
export const campaignSearchSchema = Joi.object({
  campaign_id: joiUUID.optional(),
  campaign_status: Joi.string().valid(...Object.values(CampaignStatus)).optional(),
  campaign_type: Joi.string().valid(...Object.values(CampaignType)).optional(),
  service: Joi.string().valid(...Object.values(ServiceType)).optional(),
  priority: Joi.string().valid(...Object.values(CampaignPriority)).optional(),
  created_by: Joi.string().min(1).max(100).optional(),
  created_after: joiTimestamp.optional(),
  created_before: joiTimestamp.optional(),
  limit: Joi.number().integer().min(1).max(100).default(20),
  offset: Joi.number().integer().min(0).default(0),
  sort_by: Joi.string().valid('created_at', 'updated_at', 'name', 'status', 'priority').default('created_at'),
  sort_order: Joi.string().valid('asc', 'desc').default('desc')
});

export const audienceFilterSchema = Joi.object({
  field: Joi.string().min(1).max(50).required(),
  operator: Joi.string().valid(...Object.values(FilterOperator)).required(),
  value: Joi.alternatives().try(
    Joi.string(),
    Joi.number(),
    Joi.boolean(),
    Joi.array().items(Joi.alternatives().try(Joi.string(), Joi.number()))
  ).required()
});

export const targetAudienceSchema = Joi.object({
  total_count: Joi.number().integer().min(1).required(),
  filters: Joi.array().items(audienceFilterSchema).min(1).required(),
  segments: Joi.array().items(Joi.string().min(1).max(50)).default([]),
  exclusions: Joi.array().items(Joi.string().min(1).max(50)).optional()
});

export const rateLimitSchema = Joi.object({
  requests_per_minute: Joi.number().integer().min(1).max(10000).required(),
  burst_capacity: Joi.number().integer().min(1).optional()
});

export const retryConfigSchema = Joi.object({
  max_attempts: Joi.number().integer().min(1).max(10).default(3),
  delay_ms: Joi.number().integer().min(1000).max(300000).default(5000),
  backoff_multiplier: Joi.number().min(1).max(10).default(2),
  max_delay_ms: Joi.number().integer().min(1000).max(3600000).default(300000)
});

export const deliverySettingsSchema = Joi.object({
  batch_size: Joi.number().integer().min(1).max(1000).default(100),
  delay_between_batches_ms: Joi.number().integer().min(0).max(60000).default(1000),
  max_concurrent_batches: Joi.number().integer().min(1).max(10).default(3)
});

export const campaignConfigSchema = Joi.object({
  max_send_count: Joi.number().integer().min(1).optional(),
  rate_limit: rateLimitSchema.optional(),
  retry_config: retryConfigSchema.optional(),
  template_id: Joi.string().min(1).max(100).optional(),
  variables: Joi.object().pattern(Joi.string(), Joi.any()).optional(),
  delivery_settings: deliverySettingsSchema.optional()
});

export const campaignCreateSchema = Joi.object({
  name: Joi.string().min(1).max(200).required(),
  description: Joi.string().max(1000).optional(),
  campaign_type: Joi.string().valid(...Object.values(CampaignType)).required(),
  priority: Joi.string().valid(...Object.values(CampaignPriority)).default(CampaignPriority.MEDIUM),
  service: Joi.string().valid(...Object.values(ServiceType)).required(),
  target_audience: targetAudienceSchema.required(),
  configuration: campaignConfigSchema.required(),
  scheduled_at: joiTimestamp.optional(),
  expires_at: joiTimestamp.optional()
});

export const campaignUpdateSchema = Joi.object({
  name: Joi.string().min(1).max(200).optional(),
  description: Joi.string().max(1000).optional(),
  status: Joi.string().valid(...Object.values(CampaignStatus)).optional(),
  priority: Joi.string().valid(...Object.values(CampaignPriority)).optional(),
  configuration: campaignConfigSchema.optional(),
  scheduled_at: joiTimestamp.optional(),
  expires_at: joiTimestamp.optional()
});

export const campaignIdSchema = Joi.object({
  campaignId: joiUUID.required()
});

// Validation helper functions
export function validateSchema<T>(
  schema: Joi.Schema,
  data: any,
  traceId?: UUID
): T {
  const { error, value } = schema.validate(data, {
    abortEarly: false,
    stripUnknown: true,
    convert: true
  });

  if (error) {
    const details = error.details.map(detail => ({
      field: detail.path.join('.'),
      message: detail.message,
      value: detail.context?.value
    }));

    throw new ValidationError(
      `Validation failed: ${error.details.map(d => d.message).join(', ')}`,
      { validation_errors: details },
      traceId
    );
  }

  return value as T;
}

export function validateCampaignSearch(data: any, traceId?: UUID) {
  return validateSchema(campaignSearchSchema, data, traceId);
}

export function validateCampaignCreate(data: any, traceId?: UUID) {
  return validateSchema(campaignCreateSchema, data, traceId);
}

export function validateCampaignUpdate(data: any, traceId?: UUID) {
  return validateSchema(campaignUpdateSchema, data, traceId);
}

export function validateCampaignId(data: any, traceId?: UUID) {
  return validateSchema(campaignIdSchema, data, traceId);
}

// Parameter extraction and validation
export function extractAndValidateSearchParams(query: any, traceId?: UUID) {
  // Handle common parameter extraction issues mentioned in the error report
  const searchParams = {
    campaign_id: query.campaign_id || query.campaignId || query.id,
    campaign_status: query.campaign_status || query.campaignStatus || query.status,
    service: query.service || query.serviceType,
    campaign_type: query.campaign_type || query.campaignType || query.type,
    priority: query.priority,
    created_by: query.created_by || query.createdBy || query.user_id || query.userId,
    created_after: query.created_after || query.createdAfter || query.from_date || query.fromDate,
    created_before: query.created_before || query.createdBefore || query.to_date || query.toDate,
    limit: query.limit ? parseInt(query.limit, 10) : undefined,
    offset: query.offset ? parseInt(query.offset, 10) : undefined,
    sort_by: query.sort_by || query.sortBy || query.orderBy,
    sort_order: query.sort_order || query.sortOrder || query.order
  };

  // Remove undefined values
  const cleanedParams = Object.fromEntries(
    Object.entries(searchParams).filter(([_, value]) => value !== undefined)
  );

  return validateCampaignSearch(cleanedParams, traceId);
}

// Business logic validation
export function validateCampaignDates(
  scheduledAt?: Date | string,
  expiresAt?: Date | string,
  traceId?: UUID
): void {
  if (scheduledAt && expiresAt) {
    const scheduled = new Date(scheduledAt);
    const expires = new Date(expiresAt);
    
    if (expires <= scheduled) {
      throw new ValidationError(
        'Campaign expiry date must be after scheduled date',
        { scheduled_at: scheduled, expires_at: expires },
        traceId
      );
    }
  }

  if (scheduledAt) {
    const scheduled = new Date(scheduledAt);
    const now = new Date();
    
    // Allow scheduling up to 1 year in the future
    const maxFutureDate = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
    
    if (scheduled > maxFutureDate) {
      throw new ValidationError(
        'Campaign cannot be scheduled more than 1 year in the future',
        { scheduled_at: scheduled, max_date: maxFutureDate },
        traceId
      );
    }
  }
}

export function validateCampaignStatusTransition(
  currentStatus: CampaignStatus,
  newStatus: CampaignStatus,
  traceId?: UUID
): void {
  const validTransitions: Record<CampaignStatus, CampaignStatus[]> = {
    [CampaignStatus.DRAFT]: [CampaignStatus.PENDING, CampaignStatus.CANCELLED],
    [CampaignStatus.PENDING]: [CampaignStatus.ACTIVE, CampaignStatus.CANCELLED],
    [CampaignStatus.ACTIVE]: [CampaignStatus.PAUSED, CampaignStatus.COMPLETED, CampaignStatus.CANCELLED],
    [CampaignStatus.PAUSED]: [CampaignStatus.ACTIVE, CampaignStatus.CANCELLED],
    [CampaignStatus.COMPLETED]: [],
    [CampaignStatus.CANCELLED]: [],
    [CampaignStatus.FAILED]: [CampaignStatus.PENDING, CampaignStatus.CANCELLED],
    [CampaignStatus.TIMEOUT]: [CampaignStatus.PENDING, CampaignStatus.CANCELLED]
  };

  const allowedTransitions = validTransitions[currentStatus] || [];
  
  if (!allowedTransitions.includes(newStatus)) {
    throw new ValidationError(
      `Invalid status transition from ${currentStatus} to ${newStatus}`,
      {
        current_status: currentStatus,
        new_status: newStatus,
        allowed_transitions: allowedTransitions
      },
      traceId
    );
  }
}

export function validateAudienceSize(
  totalCount: number,
  maxAllowed: number = 1000000,
  traceId?: UUID
): void {
  if (totalCount > maxAllowed) {
    throw new ValidationError(
      `Audience size exceeds maximum allowed limit`,
      { total_count: totalCount, max_allowed: maxAllowed },
      traceId
    );
  }
}

// Sanitization helpers
export function sanitizeString(str: string, maxLength: number = 1000): string {
  return str
    .trim()
    .substring(0, maxLength)
    .replace(/[\x00-\x1F\x7F]/g, ''); // Remove control characters
}

export function sanitizeCampaignName(name: string): string {
  return sanitizeString(name, 200)
    .replace(/[^\w\s\-_().,]/g, '') // Allow only safe characters
    .trim();
}

export function sanitizeDescription(description: string): string {
  return sanitizeString(description, 1000);
}