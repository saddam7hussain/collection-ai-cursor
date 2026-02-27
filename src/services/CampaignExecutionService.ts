import {
  Campaign,
  CampaignExecution,
  ExecutionStatus,
  ExecutionProgress,
  CampaignStatus,
  UUID,
  ServiceType
} from '@/types';
import { 
  generateExecutionId, 
  getCurrentTimestamp,
  chunk,
  delay,
  retry,
  measureAsyncExecutionTime 
} from '@/utils/helpers';
import { 
  CampaignEngineError,
  TimeoutError,
  ValidationError,
  ErrorCode 
} from '@/utils/errors';
import { logger, createCampaignLogger } from '@/utils/logger';
import { config } from '@/config';

interface ExecutionConfig {
  batchSize: number;
  delayBetweenBatches: number;
  maxConcurrentBatches: number;
  retryAttempts: number;
  retryDelay: number;
}

interface BatchResult {
  batchId: string;
  processed: number;
  successful: number;
  failed: number;
  errors: any[];
}

/**
 * Campaign Execution Service - Handles campaign execution and processing
 * Manages batch processing, retry logic, and execution monitoring
 */
export class CampaignExecutionService {
  private executions: Map<UUID, CampaignExecution> = new Map();
  private executionTimers: Map<UUID, NodeJS.Timeout> = new Map();

