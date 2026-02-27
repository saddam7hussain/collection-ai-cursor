export interface LoanApplication {
  applicationId: string;
  loanBookId?: string;
  customerId: string;
  productType: string;
  lenderType: string;
  subLender: string;
  amount: number;
  status: ApplicationStatus;
  createdAt: Date;
  updatedAt: Date;
  lmsData?: LMSApplicationData;
  cmData?: CMApplicationData;
}

export interface LMSApplicationData {
  applicationId: string;
  loanBookId: string;
  productCode: string;
  lenderCode: string;
  isActive: boolean;
  delinquencyData?: DelinquencyInfo;
  lastSyncedAt: Date;
}

export interface CMApplicationData {
  applicationId: string;
  loanBookId?: string;
  allocationStatus: AllocationStatus;
  campaigns: CampaignInfo[];
  lastSyncedAt: Date;
  syncErrors?: string[];
}

export interface DelinquencyInfo {
  isDelinquent: boolean;
  delinquencyAmount: number;
  delinquencyDays: number;
  lastUpdated: Date;
}

export interface CampaignInfo {
  campaignId: string;
  status: CampaignStatus;
  createdAt: Date;
  updatedAt: Date;
  errorMessage?: string;
  retryCount?: number;
}

export interface AllocationRequest {
  applicationIds: string[];
  campaignId: string;
  requestedBy: string;
  priority: AllocationPriority;
  metadata?: Record<string, any>;
}

export interface AllocationResult {
  applicationId: string;
  success: boolean;
  loanBookId?: string;
  errorCode?: string;
  errorMessage?: string;
  campaignId: string;
  processedAt: Date;
}

export interface SyncResult {
  applicationId: string;
  lmsFound: boolean;
  cmFound: boolean;
  loanBookIdMatches: boolean;
  syncRequired: boolean;
  syncPerformed: boolean;
  syncErrors?: string[];
}

// Enums
export enum ApplicationStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  DISBURSED = 'DISBURSED'
}

export enum AllocationStatus {
  NOT_ALLOCATED = 'NOT_ALLOCATED',
  PENDING_ALLOCATION = 'PENDING_ALLOCATION',
  ALLOCATED = 'ALLOCATED',
  ALLOCATION_FAILED = 'ALLOCATION_FAILED'
}

export enum CampaignStatus {
  INITIATED = 'INITIATED',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  TIMEOUT = 'TIMEOUT'
}

export enum AllocationPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL'
}

// API Response Types
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  timestamp: Date;
}

export interface LMSApiResponse {
  status: string;
  data: any;
  message?: string;
}

export interface CMApiResponse {
  success: boolean;
  payload: any;
  errors?: string[];
}

// Configuration Types
export interface RetryConfig {
  maxAttempts: number;
  delayMs: number;
  backoffMultiplier?: number;
}

export interface ProcessingConfig {
  batchSize: number;
  concurrency: number;
  timeoutMs: number;
}