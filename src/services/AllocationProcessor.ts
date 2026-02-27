import { AllocationRequest, AllocationResult, AllocationPriority, CampaignStatus } from '../types';
import { LoanBookService } from './LoanBookService';
import { CMApiClient } from './CMApiClient';
import { LMSApiClient } from './LMSApiClient';
import { config } from '../config';
import logger from '../utils/logger';

export class AllocationProcessor {
  private loanBookService: LoanBookService;
  private cmClient: CMApiClient;
  private lmsClient: LMSApiClient;

  constructor(loanBookService: LoanBookService, cmClient: CMApiClient, lmsClient: LMSApiClient) {
    this.loanBookService = loanBookService;
    this.cmClient = cmClient;
    this.lmsClient = lmsClient;
  }

  /**
   * Processes allocation requests with comprehensive error handling
   */
  async processAllocation(request: AllocationRequest): Promise<{
    success: boolean;
    results: AllocationResult[];
    summary: {
      total: number;
      successful: number;
      failed: number;
      errors: Array<{ type: string; count: number }>;
    };
  }> {
    logger.info(`Starting allocation process for campaign: ${request.campaignId}`, {
      applicationCount: request.applicationIds.length,
      priority: request.priority,
      requestedBy: request.requestedBy
    });

    const results: AllocationResult[] = [];
    const errorCounts = new Map<string, number>();

    // Update campaign status to processing
    await this.cmClient.updateCampaignStatus(request.campaignId, CampaignStatus.PROCESSING);

    try {
      // Process applications in batches
      const batchSize = config.allocation.batchProcessingSize;
      const batches = this.createBatches(request.applicationIds, batchSize);

      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        logger.info(`Processing batch ${i + 1}/${batches.length} with ${batch.length} applications`);

        const batchResults = await this.processBatch(batch, request.campaignId);
        results.push(...batchResults);

        // Count errors
        batchResults.forEach(result => {
          if (!result.success && result.errorCode) {
            const count = errorCounts.get(result.errorCode) || 0;
            errorCounts.set(result.errorCode, count + 1);
          }
        });

        // Small delay between batches to avoid overwhelming the APIs
        if (i < batches.length - 1) {
          await this.delay(1000);
        }
      }

      const summary = {
        total: results.length,
        successful: results.filter(r => r.success).length,
        failed: results.filter(r => !r.success).length,
        errors: Array.from(errorCounts.entries()).map(([type, count]) => ({ type, count }))
      };

      logger.info(`Allocation process completed for campaign: ${request.campaignId}`, summary);

      // Update campaign status based on results
      const success = summary.successful > 0;
      const finalStatus = success && summary.failed === 0 
        ? CampaignStatus.COMPLETED 
        : success 
        ? CampaignStatus.COMPLETED // Partial success still counts as completed
        : CampaignStatus.FAILED;

      await this.cmClient.updateCampaignStatus(
        request.campaignId, 
        finalStatus,
        summary.failed > 0 ? `${summary.failed} applications failed allocation` : undefined
      );

      return {
        success: summary.successful > 0,
        results,
        summary
      };

    } catch (error) {
      logger.error(`Critical error during allocation process for campaign ${request.campaignId}:`, error);
      
      // Update campaign status to failed
      await this.cmClient.updateCampaignStatus(
        request.campaignId, 
        CampaignStatus.FAILED,
        `Critical processing error: ${error instanceof Error ? error.message : 'Unknown error'}`
      );

      // Create failed results for any unprocessed applications
      const unprocessedApps = request.applicationIds.filter(
        appId => !results.find(r => r.applicationId === appId)
      );

      unprocessedApps.forEach(appId => {
        results.push({
          applicationId: appId,
          success: false,
          errorCode: 'PROCESSING_ERROR',
          errorMessage: 'Critical processing error occurred',
          campaignId: request.campaignId,
          processedAt: new Date()
        });
      });

      return {
        success: false,
        results,
        summary: {
          total: results.length,
          successful: results.filter(r => r.success).length,
          failed: results.filter(r => !r.success).length,
          errors: [{ type: 'PROCESSING_ERROR', count: unprocessedApps.length }]
        }
      };
    }
  }

  /**
   * Pre-validates applications before allocation to catch loan book ID issues early
   */
  async preValidateApplications(applicationIds: string[]): Promise<{
    valid: string[];
    invalid: Array<{
      applicationId: string;
      reason: string;
      fixable: boolean;
    }>;
    summary: {
      total: number;
      valid: number;
      invalid: number;
      fixable: number;
    };
  }> {
    logger.info(`Pre-validating ${applicationIds.length} applications for allocation`);

    const valid: string[] = [];
    const invalid: Array<{
      applicationId: string;
      reason: string;
      fixable: boolean;
    }> = [];

    for (const applicationId of applicationIds) {
      try {
        const validation = await this.loanBookService.validateLoanBookId(applicationId);
        
        if (validation.valid) {
          valid.push(applicationId);
        } else {
          // Determine if the issue is fixable
          const fixable = await this.isFixable(applicationId, validation.reason || '');
          
          invalid.push({
            applicationId,
            reason: validation.reason || 'Unknown validation error',
            fixable
          });
        }
      } catch (error) {
        invalid.push({
          applicationId,
          reason: `Validation error: ${error instanceof Error ? error.message : 'Unknown error'}`,
          fixable: false
        });
      }
    }

    const summary = {
      total: applicationIds.length,
      valid: valid.length,
      invalid: invalid.length,
      fixable: invalid.filter(item => item.fixable).length
    };

    logger.info('Pre-validation completed:', summary);

    return { valid, invalid, summary };
  }

  /**
   * Attempts to fix applications with loan book ID issues
   */
  async fixApplicationIssues(applicationIds: string[]): Promise<{
    fixed: string[];
    unfixed: Array<{
      applicationId: string;
      reason: string;
    }>;
    summary: {
      total: number;
      fixed: number;
      unfixed: number;
    };
  }> {
    logger.info(`Attempting to fix issues for ${applicationIds.length} applications`);

    const fixed: string[] = [];
    const unfixed: Array<{
      applicationId: string;
      reason: string;
    }> = [];

    for (const applicationId of applicationIds) {
      try {
        // Try to ensure loan book ID availability
        const result = await this.loanBookService.ensureLoanBookIdForAllocation(applicationId);
        
        if (result.ready && result.loanBookId) {
          fixed.push(applicationId);
          logger.debug(`Successfully fixed loan book ID issue for application: ${applicationId}`);
        } else {
          unfixed.push({
            applicationId,
            reason: result.errorMessage || 'Could not fix loan book ID issue'
          });
        }
      } catch (error) {
        unfixed.push({
          applicationId,
          reason: `Fix attempt error: ${error instanceof Error ? error.message : 'Unknown error'}`
        });
      }
    }

    const summary = {
      total: applicationIds.length,
      fixed: fixed.length,
      unfixed: unfixed.length
    };

    logger.info('Fix attempt completed:', summary);

    return { fixed, unfixed, summary };
  }

  /**
   * Retries failed allocations with exponential backoff
   */
  async retryFailedAllocations(failedResults: AllocationResult[], campaignId: string): Promise<AllocationResult[]> {
    logger.info(`Retrying ${failedResults.length} failed allocations for campaign: ${campaignId}`);

    const retryResults: AllocationResult[] = [];
    
    for (const failedResult of failedResults) {
      try {
        // Only retry if it's a retryable error and we haven't exceeded max attempts
        if (this.isRetryableError(failedResult.errorCode) && 
            this.getRetryCount(failedResult) < config.allocation.maxRetryAttempts) {
          
          // Apply exponential backoff
          const retryCount = this.getRetryCount(failedResult);
          const delay = config.allocation.retryDelayMs * Math.pow(2, retryCount);
          await this.delay(delay);

          logger.debug(`Retrying allocation for application: ${failedResult.applicationId} (attempt ${retryCount + 1})`);
          
          const retryResult = await this.allocateSingleApplication(failedResult.applicationId, campaignId);
          retryResults.push(retryResult);
        } else {
          // Not retryable or max attempts exceeded
          retryResults.push({
            ...failedResult,
            errorMessage: `${failedResult.errorMessage} (Max retries exceeded or non-retryable error)`
          });
        }
      } catch (error) {
        logger.error(`Error during retry for application ${failedResult.applicationId}:`, error);
        retryResults.push({
          ...failedResult,
          errorMessage: `Retry failed: ${error instanceof Error ? error.message : 'Unknown error'}`
        });
      }
    }

    const successfulRetries = retryResults.filter(r => r.success).length;
    logger.info(`Retry completed: ${successfulRetries}/${failedResults.length} applications successfully allocated`);

    return retryResults;
  }

  private async processBatch(applicationIds: string[], campaignId: string): Promise<AllocationResult[]> {
    const results: AllocationResult[] = [];

    // Process applications in parallel within the batch
    const promises = applicationIds.map(appId => this.allocateSingleApplication(appId, campaignId));
    
    try {
      const batchResults = await Promise.allSettled(promises);
      
      batchResults.forEach((result, index) => {
        const applicationId = applicationIds[index];
        
        if (result.status === 'fulfilled') {
          results.push(result.value);
        } else {
          results.push({
            applicationId,
            success: false,
            errorCode: 'PROCESSING_ERROR',
            errorMessage: `Batch processing error: ${result.reason}`,
            campaignId,
            processedAt: new Date()
          });
        }
      });
    } catch (error) {
      // Fallback: create error results for all applications in the batch
      applicationIds.forEach(appId => {
        results.push({
          applicationId: appId,
          success: false,
          errorCode: 'BATCH_ERROR',
          errorMessage: `Batch processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          campaignId,
          processedAt: new Date()
        });
      });
    }

    return results;
  }

  private async allocateSingleApplication(applicationId: string, campaignId: string): Promise<AllocationResult> {
    logger.debug(`Allocating single application: ${applicationId} for campaign: ${campaignId}`);

    try {
      // Step 1: Ensure loan book ID is available
      const loanBookResult = await this.loanBookService.ensureLoanBookIdForAllocation(applicationId);
      
      if (!loanBookResult.ready || !loanBookResult.loanBookId) {
        return {
          applicationId,
          success: false,
          errorCode: 'LOAN_BOOK_ID_REQUIRED',
          errorMessage: loanBookResult.errorMessage || 'Loan Book Id is required',
          campaignId,
          processedAt: new Date()
        };
      }

      // Step 2: Perform the allocation
      const allocationResponse = await this.cmClient.allocateApplications([applicationId], campaignId);
      
      if (allocationResponse.success && allocationResponse.results.length > 0) {
        const result = allocationResponse.results[0];
        
        return {
          applicationId,
          success: result.success,
          loanBookId: loanBookResult.loanBookId,
          errorCode: result.success ? undefined : 'ALLOCATION_FAILED',
          errorMessage: result.errorMessage,
          campaignId,
          processedAt: new Date()
        };
      } else {
        return {
          applicationId,
          success: false,
          errorCode: 'ALLOCATION_API_ERROR',
          errorMessage: 'Allocation API call failed',
          campaignId,
          processedAt: new Date()
        };
      }

    } catch (error) {
      logger.error(`Error allocating application ${applicationId}:`, error);
      
      return {
        applicationId,
        success: false,
        errorCode: 'ALLOCATION_ERROR',
        errorMessage: error instanceof Error ? error.message : 'Unknown allocation error',
        campaignId,
        processedAt: new Date()
      };
    }
  }

  private async isFixable(applicationId: string, reason: string): Promise<boolean> {
    // Determine if the validation issue can be fixed by syncing data
    const fixableReasons = [
      'Application not found in LMS',
      'Loan book ID missing in LMS data',
      'Application is not active in LMS',
      'loan book id not available'
    ];

    return fixableReasons.some(fixableReason => 
      reason.toLowerCase().includes(fixableReason.toLowerCase())
    );
  }

  private isRetryableError(errorCode?: string): boolean {
    const retryableErrors = [
      'ALLOCATION_API_ERROR',
      'NETWORK_ERROR',
      'TIMEOUT_ERROR',
      'TEMPORARY_ERROR'
    ];

    return errorCode ? retryableErrors.includes(errorCode) : false;
  }

  private getRetryCount(result: AllocationResult): number {
    // This would typically come from stored metadata
    // For now, return 0 as we don't have persistent retry tracking
    return 0;
  }

  private createBatches<T>(items: T[], batchSize: number): T[][] {
    const batches: T[][] = [];
    
    for (let i = 0; i < items.length; i += batchSize) {
      batches.push(items.slice(i, i + batchSize));
    }
    
    return batches;
  }

  private async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}