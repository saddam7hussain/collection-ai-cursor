import { Response } from 'express';
import { ValidatedRequest, UUID } from '@/types';
import { CampaignMonitoringService } from '@/services/CampaignMonitoringService';
import { sendErrorResponse } from '@/utils/errors';
import { logger, createRequestLogger } from '@/utils/logger';
import { getCurrentTimestamp } from '@/utils/helpers';
import { config } from '@/config';

/**
 * Monitoring Controller - Handles HTTP requests for monitoring and health check operations
 * Provides REST API endpoints for system health, campaign monitoring, and diagnostics
 */
export class MonitoringController {
  constructor(private monitoringService: CampaignMonitoringService) {}

  /**
   * GET /api/v2/health
   * System health check endpoint
   */
  async getHealth(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Health check request received');

    try {
      const health = await this.monitoringService.performHealthCheck(req.trace_id);

      // Set appropriate HTTP status based on health
      const statusCode = health.overall_status === 'healthy' ? 200 : 
                        health.overall_status === 'degraded' ? 200 : 503;

      requestLogger.info('Health check completed', {
        overall_status: health.overall_status,
        healthy_services: health.services.filter(s => s.status === 'healthy').length,
        total_services: health.services.length
      });

      res.status(statusCode).json(health);

    } catch (error) {
      requestLogger.error('Health check failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });

      // Return unhealthy status even if health check fails
      res.status(503).json({
        overall_status: 'unhealthy',
        services: [],
        version: config.CAMPAIGN_ENGINE_VERSION,
        uptime_ms: Date.now() - Date.now(), // Fallback
        timestamp: getCurrentTimestamp(),
        error: error instanceof Error ? error.message : 'Health check failed'
      });
    }
  }

  /**
   * GET /api/v2/monitoring/metrics
   * Get system metrics and statistics
   */
  async getMetrics(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Get metrics request received');

    try {
      const metrics = await this.monitoringService.getMetrics(req.trace_id);

      const response = {
        success: true,
        data: metrics,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Metrics retrieved successfully', {
        total_campaigns: metrics.total_campaigns,
        active_campaigns: metrics.active_campaigns,
        stuck_campaigns: metrics.stuck_campaigns,
        running_executions: metrics.running_executions
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get metrics failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/monitoring/stuck-campaigns
   * Detect stuck campaigns
   */
  async getStuckCampaigns(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Get stuck campaigns request received');

    try {
      const stuckCampaigns = await this.monitoringService.detectStuckCampaigns(req.trace_id);

      const response = {
        success: true,
        data: stuckCampaigns,
        count: stuckCampaigns.length,
        message: stuckCampaigns.length > 0 
          ? `Found ${stuckCampaigns.length} stuck campaigns`
          : 'No stuck campaigns found',
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Stuck campaigns detection completed', {
        stuck_count: stuckCampaigns.length
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get stuck campaigns failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/monitoring/stuck-campaigns/:campaignId/fix
   * Fix a specific stuck campaign
   */
  async fixStuckCampaign(req: ValidatedRequest, res: Response): Promise<void> {
    const campaignId = req.params['campaignId'] as UUID;
    const action = req.body?.action as 'RETRY' | 'TIMEOUT' | 'CANCEL' | undefined;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Fix stuck campaign request received', {
      campaign_id: campaignId,
      requested_action: action,
      user_id: req.user_id
    });

    try {
      const result = await this.monitoringService.fixStuckCampaign(
        campaignId,
        action,
        req.trace_id
      );

      const response = {
        success: result.success,
        data: {
          campaign_id: campaignId,
          action_taken: result.action_taken,
          message: result.message
        },
        timestamp: getCurrentTimestamp()
      };

      const statusCode = result.success ? 200 : 500;

      requestLogger.info('Fix stuck campaign completed', {
        campaign_id: campaignId,
        success: result.success,
        action_taken: result.action_taken
      });

      res.status(statusCode).json(response);

    } catch (error) {
      requestLogger.error('Fix stuck campaign failed', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/monitoring/stuck-campaigns/fix-all
   * Fix all stuck campaigns automatically
   */
  async fixAllStuckCampaigns(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Fix all stuck campaigns request received', {
      user_id: req.user_id
    });

    try {
      const stuckCampaigns = await this.monitoringService.detectStuckCampaigns(req.trace_id);
      
      if (stuckCampaigns.length === 0) {
        const response = {
          success: true,
          data: {
            fixed_count: 0,
            message: 'No stuck campaigns found'
          },
          timestamp: getCurrentTimestamp()
        };

        res.status(200).json(response);
        return;
      }

      const fixResults = await Promise.allSettled(
        stuckCampaigns.map(analysis => 
          this.monitoringService.fixStuckCampaign(
            analysis.campaign.campaign_id,
            analysis.recommended_action,
            req.trace_id
          )
        )
      );

      const successful = fixResults.filter(r => 
        r.status === 'fulfilled' && r.value.success
      ).length;
      
      const failed = fixResults.filter(r => 
        r.status === 'rejected' || (r.status === 'fulfilled' && !r.value.success)
      ).length;

      const response = {
        success: true,
        data: {
          total_stuck: stuckCampaigns.length,
          fixed_count: successful,
          failed_count: failed,
          results: fixResults.map((result, index) => ({
            campaign_id: stuckCampaigns[index].campaign.campaign_id,
            success: result.status === 'fulfilled' ? result.value.success : false,
            action: result.status === 'fulfilled' ? result.value.action_taken : 'ERROR',
            message: result.status === 'fulfilled' ? result.value.message : 'Fix failed'
          }))
        },
        message: `Fixed ${successful} of ${stuckCampaigns.length} stuck campaigns`,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Fix all stuck campaigns completed', {
        total_stuck: stuckCampaigns.length,
        fixed_count: successful,
        failed_count: failed
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Fix all stuck campaigns failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/monitoring/problematic-campaigns
   * Get all campaigns that need attention
   */
  async getProblematicCampaigns(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Get problematic campaigns request received');

    try {
      const problematic = await this.monitoringService.getProblematicCampaigns(req.trace_id);

      const response = {
        success: true,
        data: problematic,
        summary: {
          stuck_campaigns: problematic.stuck_campaigns.length,
          failed_campaigns: problematic.failed_campaigns.length,
          expired_active_campaigns: problematic.expired_active_campaigns.length,
          total_problematic: problematic.stuck_campaigns.length + 
                            problematic.failed_campaigns.length + 
                            problematic.expired_active_campaigns.length
        },
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Problematic campaigns retrieved successfully', {
        stuck_count: problematic.stuck_campaigns.length,
        failed_count: problematic.failed_campaigns.length,
        expired_active_count: problematic.expired_active_campaigns.length
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get problematic campaigns failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/monitoring/status
   * Get monitoring service status
   */
  async getMonitoringStatus(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Get monitoring status request received');

    try {
      const metrics = await this.monitoringService.getMetrics(req.trace_id);
      
      const status = {
        monitoring_active: true, // In a real implementation, check if monitoring is running
        last_check: metrics.last_check,
        system_uptime_ms: metrics.system_uptime_ms,
        check_interval_ms: config.CAMPAIGN_STATUS_CHECK_INTERVAL_MS,
        timeout_minutes: config.CAMPAIGN_TIMEOUT_MINUTES,
        
        current_metrics: {
          total_campaigns: metrics.total_campaigns,
          active_campaigns: metrics.active_campaigns,
          stuck_campaigns: metrics.stuck_campaigns,
          failed_campaigns: metrics.failed_campaigns,
          running_executions: metrics.running_executions
        },
        
        system_info: {
          service: 'campaign-engine-v2',
          version: config.CAMPAIGN_ENGINE_VERSION,
          node_version: process.version,
          platform: process.platform,
          memory_usage: process.memoryUsage(),
          uptime_seconds: Math.round(process.uptime())
        }
      };

      const response = {
        success: true,
        data: status,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Monitoring status retrieved successfully', {
        monitoring_active: status.monitoring_active,
        system_uptime_ms: status.system_uptime_ms
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get monitoring status failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/monitoring/start
   * Start monitoring service (if not already running)
   */
  async startMonitoring(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Start monitoring request received', {
      user_id: req.user_id
    });

    try {
      // In a real implementation, you'd check if monitoring is already running
      this.monitoringService.startMonitoring();

      const response = {
        success: true,
        message: 'Campaign monitoring started successfully',
        data: {
          check_interval_ms: config.CAMPAIGN_STATUS_CHECK_INTERVAL_MS,
          timeout_minutes: config.CAMPAIGN_TIMEOUT_MINUTES
        },
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Monitoring started successfully');

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Start monitoring failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/monitoring/stop
   * Stop monitoring service
   */
  async stopMonitoring(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Stop monitoring request received', {
      user_id: req.user_id
    });

    try {
      this.monitoringService.stopMonitoring();

      const response = {
        success: true,
        message: 'Campaign monitoring stopped successfully',
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Monitoring stopped successfully');

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Stop monitoring failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/ping
   * Simple ping endpoint for basic connectivity check
   */
  async ping(req: ValidatedRequest, res: Response): Promise<void> {
    res.status(200).json({
      status: 'ok',
      service: 'campaign-engine-v2',
      timestamp: getCurrentTimestamp(),
      trace_id: req.trace_id
    });
  }

  /**
   * GET /api/v2/version
   * Get service version information
   */
  async getVersion(req: ValidatedRequest, res: Response): Promise<void> {
    const versionInfo = {
      service: 'campaign-engine-v2',
      version: config.CAMPAIGN_ENGINE_VERSION,
      api_version: config.API_VERSION,
      node_version: process.version,
      platform: process.platform,
      architecture: process.arch,
      environment: config.NODE_ENV,
      uptime_seconds: Math.round(process.uptime()),
      timestamp: getCurrentTimestamp()
    };

    res.status(200).json({
      success: true,
      data: versionInfo,
      timestamp: getCurrentTimestamp()
    });
  }
}