  /**
   * Start campaign execution
   */
  async startExecution(
    campaign: Campaign,
    traceId?: UUID
  ): Promise<CampaignExecution> {
    const executionLogger = createCampaignLogger(campaign.campaign_id, traceId);
    
    executionLogger.info('Starting campaign execution', {
      campaign_id: campaign.campaign_id,
      campaign_name: campaign.name,
      target_count: campaign.target_audience!.total_count,
      service: campaign.service
    });

    try {
      // Validate campaign is ready for execution
      this.validateExecutionReadiness(campaign, traceId);

      // Create execution record
      const executionId = generateExecutionId();
      const now = getCurrentTimestamp();

      const execution: CampaignExecution = {
        execution_id: executionId,
        campaign_id: campaign.campaign_id,
        status: ExecutionStatus.QUEUED,
        started_at: now,
        progress: {
          total_items: campaign.target_audience!.total_count,
          processed_items: 0,
          successful_items: 0,
          failed_items: 0,
          progress_percentage: 0,
          current_batch: 0,
          total_batches: this.calculateTotalBatches(
            campaign.target_audience!.total_count,
            campaign.configuration.delivery_settings?.batch_size || config.CAMPAIGN_BATCH_SIZE
          )
        }
      };

      this.executions.set(executionId, execution);

      // Start execution process asynchronously
      this.processExecution(campaign, execution, traceId)
        .catch(error => {
          executionLogger.error('Execution process failed', {
            execution_id: executionId,
            error: error.message
          });
          this.handleExecutionError(execution, error, traceId);
        });

      executionLogger.info('Campaign execution started', {
        execution_id: executionId,
        total_batches: execution.progress.total_batches
      });

      return execution;

    } catch (error) {
      executionLogger.error('Failed to start campaign execution', {
        campaign_id: campaign.campaign_id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get execution status
   */
  async getExecution(executionId: UUID, traceId?: UUID): Promise<CampaignExecution> {
    const execution = this.executions.get(executionId);
    
    if (!execution) {
      throw new CampaignEngineError(
        ErrorCode.CAMPAIGN_NOT_FOUND,
        `Execution with ID ${executionId} not found`,
        404,
        { execution_id: executionId },
        traceId
      );
    }

    return execution;
  }

  /**
   * Pause execution
   */
  async pauseExecution(executionId: UUID, traceId?: UUID): Promise<void> {
    const executionLogger = logger.child({ execution_id: executionId, trace_id: traceId });
    
    const execution = await this.getExecution(executionId, traceId);

    if (execution.status !== ExecutionStatus.RUNNING) {
      throw new ValidationError(
        `Cannot pause execution in ${execution.status} status`,
        { current_status: execution.status },
        traceId
      );
    }

    execution.status = ExecutionStatus.PAUSED;
    
    // Clear any timers
    const timer = this.executionTimers.get(executionId);
    if (timer) {
      clearTimeout(timer);
      this.executionTimers.delete(executionId);
    }

    executionLogger.info('Execution paused', {
      execution_id: executionId,
      progress_percentage: execution.progress.progress_percentage
    });
  }

  /**
   * Resume execution
   */
  async resumeExecution(executionId: UUID, campaign: Campaign, traceId?: UUID): Promise<void> {
    const executionLogger = logger.child({ execution_id: executionId, trace_id: traceId });
    
    const execution = await this.getExecution(executionId, traceId);

    if (execution.status !== ExecutionStatus.PAUSED) {
      throw new ValidationError(
        `Cannot resume execution in ${execution.status} status`,
        { current_status: execution.status },
        traceId
      );
    }

    execution.status = ExecutionStatus.RUNNING;

    // Resume execution from where it left off
    this.processExecution(campaign, execution, traceId)
      .catch(error => {
        executionLogger.error('Failed to resume execution', {
          execution_id: executionId,
          error: error.message
        });
        this.handleExecutionError(execution, error, traceId);
      });

    executionLogger.info('Execution resumed', {
      execution_id: executionId,
      progress_percentage: execution.progress.progress_percentage
    });
  }

  /**
   * Cancel execution
   */
  async cancelExecution(executionId: UUID, traceId?: UUID): Promise<void> {
    const executionLogger = logger.child({ execution_id: executionId, trace_id: traceId });
    
    const execution = await this.getExecution(executionId, traceId);

    if ([ExecutionStatus.COMPLETED, ExecutionStatus.CANCELLED].includes(execution.status)) {
      throw new ValidationError(
        `Cannot cancel execution in ${execution.status} status`,
        { current_status: execution.status },
        traceId
      );
    }

    execution.status = ExecutionStatus.CANCELLED;
    execution.completed_at = getCurrentTimestamp();
    
    // Clear any timers
    const timer = this.executionTimers.get(executionId);
    if (timer) {
      clearTimeout(timer);
      this.executionTimers.delete(executionId);
    }

    executionLogger.info('Execution cancelled', {
      execution_id: executionId,
      final_progress: execution.progress.progress_percentage
    });
  }

  /**
   * Main execution processing logic
   */
  private async processExecution(
    campaign: Campaign,
    execution: CampaignExecution,
    traceId?: UUID
  ): Promise<void> {
    const executionLogger = createCampaignLogger(campaign.campaign_id, traceId);
    
    try {
      execution.status = ExecutionStatus.RUNNING;
      
      const config = this.getExecutionConfig(campaign);
      
      // Generate target audience items (mock for now)
      const targetItems = this.generateTargetItems(campaign);
      
      // Process in batches
      const batches = chunk(targetItems, config.batchSize);
      
      for (let i = execution.progress.current_batch; i < batches.length; i++) {
        // Check if execution was paused or cancelled
        if (execution.status !== ExecutionStatus.RUNNING) {
          executionLogger.info('Execution stopped', {
            execution_id: execution.execution_id,
            status: execution.status,
            batch: i + 1,
            total_batches: batches.length
          });
          return;
        }

        const batch = batches[i];
        execution.progress.current_batch = i + 1;

        executionLogger.debug('Processing batch', {
          execution_id: execution.execution_id,
          batch_number: i + 1,
          batch_size: batch.length,
          total_batches: batches.length
        });

        // Process batch with retry logic
        const batchResult = await retry(
          () => this.processBatch(batch, campaign, execution, traceId),
          config.retryAttempts,
          config.retryDelay
        );

        // Update progress
        execution.progress.processed_items += batchResult.processed;
        execution.progress.successful_items += batchResult.successful;
        execution.progress.failed_items += batchResult.failed;
        execution.progress.progress_percentage = Math.round(
          (execution.progress.processed_items / execution.progress.total_items) * 100
        );

        // Update estimated completion time
        if (execution.progress.processed_items > 0) {
          const elapsedMs = Date.now() - execution.started_at.getTime();
          const avgTimePerItem = elapsedMs / execution.progress.processed_items;
          const remainingItems = execution.progress.total_items - execution.progress.processed_items;
          const estimatedRemainingMs = remainingItems * avgTimePerItem;
          
          execution.progress.estimated_completion_time = 
            new Date(Date.now() + estimatedRemainingMs);
        }

        executionLogger.info('Batch processed', {
          execution_id: execution.execution_id,
          batch_number: i + 1,
          processed: batchResult.processed,
          successful: batchResult.successful,
          failed: batchResult.failed,
          progress_percentage: execution.progress.progress_percentage
        });

        // Delay between batches if configured
        if (config.delayBetweenBatches > 0 && i < batches.length - 1) {
          await delay(config.delayBetweenBatches);
        }
      }

      // Execution completed successfully
      execution.status = ExecutionStatus.COMPLETED;
      execution.completed_at = getCurrentTimestamp();

      executionLogger.info('Execution completed successfully', {
        execution_id: execution.execution_id,
        total_processed: execution.progress.processed_items,
        successful: execution.progress.successful_items,
        failed: execution.progress.failed_items,
        success_rate: `${Math.round((execution.progress.successful_items / execution.progress.processed_items) * 100)}%`
      });

    } catch (error) {
      this.handleExecutionError(execution, error, traceId);
      throw error;
    }
  }

  /**
   * Process a single batch of items
   */
  private async processBatch(
    batch: any[],
    campaign: Campaign,
    execution: CampaignExecution,
    traceId?: UUID
  ): Promise<BatchResult> {
    const batchId = `${execution.execution_id}-${execution.progress.current_batch}`;
    const batchLogger = logger.child({ 
      batch_id: batchId, 
      campaign_id: campaign.campaign_id, 
      trace_id: traceId 
    });

    const { result, durationMs } = await measureAsyncExecutionTime(async () => {
      const results = await Promise.allSettled(
        batch.map(item => this.processItem(item, campaign, traceId))
      );

      const successful = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;
      const errors = results
        .filter(r => r.status === 'rejected')
        .map(r => (r as PromiseRejectedResult).reason);

      return {
        batchId,
        processed: batch.length,
        successful,
        failed,
        errors
      };
    });

    batchLogger.info('Batch processing completed', {
      ...result,
      duration_ms: durationMs
    });

    return result;
  }

  /**
   * Process a single item (mock implementation)
   */
  private async processItem(item: any, campaign: Campaign, traceId?: UUID): Promise<void> {
    // Mock processing based on service type
    const processingTime = this.getProcessingTime(campaign.service);
    
    await delay(processingTime);
    
    // Simulate random failures (5% failure rate)
    if (Math.random() < 0.05) {
      throw new Error(`Processing failed for item ${item.id}: Simulated service error`);
    }
    
    // Success - item processed
  }

  /**
   * Handle execution errors
   */
  private handleExecutionError(
    execution: CampaignExecution,
    error: any,
    traceId?: UUID
  ): void {
    execution.status = ExecutionStatus.FAILED;
    execution.completed_at = getCurrentTimestamp();
    execution.error = {
      code: error.code || ErrorCode.INTERNAL_SERVER_ERROR,
      message: error.message || 'Execution failed',
      details: { original_error: error.name },
      trace_id: traceId
    };

    logger.error('Execution failed', {
      execution_id: execution.execution_id,
      campaign_id: execution.campaign_id,
      error: error.message,
      progress: execution.progress.progress_percentage
    });
  }

  /**
   * Validate campaign is ready for execution
   */
  private validateExecutionReadiness(campaign: Campaign, traceId?: UUID): void {
    if (campaign.status !== CampaignStatus.ACTIVE) {
      throw new ValidationError(
        `Campaign must be in ACTIVE status to execute. Current status: ${campaign.status}`,
        { current_status: campaign.status },
        traceId
      );
    }

    if (campaign.expires_at && new Date() > campaign.expires_at) {
      throw new ValidationError(
        'Cannot execute expired campaign',
        { expires_at: campaign.expires_at },
        traceId
      );
    }

    if (campaign.target_audience!.total_count === 0) {
      throw new ValidationError(
        'Cannot execute campaign with empty target audience',
        { target_count: campaign.target_audience!.total_count },
        traceId
      );
    }
  }

  /**
   * Get execution configuration from campaign settings
   */
  private getExecutionConfig(campaign: Campaign): ExecutionConfig {
    const deliverySettings = campaign.configuration.delivery_settings;
    const retryConfig = campaign.configuration.retry_config;

    return {
      batchSize: deliverySettings?.batch_size || config.CAMPAIGN_BATCH_SIZE,
      delayBetweenBatches: deliverySettings?.delay_between_batches_ms || 1000,
      maxConcurrentBatches: deliverySettings?.max_concurrent_batches || 3,
      retryAttempts: retryConfig?.max_attempts || config.CAMPAIGN_MAX_RETRY_ATTEMPTS,
      retryDelay: retryConfig?.delay_ms || config.CAMPAIGN_RETRY_DELAY_MS
    };
  }

  /**
   * Calculate total batches needed
   */
  private calculateTotalBatches(totalItems: number, batchSize: number): number {
    return Math.ceil(totalItems / batchSize);
  }

  /**
   * Generate mock target items for processing
   */
  private generateTargetItems(campaign: Campaign): any[] {
    const items = [];
    
    for (let i = 0; i < campaign.target_audience!.total_count; i++) {
      items.push({
        id: `item_${i + 1}`,
        campaign_id: campaign.campaign_id,
        service_type: campaign.service,
        target_data: {
          // Mock target data based on service type
          ...(campaign.service === ServiceType.EMAIL && { 
            email: `user${i + 1}@example.com`,
            name: `User ${i + 1}`
          }),
          ...(campaign.service === ServiceType.SMS && { 
            phone: `+1234567890${i.toString().padStart(2, '0')}`,
            name: `User ${i + 1}`
          }),
          ...(campaign.service === ServiceType.PUSH && { 
            device_token: `device_token_${i + 1}`,
            user_id: `user_${i + 1}`
          })
        }
      });
    }
    
    return items;
  }

  /**
   * Get processing time based on service type (mock)
   */
  private getProcessingTime(service: ServiceType): number {
    switch (service) {
      case ServiceType.EMAIL: return Math.random() * 200 + 100; // 100-300ms
      case ServiceType.SMS: return Math.random() * 150 + 50;    // 50-200ms
      case ServiceType.PUSH: return Math.random() * 100 + 25;   // 25-125ms
      case ServiceType.WHATSAPP: return Math.random() * 250 + 150; // 150-400ms
      case ServiceType.API: return Math.random() * 500 + 100;   // 100-600ms
      default: return 100;
    }
  }

  /**
   * Get all executions for monitoring
   */
  async getAllExecutions(): Promise<CampaignExecution[]> {
    return Array.from(this.executions.values());
  }

  /**
   * Get active executions
   */
  async getActiveExecutions(): Promise<CampaignExecution[]> {
    return Array.from(this.executions.values())
      .filter(e => [ExecutionStatus.QUEUED, ExecutionStatus.RUNNING].includes(e.status));
  }

  /**
   * Cleanup completed executions (for memory management)
   */
  async cleanupCompletedExecutions(olderThanHours: number = 24): Promise<number> {
    const cutoffTime = new Date(Date.now() - olderThanHours * 60 * 60 * 1000);
    let cleanedCount = 0;

    for (const [executionId, execution] of this.executions.entries()) {
      if (
        [ExecutionStatus.COMPLETED, ExecutionStatus.FAILED, ExecutionStatus.CANCELLED].includes(execution.status) &&
        execution.completed_at &&
        execution.completed_at < cutoffTime
      ) {
        this.executions.delete(executionId);
        
        // Clear any remaining timers
        const timer = this.executionTimers.get(executionId);
        if (timer) {
          clearTimeout(timer);
          this.executionTimers.delete(executionId);
        }
        
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      logger.info('Cleaned up completed executions', {
        cleaned_count: cleanedCount,
        cutoff_time: cutoffTime
      });
    }

    return cleanedCount;
  }
}