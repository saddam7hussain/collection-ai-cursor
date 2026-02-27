// Campaign Engine V2 Type Definitions

import { Request } from 'express';

// Base types
export type UUID = string;
export type Timestamp = Date;
export type JSONValue = string | number | boolean | null | JSONObject | JSONArray;
export interface JSONObject { [key: string]: JSONValue; }
export interface JSONArray extends Array<JSONValue> { }

// Campaign Status Enums
export enum CampaignStatus {
  DRAFT = 'DRAFT',
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  FAILED = 'FAILED',
  TIMEOUT = 'TIMEOUT'
}

export enum CampaignType {
  ACQUISITION = 'ACQUISITION',
  RETENTION = 'RETENTION',
  REACTIVATION = 'REACTIVATION',
  UPSELL = 'UPSELL',
  CROSS_SELL = 'CROSS_SELL'
}

export enum CampaignPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL'
}

export enum ServiceType {
  EMAIL = 'EMAIL',
  SMS = 'SMS',
  PUSH = 'PUSH',
  WHATSAPP = 'WHATSAPP',
  API = 'API'
}

// Campaign Interfaces
export interface Campaign {
  campaign_id: UUID;
  name: string;
  description?: string;
  campaign_type: CampaignType;
  status: CampaignStatus;
  priority: CampaignPriority;
  service: ServiceType;
  created_at: Timestamp;
  updated_at: Timestamp;
  created_by: string;
  target_audience?: TargetAudience;
  configuration: CampaignConfiguration;
  metrics?: CampaignMetrics;
  scheduled_at?: Timestamp;
  started_at?: Timestamp;
  completed_at?: Timestamp;
  expires_at?: Timestamp;
}

export interface TargetAudience {
  total_count: number;
  filters: AudienceFilter[];
  segments: string[];
  exclusions?: string[];
}

export interface AudienceFilter {
  field: string;
  operator: FilterOperator;
  value: JSONValue;
}

export enum FilterOperator {
  EQUALS = 'EQUALS',
  NOT_EQUALS = 'NOT_EQUALS',
  GREATER_THAN = 'GREATER_THAN',
  LESS_THAN = 'LESS_THAN',
  CONTAINS = 'CONTAINS',
  IN = 'IN',
  NOT_IN = 'NOT_IN'
}

export interface CampaignConfiguration {
  max_send_count?: number;
  rate_limit?: RateLimit;
  retry_config?: RetryConfiguration;
  template_id?: string;
  variables?: Record<string, JSONValue>;
  delivery_settings?: DeliverySettings;
}

export interface RateLimit {
  requests_per_minute: number;
  burst_capacity?: number;
}

export interface RetryConfiguration {
  max_attempts: number;
  delay_ms: number;
  backoff_multiplier: number;
  max_delay_ms: number;
}

export interface DeliverySettings {
  batch_size: number;
  delay_between_batches_ms: number;
  max_concurrent_batches: number;
}

export interface CampaignMetrics {
  total_targeted: number;
  total_sent: number;
  total_delivered: number;
  total_failed: number;
  total_bounced: number;
  success_rate: number;
  failure_rate: number;
  last_updated: Timestamp;
}

// Request/Response Types
export interface CampaignRequest {
  name: string;
  description?: string;
  campaign_type: CampaignType;
  priority?: CampaignPriority;
  service: ServiceType;
  target_audience: TargetAudience;
  configuration: CampaignConfiguration;
  scheduled_at?: string | Timestamp;
  expires_at?: string | Timestamp;
}

export interface CampaignUpdateRequest {
  name?: string;
  description?: string;
  status?: CampaignStatus;
  priority?: CampaignPriority;
  configuration?: Partial<CampaignConfiguration>;
  scheduled_at?: string | Timestamp;
  expires_at?: string | Timestamp;
}

export interface CampaignSearchParams {
  campaign_id?: UUID;
  campaign_status?: CampaignStatus;
  campaign_type?: CampaignType;
  service?: ServiceType;
  priority?: CampaignPriority;
  created_by?: string;
  created_after?: string | Timestamp;
  created_before?: string | Timestamp;
  limit?: number;
  offset?: number;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
}

