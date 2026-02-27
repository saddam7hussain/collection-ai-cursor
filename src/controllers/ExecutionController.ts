import { Response } from 'express';
import { ValidatedRequest, UUID } from '@/types';
import { CampaignExecutionService } from '@/services/CampaignExecutionService';
import { sendErrorResponse } from '@/utils/errors';
import { logger, createRequestLogger } from '@/utils/logger';
import { getCurrentTimestamp } from '@/utils/helpers';

/**
 * Execution Controller - Handles HTTP requests for campaign execution operations
 * Provides REST API endpoints for execution monitoring and control
 */
export class ExecutionController {
  constructor(private executionService: CampaignExecutionService) {}

  /**
   * GET /api/v2/executions/:executionId
   * Get execution status and progress
   */
  async getExecution(req: ValidatedRequest, res: Response): Promise<void> {
    const executionId = req.params['executionId'] as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Get execution request received', {
      execution_id: executionId
    });

    try {
      const execution = await this.executionService.getExecution(executionId, req.trace_id);

      const response = {
        success: true,
        data: execution,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Execution retrieved successfully', {
        execution_id: executionId,
        campaign_id: execution.campaign_id,
        status: execution.status,
        progress_percentage: execution.progress.progress_percentage
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get execution failed', {
        execution_id: executionId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/executions/:executionId/pause
   * Pause a running execution
   */
  async pauseExecution(req: ValidatedRequest, res: Response): Promise<void> {
    const executionId = req.params['executionId'] as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Pause execution request received', {
      execution_id: executionId,
      user_id: req.user_id
    });

    try {
      await this.executionService.pauseExecution(executionId, req.trace_id);

      const response = {
        success: true,
        message: 'Execution paused successfully',
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Execution paused successfully', {
        execution_id: executionId
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Pause execution failed', {
        execution_id: executionId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/executions/:executionId/cancel
   * Cancel an execution
   */
  async cancelExecution(req: ValidatedRequest, res: Response): Promise<void> {
    const executionId = req.params['executionId'] as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Cancel execution request received', {
      execution_id: executionId,
      user_id: req.user_id
    });

    try {
      await this.executionService.cancelExecution(executionId, req.trace_id);

      const response = {
        success: true,
        message: 'Execution cancelled successfully',
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Execution cancelled successfully', {
        execution_id: executionId
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Cancel execution failed', {
        execution_id: executionId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/executions
   * Get all executions with optional filtering
   */
  async getAllExecutions(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    const statusFilter = (req.query as any)['status'] as string;
    const campaignIdFilter = (req.query as any)['campaign_id'] as string;
    
    requestLogger.info('Get all executions request received', {
      status_filter: statusFilter,
      campaign_id_filter: campaignIdFilter
    });

    try {
      let executions = await this.executionService.getAllExecutions();

      // Apply filters
      if (statusFilter) {
        executions = executions.filter(e => e.status === statusFilter);
      }

      if (campaignIdFilter) {
        executions = executions.filter(e => e.campaign_id === campaignIdFilter);
      }

      // Sort by start time (most recent first)
      executions.sort((a, b) => b.started_at.getTime() - a.started_at.getTime());

      const response = {
        success: true,
        data: executions,
        count: executions.length,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Executions retrieved successfully', {
        total_count: executions.length,
        status_filter: statusFilter,
        campaign_id_filter: campaignIdFilter
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get all executions failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/executions/active
   * Get currently active executions
   */
  async getActiveExecutions(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Get active executions request received');

    try {
      const activeExecutions = await this.executionService.getActiveExecutions();

      const response = {
        success: true,
        data: activeExecutions,
        count: activeExecutions.length,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Active executions retrieved successfully', {
        active_count: activeExecutions.length
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get active executions failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/executions/cleanup
   * Clean up completed executions
   */
  async cleanupExecutions(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    const olderThanHours = parseInt(req.body?.older_than_hours as string) || 24;
    
    requestLogger.info('Cleanup executions request received', {
      older_than_hours: olderThanHours,
      user_id: req.user_id
    });

    try {
      const cleanedCount = await this.executionService.cleanupCompletedExecutions(olderThanHours);

      const response = {
        success: true,
        data: {
          cleaned_count: cleanedCount,
          older_than_hours: olderThanHours
        },
        message: `Cleaned up ${cleanedCount} completed executions`,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Executions cleanup completed', {
        cleaned_count: cleanedCount,
        older_than_hours: olderThanHours
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Cleanup executions failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/executions/:executionId/progress
   * Get detailed progress information for an execution
   */
  async getExecutionProgress(req: ValidatedRequest, res: Response): Promise<void> {
    const executionId = req.params['executionId'] as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Get execution progress request received', {
      execution_id: executionId
    });

    try {
      const execution = await this.executionService.getExecution(executionId, req.trace_id);

      // Calculate additional progress metrics
      const progressData = {
        ...execution.progress,
        success_rate: execution.progress.processed_items > 0 
          ? Math.round((execution.progress.successful_items / execution.progress.processed_items) * 100)
          : 0,
        failure_rate: execution.progress.processed_items > 0
          ? Math.round((execution.progress.failed_items / execution.progress.processed_items) * 100)
          : 0,
        items_per_second: this.calculateItemsPerSecond(execution),
        elapsed_time_ms: Date.now() - execution.started_at.getTime(),
        estimated_remaining_ms: this.calculateRemainingTime(execution)
      };

      const response = {
        success: true,
        data: {
          execution_id: executionId,
          campaign_id: execution.campaign_id,
          status: execution.status,
          progress: progressData
        },
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Execution progress retrieved successfully', {
        execution_id: executionId,
        progress_percentage: progressData.progress_percentage,
        status: execution.status
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get execution progress failed', {
        execution_id: executionId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/executions/stats
   * Get execution statistics and metrics
   */
  async getExecutionStats(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Get execution statistics request received');

    try {
      const allExecutions = await this.executionService.getAllExecutions();
      
      // Calculate statistics
      const stats = {
        total_executions: allExecutions.length,
        active_executions: allExecutions.filter(e => ['QUEUED', 'RUNNING'].includes(e.status)).length,
        completed_executions: allExecutions.filter(e => e.status === 'COMPLETED').length,
        failed_executions: allExecutions.filter(e => e.status === 'FAILED').length,
        cancelled_executions: allExecutions.filter(e => e.status === 'CANCELLED').length,
        paused_executions: allExecutions.filter(e => e.status === 'PAUSED').length,
        
        // Success rates
        overall_success_rate: this.calculateOverallSuccessRate(allExecutions),
        
        // Performance metrics
        average_completion_time_ms: this.calculateAverageCompletionTime(allExecutions),
        fastest_completion_ms: this.getFastestCompletion(allExecutions),
        slowest_completion_ms: this.getSlowestCompletion(allExecutions),
        
        // Volume metrics
        total_items_processed: allExecutions.reduce((sum, e) => sum + e.progress.processed_items, 0),
        total_successful_items: allExecutions.reduce((sum, e) => sum + e.progress.successful_items, 0),
        total_failed_items: allExecutions.reduce((sum, e) => sum + e.progress.failed_items, 0),
        
        // Recent activity (last 24 hours)
        recent_executions: this.getRecentExecutions(allExecutions, 24),
        
        last_updated: getCurrentTimestamp()
      };

      const response = {
        success: true,
        data: stats,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Execution statistics retrieved successfully', {
        total_executions: stats.total_executions,
        active_executions: stats.active_executions,
        overall_success_rate: stats.overall_success_rate
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get execution statistics failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  // Helper methods for calculations

  private calculateItemsPerSecond(execution: any): number {
    if (execution.progress.processed_items === 0) return 0;
    
    const elapsedSeconds = (Date.now() - execution.started_at.getTime()) / 1000;
    return Math.round(execution.progress.processed_items / elapsedSeconds * 100) / 100;
  }

  private calculateRemainingTime(execution: any): number | null {
    if (execution.status !== 'RUNNING' || execution.progress.processed_items === 0) {
      return null;
    }

    const elapsedMs = Date.now() - execution.started_at.getTime();
    const avgTimePerItem = elapsedMs / execution.progress.processed_items;
    const remainingItems = execution.progress.total_items - execution.progress.processed_items;
    
    return Math.round(remainingItems * avgTimePerItem);
  }

  private calculateOverallSuccessRate(executions: any[]): number {
    const totalProcessed = executions.reduce((sum, e) => sum + e.progress.processed_items, 0);
    const totalSuccessful = executions.reduce((sum, e) => sum + e.progress.successful_items, 0);
    
    return totalProcessed > 0 ? Math.round((totalSuccessful / totalProcessed) * 100) : 0;
  }

  private calculateAverageCompletionTime(executions: any[]): number {
    const completedExecutions = executions.filter(e => 
      e.status === 'COMPLETED' && e.completed_at
    );

    if (completedExecutions.length === 0) return 0;

    const totalTime = completedExecutions.reduce((sum, e) => {
      return sum + (e.completed_at.getTime() - e.started_at.getTime());
    }, 0);

    return Math.round(totalTime / completedExecutions.length);
  }

  private getFastestCompletion(executions: any[]): number {
    const completedExecutions = executions.filter(e => 
      e.status === 'COMPLETED' && e.completed_at
    );

    if (completedExecutions.length === 0) return 0;

    const times = completedExecutions.map(e => 
      e.completed_at.getTime() - e.started_at.getTime()
    );

    return Math.min(...times);
  }

  private getSlowestCompletion(executions: any[]): number {
    const completedExecutions = executions.filter(e => 
      e.status === 'COMPLETED' && e.completed_at
    );

    if (completedExecutions.length === 0) return 0;

    const times = completedExecutions.map(e => 
      e.completed_at.getTime() - e.started_at.getTime()
    );

    return Math.max(...times);
  }

  private getRecentExecutions(executions: any[], hours: number): number {
    const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
    return executions.filter(e => e.started_at >= cutoff).length;
  }
}