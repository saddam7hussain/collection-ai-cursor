import {
  Campaign,
  CampaignExecution,
  CampaignStatus,
  ExecutionStatus,
  SystemHealth,
  HealthCheckResult,
  UUID
} from '@/types';
import { 
  getCurrentTimestamp,
  addMinutes,
  formatDuration,
  measureAsyncExecutionTime 
} from '@/utils/helpers';
import { 
  CampaignEngineError,
  ErrorCode 
} from '@/utils/errors';
import { logger, createServiceLogger } from '@/utils/logger';
import { config } from '@/config';
import { CampaignService } from './CampaignService';
import { CampaignExecutionService } from './CampaignExecutionService';

interface MonitoringMetrics {
  total_campaigns: number;
  active_campaigns: number;
  stuck_campaigns: number;
  failed_campaigns: number;
  running_executions: number;
  average_execution_time_ms: number;
  system_uptime_ms: number;
  last_check: Date;
}

interface StuckCampaignAnalysis {
  campaign: Campaign;
  stuck_duration_ms: number;
  recommended_action: 'RETRY' | 'TIMEOUT' | 'MANUAL_REVIEW' | 'CANCEL';
  reason: string;
  last_activity: Date;
}

/**
 * Campaign Monitoring Service - Handles system health checks and monitoring
 * Detects stuck campaigns, monitors execution health, and provides system metrics
 */
export class CampaignMonitoringService {
  private readonly serviceLogger = createServiceLogger('CampaignMonitoringService');
  private startTime: Date = new Date();
  private monitoringInterval?: NodeJS.Timeout;
  private lastHealthCheck?: Date;
  private metrics: MonitoringMetrics;

  constructor(
    private campaignService: CampaignService,
    private executionService: CampaignExecutionService
  ) {
    this.metrics = this.initializeMetrics();
  }