export interface CampaignResponse {
  success: boolean;
  data?: Campaign | Campaign[];
  error?: ApiError;
  pagination?: PaginationInfo;
  timestamp: Timestamp;
}

export interface PaginationInfo {
  total_count: number;
  page_size: number;
  current_page: number;
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
}

// Error Types
export interface ApiError {
  code: ErrorCode;
  message: string;
  details?: Record<string, JSONValue>;
  trace_id?: string;
}

export enum ErrorCode {
  // Validation Errors
  INVALID_REQUEST = 'INVALID_REQUEST',
  MISSING_REQUIRED_PARAMETER = 'MISSING_REQUIRED_PARAMETER',
  INVALID_PARAMETER_FORMAT = 'INVALID_PARAMETER_FORMAT',
  INVALID_PARAMETER_VALUE = 'INVALID_PARAMETER_VALUE',
  
  // Campaign Errors
  CAMPAIGN_NOT_FOUND = 'CAMPAIGN_NOT_FOUND',
  CAMPAIGN_ALREADY_EXISTS = 'CAMPAIGN_ALREADY_EXISTS',
  CAMPAIGN_STATUS_INVALID = 'CAMPAIGN_STATUS_INVALID',
  CAMPAIGN_CANNOT_BE_MODIFIED = 'CAMPAIGN_CANNOT_BE_MODIFIED',
  CAMPAIGN_EXPIRED = 'CAMPAIGN_EXPIRED',
  
  // Service Errors
  SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE',
  EXTERNAL_API_ERROR = 'EXTERNAL_API_ERROR',
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  TIMEOUT_ERROR = 'TIMEOUT_ERROR',
  
  // System Errors
  INTERNAL_SERVER_ERROR = 'INTERNAL_SERVER_ERROR',
  DATABASE_ERROR = 'DATABASE_ERROR',
  CONFIGURATION_ERROR = 'CONFIGURATION_ERROR',
  AUTHENTICATION_ERROR = 'AUTHENTICATION_ERROR',
  AUTHORIZATION_ERROR = 'AUTHORIZATION_ERROR'
}

// Execution Types
export interface CampaignExecution {
  execution_id: UUID;
  campaign_id: UUID;
  status: ExecutionStatus;
  started_at: Timestamp;
  completed_at?: Timestamp;
  progress: ExecutionProgress;
  error?: ApiError;
}

export enum ExecutionStatus {
  QUEUED = 'QUEUED',
  RUNNING = 'RUNNING',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED'
}

export interface ExecutionProgress {
  total_items: number;
  processed_items: number;
  successful_items: number;
  failed_items: number;
  progress_percentage: number;
  current_batch: number;
  total_batches: number;
  estimated_completion_time?: Timestamp;
}

// Middleware Types
export interface ValidatedRequest<TParams = any, TQuery = any, TBody = any> extends Request {
  validatedParams?: TParams;
  validatedQuery?: TQuery;
  validatedBody?: TBody;
  trace_id?: string;
  user_id?: string;
}

// Health Check Types
export interface HealthCheckResult {
  service: string;
  status: 'healthy' | 'unhealthy' | 'degraded';
  timestamp: Timestamp;
  response_time_ms: number;
  details?: Record<string, JSONValue>;
}

export interface SystemHealth {
  overall_status: 'healthy' | 'unhealthy' | 'degraded';
  services: HealthCheckResult[];
  version: string;
  uptime_ms: number;
  timestamp: Timestamp;
}

// Audit Types
export interface AuditLog {
  log_id: UUID;
  campaign_id?: UUID;
  user_id: string;
  action: AuditAction;
  resource_type: string;
  resource_id: string;
  old_values?: Record<string, JSONValue>;
  new_values?: Record<string, JSONValue>;
  timestamp: Timestamp;
  ip_address?: string;
  user_agent?: string;
}

export enum AuditAction {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
  START = 'START',
  PAUSE = 'PAUSE',
  RESUME = 'RESUME',
  STOP = 'STOP',
  VIEW = 'VIEW'
}

// Utility Types
export type PartialBy<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
export type RequiredBy<T, K extends keyof T> = T & Required<Pick<T, K>>;
export type Nullable<T> = T | null;
export type Optional<T> = T | undefined;