  /**
   * Start monitoring campaigns automatically
   */
  startMonitoring(): void {
    this.serviceLogger.info('Starting campaign monitoring', {
      check_interval_ms: config.CAMPAIGN_STATUS_CHECK_INTERVAL_MS,
      timeout_minutes: config.CAMPAIGN_TIMEOUT_MINUTES
    });

    // Initial health check
    this.performHealthCheck().catch(error => {
      this.serviceLogger.error('Initial health check failed', { error: error.message });
    });

    // Set up periodic monitoring
    this.monitoringInterval = setInterval(async () => {
      try {
        await this.performPeriodicCheck();
      } catch (error) {
        this.serviceLogger.error('Periodic monitoring check failed', {
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }, config.CAMPAIGN_STATUS_CHECK_INTERVAL_MS);

    this.serviceLogger.info('Campaign monitoring started successfully');
  }

  /**
   * Stop monitoring
   */
  stopMonitoring(): void {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = undefined;
    }

    this.serviceLogger.info('Campaign monitoring stopped');
  }

  /**
   * Perform comprehensive health check
   */
  async performHealthCheck(traceId?: UUID): Promise<SystemHealth> {
    const healthLogger = this.serviceLogger.child({ trace_id: traceId });
    
    healthLogger.info('Starting system health check');

    const { result: healthResults, durationMs } = await measureAsyncExecutionTime(async () => {
      const checks = await Promise.allSettled([
        this.checkCampaignService(traceId),
        this.checkExecutionService(traceId),
        this.checkSystemResources(traceId),
        this.checkExternalDependencies(traceId)
      ]);

      return checks.map((check, index) => {
        if (check.status === 'fulfilled') {
          return check.value;
        } else {
          const serviceName = ['CampaignService', 'ExecutionService', 'SystemResources', 'ExternalDependencies'][index];
          return {
            service: serviceName,
            status: 'unhealthy' as const,
            timestamp: getCurrentTimestamp(),
            response_time_ms: 0,
            details: { error: check.reason }
          };
        }
      });
    });

    // Determine overall health status
    const unhealthyServices = healthResults.filter(r => r.status === 'unhealthy');
    const degradedServices = healthResults.filter(r => r.status === 'degraded');
    
    let overallStatus: 'healthy' | 'unhealthy' | 'degraded';
    if (unhealthyServices.length > 0) {
      overallStatus = 'unhealthy';
    } else if (degradedServices.length > 0) {
      overallStatus = 'degraded';
    } else {
      overallStatus = 'healthy';
    }

    const systemHealth: SystemHealth = {
      overall_status: overallStatus,
      services: healthResults,
      version: config.CAMPAIGN_ENGINE_VERSION,
      uptime_ms: Date.now() - this.startTime.getTime(),
      timestamp: getCurrentTimestamp()
    };

    this.lastHealthCheck = new Date();

    healthLogger.info('Health check completed', {
      overall_status: overallStatus,
      check_duration_ms: durationMs,
      healthy_services: healthResults.filter(r => r.status === 'healthy').length,
      degraded_services: degradedServices.length,
      unhealthy_services: unhealthyServices.length
    });

    return systemHealth;
  }

  /**
   * Detect and analyze stuck campaigns
   */
  async detectStuckCampaigns(traceId?: UUID): Promise<StuckCampaignAnalysis[]> {
    const monitorLogger = this.serviceLogger.child({ trace_id: traceId });
    
    monitorLogger.info('Detecting stuck campaigns', {
      timeout_minutes: config.CAMPAIGN_TIMEOUT_MINUTES
    });

    try {
      // Get potentially stuck campaigns
      const stuckCampaigns = await this.campaignService.getStuckCampaigns(
        config.CAMPAIGN_TIMEOUT_MINUTES, 
        traceId
      );

      if (stuckCampaigns.length === 0) {
        monitorLogger.info('No stuck campaigns found');
        return [];
      }

      // Analyze each stuck campaign
      const analyses: StuckCampaignAnalysis[] = [];
      
      for (const campaign of stuckCampaigns) {
        const analysis = await this.analyzeCampaign(campaign, traceId);
        analyses.push(analysis);

        monitorLogger.warn('Stuck campaign detected', {
          campaign_id: campaign.campaign_id,
          campaign_name: campaign.name,
          status: campaign.status,
          stuck_duration: formatDuration(analysis.stuck_duration_ms),
          recommended_action: analysis.recommended_action,
          reason: analysis.reason
        });
      }

      // Update metrics
      this.metrics.stuck_campaigns = analyses.length;

      return analyses;

    } catch (error) {
      monitorLogger.error('Failed to detect stuck campaigns', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Fix stuck campaign based on analysis
   */
  async fixStuckCampaign(
    campaignId: UUID, 
    action?: 'RETRY' | 'TIMEOUT' | 'CANCEL' | 'MANUAL_REVIEW',
    traceId?: UUID
  ): Promise<{ success: boolean; action_taken: string; message: string }> {
    const fixLogger = this.serviceLogger.child({ 
      campaign_id: campaignId, 
      trace_id: traceId 
    });
    
    fixLogger.info('Attempting to fix stuck campaign', {
      campaign_id: campaignId,
      requested_action: action
    });

    try {
      const campaign = await this.campaignService.getCampaign(campaignId, traceId);
      const analysis = await this.analyzeCampaign(campaign, traceId);
      
      // Use provided action or recommended action
      const actionToTake = action || analysis.recommended_action;
      
      let actionTaken: string;
      let message: string;

      switch (actionToTake) {
        case 'RETRY':
          // Reset campaign to pending and try again
          await this.campaignService.updateCampaign(
            campaignId,
            { status: CampaignStatus.PENDING },
            'system',
            traceId
          );
          actionTaken = 'RETRY';
          message = `Campaign reset to PENDING status for retry`;
          break;

        case 'TIMEOUT':
          // Mark campaign as timed out
          await this.campaignService.updateCampaign(
            campaignId,
            { status: CampaignStatus.TIMEOUT },
            'system',
            traceId
          );
          actionTaken = 'TIMEOUT';
          message = `Campaign marked as TIMEOUT due to prolonged inactivity`;
          break;

        case 'CANCEL':
          // Cancel the stuck campaign
          await this.campaignService.deleteCampaign(campaignId, 'system', traceId);
          actionTaken = 'CANCEL';
          message = `Campaign cancelled due to stuck state`;
          break;

        case 'MANUAL_REVIEW':
        default:
          // Mark for manual review
          actionTaken = 'MANUAL_REVIEW';
          message = `Campaign requires manual review - no automatic action taken`;
          break;
      }

      fixLogger.info('Stuck campaign fix completed', {
        campaign_id: campaignId,
        action_taken: actionTaken,
        previous_status: campaign.status,
        stuck_duration: formatDuration(analysis.stuck_duration_ms)
      });

      return {
        success: true,
        action_taken: actionTaken,
        message
      };

    } catch (error) {
      fixLogger.error('Failed to fix stuck campaign', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });

      return {
        success: false,
        action_taken: 'ERROR',
        message: `Failed to fix campaign: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  /**
   * Get comprehensive monitoring metrics
   */
  async getMetrics(traceId?: UUID): Promise<MonitoringMetrics> {
    try {
      // Update real-time metrics
      const [campaigns, executions, campaignStats] = await Promise.all([
        this.campaignService.getAllCampaigns(),
        this.executionService.getAllExecutions(),
        this.campaignService.getCampaignCountByStatus()
      ]);

      const now = new Date();
      
      this.metrics = {
        total_campaigns: campaigns.length,
        active_campaigns: campaignStats[CampaignStatus.ACTIVE] || 0,
        stuck_campaigns: (await this.detectStuckCampaigns(traceId)).length,
        failed_campaigns: campaignStats[CampaignStatus.FAILED] || 0,
        running_executions: executions.filter(e => e.status === ExecutionStatus.RUNNING).length,
        average_execution_time_ms: this.calculateAverageExecutionTime(executions),
        system_uptime_ms: now.getTime() - this.startTime.getTime(),
        last_check: now
      };

      return this.metrics;

    } catch (error) {
      this.serviceLogger.error('Failed to get metrics', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      
      // Return cached metrics with error indicator
      return {
        ...this.metrics,
        last_check: new Date()
      };
    }
  }

  /**
   * Get problematic campaigns that need attention
   */
  async getProblematicCampaigns(traceId?: UUID): Promise<{
    stuck_campaigns: StuckCampaignAnalysis[];
    failed_campaigns: Campaign[];
    expired_active_campaigns: Campaign[];
  }> {
    const [stuckCampaigns, allCampaigns] = await Promise.all([
      this.detectStuckCampaigns(traceId),
      this.campaignService.getAllCampaigns()
    ]);

    const failedCampaigns = allCampaigns.filter(c => c.status === CampaignStatus.FAILED);
    
    const expiredActiveCampaigns = allCampaigns.filter(c => 
      c.status === CampaignStatus.ACTIVE && 
      c.expires_at && 
      new Date() > c.expires_at
    );

    return {
      stuck_campaigns: stuckCampaigns,
      failed_campaigns: failedCampaigns,
      expired_active_campaigns: expiredActiveCampaigns
    };
  }

  /**
   * Perform periodic monitoring check
   */
  private async performPeriodicCheck(): Promise<void> {
    const checkLogger = this.serviceLogger.child({ check_type: 'periodic' });
    
    try {
      checkLogger.debug('Starting periodic monitoring check');

      // Detect and handle stuck campaigns
      const stuckCampaigns = await this.detectStuckCampaigns();
      
      if (stuckCampaigns.length > 0) {
        checkLogger.warn('Found stuck campaigns in periodic check', {
          stuck_count: stuckCampaigns.length
        });

        // Auto-fix campaigns with clear recommendations
        for (const analysis of stuckCampaigns) {
          if (['RETRY', 'TIMEOUT'].includes(analysis.recommended_action)) {
            try {
              const result = await this.fixStuckCampaign(
                analysis.campaign.campaign_id,
                analysis.recommended_action
              );
              
              checkLogger.info('Auto-fixed stuck campaign', {
                campaign_id: analysis.campaign.campaign_id,
                action: result.action_taken,
                success: result.success
              });
            } catch (error) {
              checkLogger.error('Failed to auto-fix stuck campaign', {
                campaign_id: analysis.campaign.campaign_id,
                error: error instanceof Error ? error.message : 'Unknown error'
              });
            }
          }
        }
      }

      // Cleanup old executions
      await this.executionService.cleanupCompletedExecutions(24);

      // Update metrics
      await this.getMetrics();

      checkLogger.debug('Periodic monitoring check completed');

    } catch (error) {
      checkLogger.error('Periodic monitoring check failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Analyze individual campaign for issues
   */
  private async analyzeCampaign(campaign: Campaign, traceId?: UUID): Promise<StuckCampaignAnalysis> {
    const now = new Date();
    const stuckDuration = now.getTime() - campaign.updated_at.getTime();
    const stuckHours = stuckDuration / (1000 * 60 * 60);

    let recommendedAction: 'RETRY' | 'TIMEOUT' | 'MANUAL_REVIEW' | 'CANCEL';
    let reason: string;

    // Analyze based on campaign status and duration
    if (campaign.status === CampaignStatus.PENDING) {
      if (stuckHours > 2) {
        recommendedAction = 'TIMEOUT';
        reason = 'Campaign stuck in PENDING status for more than 2 hours';
      } else if (stuckHours > 1) {
        recommendedAction = 'RETRY';
        reason = 'Campaign stuck in PENDING status for more than 1 hour';
      } else {
        recommendedAction = 'MANUAL_REVIEW';
        reason = 'Campaign recently stuck in PENDING status';
      }
    } else if (campaign.status === CampaignStatus.ACTIVE) {
      if (stuckHours > 6) {
        recommendedAction = 'TIMEOUT';
        reason = 'Campaign stuck in ACTIVE status for more than 6 hours';
      } else if (stuckHours > 3) {
        recommendedAction = 'RETRY';
        reason = 'Campaign stuck in ACTIVE status for more than 3 hours';
      } else {
        recommendedAction = 'MANUAL_REVIEW';
        reason = 'Campaign recently stuck in ACTIVE status';
      }
    } else {
      recommendedAction = 'MANUAL_REVIEW';
      reason = `Campaign stuck in ${campaign.status} status`;
    }

    // Check if campaign is expired
    if (campaign.expires_at && now > campaign.expires_at) {
      recommendedAction = 'TIMEOUT';
      reason = 'Campaign has expired but status not updated';
    }

    return {
      campaign,
      stuck_duration_ms: stuckDuration,
      recommended_action: recommendedAction,
      reason,
      last_activity: campaign.updated_at
    };
  }

  /**
   * Check campaign service health
   */
  private async checkCampaignService(traceId?: UUID): Promise<HealthCheckResult> {
    const startTime = Date.now();
    
    try {
      await this.campaignService.getCampaignCountByStatus();
      
      return {
        service: 'CampaignService',
        status: 'healthy',
        timestamp: getCurrentTimestamp(),
        response_time_ms: Date.now() - startTime
      };
    } catch (error) {
      return {
        service: 'CampaignService',
        status: 'unhealthy',
        timestamp: getCurrentTimestamp(),
        response_time_ms: Date.now() - startTime,
        details: { error: error instanceof Error ? error.message : 'Unknown error' }
      };
    }
  }

  /**
   * Check execution service health
   */
  private async checkExecutionService(traceId?: UUID): Promise<HealthCheckResult> {
    const startTime = Date.now();
    
    try {
      await this.executionService.getActiveExecutions();
      
      return {
        service: 'ExecutionService',
        status: 'healthy',
        timestamp: getCurrentTimestamp(),
        response_time_ms: Date.now() - startTime
      };
    } catch (error) {
      return {
        service: 'ExecutionService',
        status: 'unhealthy',
        timestamp: getCurrentTimestamp(),
        response_time_ms: Date.now() - startTime,
        details: { error: error instanceof Error ? error.message : 'Unknown error' }
      };
    }
  }

  /**
   * Check system resources
   */
  private async checkSystemResources(traceId?: UUID): Promise<HealthCheckResult> {
    const startTime = Date.now();
    
    try {
      const memUsage = process.memoryUsage();
      const uptime = process.uptime();
      
      // Simple health check based on memory usage
      const memUsageMB = memUsage.rss / 1024 / 1024;
      const status = memUsageMB > 512 ? 'degraded' : 'healthy'; // 512MB threshold
      
      return {
        service: 'SystemResources',
        status,
        timestamp: getCurrentTimestamp(),
        response_time_ms: Date.now() - startTime,
        details: {
          memory_usage_mb: Math.round(memUsageMB),
          uptime_seconds: Math.round(uptime),
          heap_used_mb: Math.round(memUsage.heapUsed / 1024 / 1024),
          heap_total_mb: Math.round(memUsage.heapTotal / 1024 / 1024)
        }
      };
    } catch (error) {
      return {
        service: 'SystemResources',
        status: 'unhealthy',
        timestamp: getCurrentTimestamp(),
        response_time_ms: Date.now() - startTime,
        details: { error: error instanceof Error ? error.message : 'Unknown error' }
      };
    }
  }

  /**
   * Check external dependencies
   */
  private async checkExternalDependencies(traceId?: UUID): Promise<HealthCheckResult> {
    const startTime = Date.now();
    
    try {
      // Mock check for external APIs (CM API, LMS API)
      // In real implementation, this would make actual API calls
      
      return {
        service: 'ExternalDependencies',
        status: 'healthy',
        timestamp: getCurrentTimestamp(),
        response_time_ms: Date.now() - startTime,
        details: {
          cm_api: 'healthy',
          lms_api: 'healthy'
        }
      };
    } catch (error) {
      return {
        service: 'ExternalDependencies',
        status: 'unhealthy',
        timestamp: getCurrentTimestamp(),
        response_time_ms: Date.now() - startTime,
        details: { error: error instanceof Error ? error.message : 'Unknown error' }
      };
    }
  }

  /**
   * Calculate average execution time
   */
  private calculateAverageExecutionTime(executions: CampaignExecution[]): number {
    const completedExecutions = executions.filter(e => 
      e.status === ExecutionStatus.COMPLETED && e.completed_at
    );

    if (completedExecutions.length === 0) return 0;

    const totalTime = completedExecutions.reduce((sum, execution) => {
      return sum + (execution.completed_at!.getTime() - execution.started_at.getTime());
    }, 0);

    return Math.round(totalTime / completedExecutions.length);
  }

  /**
   * Initialize metrics
   */
  private initializeMetrics(): MonitoringMetrics {
    return {
      total_campaigns: 0,
      active_campaigns: 0,
      stuck_campaigns: 0,
      failed_campaigns: 0,
      running_executions: 0,
      average_execution_time_ms: 0,
      system_uptime_ms: 0,
      last_check: new Date()
    };
  }
}