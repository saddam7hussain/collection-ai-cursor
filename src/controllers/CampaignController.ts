import { Response } from 'express';
import {
  ValidatedRequest,
  CampaignRequest,
  CampaignUpdateRequest,
  CampaignSearchParams,
  UUID
} from '@/types';
import { CampaignService } from '@/services/CampaignService';
import { CampaignExecutionService } from '@/services/CampaignExecutionService';
import { sendErrorResponse } from '@/utils/errors';
import { logger, createRequestLogger } from '@/utils/logger';
import { getCurrentTimestamp } from '@/utils/helpers';

/**
 * Campaign Controller - Handles HTTP requests for campaign operations
 * Provides REST API endpoints for campaign CRUD operations
 */
export class CampaignController {
  constructor(
    private campaignService: CampaignService,
    private executionService: CampaignExecutionService
  ) {}

  /**
   * GET /api/v2/campaigns
   * Search and list campaigns with pagination
   */
  async searchCampaigns(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign search request received', {
      query_params: req.validatedQuery,
      user_id: req.user_id
    });

    try {
      const searchParams = req.validatedQuery as CampaignSearchParams;
      
      const { campaigns, pagination } = await this.campaignService.searchCampaigns(
        searchParams,
        req.trace_id
      );

      const response = {
        success: true,
        data: campaigns,
        pagination,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign search completed successfully', {
        campaigns_found: campaigns.length,
        total_count: pagination.total_count,
        current_page: pagination.current_page
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Campaign search failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/campaigns
   * Create a new campaign
   */
  async createCampaign(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign creation request received', {
      campaign_name: req.validatedBody?.name,
      campaign_type: req.validatedBody?.campaign_type,
      service: req.validatedBody?.service,
      user_id: req.user_id
    });

    try {
      const campaignRequest = req.validatedBody as CampaignRequest;
      const userId = req.user_id || 'unknown-user';

      const campaign = await this.campaignService.createCampaign(
        campaignRequest,
        userId,
        req.trace_id
      );

      const response = {
        success: true,
        data: campaign,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign created successfully', {
        campaign_id: campaign.campaign_id,
        campaign_name: campaign.name,
        status: campaign.status
      });

      res.status(201).json(response);

    } catch (error) {
      requestLogger.error('Campaign creation failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        campaign_name: req.validatedBody?.name
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/campaigns/:campaignId
   * Get a specific campaign by ID
   */
  async getCampaign(req: ValidatedRequest, res: Response): Promise<void> {
    const campaignId = req.validatedParams?.campaignId as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Get campaign request received', {
      campaign_id: campaignId
    });

    try {
      const campaign = await this.campaignService.getCampaign(campaignId, req.trace_id);

      const response = {
        success: true,
        data: campaign,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign retrieved successfully', {
        campaign_id: campaignId,
        campaign_name: campaign.name,
        status: campaign.status
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get campaign failed', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * PUT /api/v2/campaigns/:campaignId
   * Update a campaign
   */
  async updateCampaign(req: ValidatedRequest, res: Response): Promise<void> {
    const campaignId = req.validatedParams?.campaignId as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign update request received', {
      campaign_id: campaignId,
      update_fields: Object.keys(req.validatedBody || {}),
      user_id: req.user_id
    });

    try {
      const updateRequest = req.validatedBody as CampaignUpdateRequest;
      const userId = req.user_id || 'unknown-user';

      const campaign = await this.campaignService.updateCampaign(
        campaignId,
        updateRequest,
        userId,
        req.trace_id
      );

      const response = {
        success: true,
        data: campaign,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign updated successfully', {
        campaign_id: campaignId,
        updated_fields: Object.keys(updateRequest),
        new_status: campaign.status
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Campaign update failed', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * DELETE /api/v2/campaigns/:campaignId
   * Delete/Cancel a campaign
   */
  async deleteCampaign(req: ValidatedRequest, res: Response): Promise<void> {
    const campaignId = req.validatedParams?.campaignId as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign deletion request received', {
      campaign_id: campaignId,
      user_id: req.user_id
    });

    try {
      const userId = req.user_id || 'unknown-user';

      await this.campaignService.deleteCampaign(campaignId, userId, req.trace_id);

      const response = {
        success: true,
        message: 'Campaign deleted successfully',
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign deleted successfully', {
        campaign_id: campaignId
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Campaign deletion failed', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/campaigns/:campaignId/stats
   * Get campaign statistics
   */
  async getCampaignStats(req: ValidatedRequest, res: Response): Promise<void> {
    const campaignId = req.validatedParams?.campaignId as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign stats request received', {
      campaign_id: campaignId
    });

    try {
      const stats = await this.campaignService.getCampaignStats(campaignId, req.trace_id);

      const response = {
        success: true,
        data: stats,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign stats retrieved successfully', {
        campaign_id: campaignId,
        total_targeted: stats.total_targeted,
        success_rate: stats.success_rate
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Campaign stats retrieval failed', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/campaigns/:campaignId/execute
   * Start campaign execution
   */
  async executeCampaign(req: ValidatedRequest, res: Response): Promise<void> {
    const campaignId = req.validatedParams?.campaignId as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign execution request received', {
      campaign_id: campaignId,
      user_id: req.user_id
    });

    try {
      // Get campaign first
      const campaign = await this.campaignService.getCampaign(campaignId, req.trace_id);

      // Start execution
      const execution = await this.executionService.startExecution(campaign, req.trace_id);

      const response = {
        success: true,
        data: {
          execution_id: execution.execution_id,
          campaign_id: execution.campaign_id,
          status: execution.status,
          started_at: execution.started_at,
          progress: execution.progress
        },
        message: 'Campaign execution started successfully',
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign execution started successfully', {
        campaign_id: campaignId,
        execution_id: execution.execution_id,
        total_items: execution.progress.total_items
      });

      res.status(202).json(response);

    } catch (error) {
      requestLogger.error('Campaign execution failed to start', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/campaigns/:campaignId/pause
   * Pause campaign execution
   */
  async pauseCampaign(req: ValidatedRequest, res: Response): Promise<void> {
    const campaignId = req.validatedParams?.campaignId as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign pause request received', {
      campaign_id: campaignId
    });

    try {
      // Find active execution for this campaign
      const executions = await this.executionService.getActiveExecutions();
      const activeExecution = executions.find(e => e.campaign_id === campaignId);

      if (!activeExecution) {
        res.status(400).json({
          success: false,
          error: {
            code: 'NO_ACTIVE_EXECUTION',
            message: 'No active execution found for this campaign'
          },
          timestamp: getCurrentTimestamp()
        });
        return;
      }

      await this.executionService.pauseExecution(activeExecution.execution_id, req.trace_id);

      const response = {
        success: true,
        message: 'Campaign execution paused successfully',
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign execution paused successfully', {
        campaign_id: campaignId,
        execution_id: activeExecution.execution_id
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Campaign pause failed', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/campaigns/:campaignId/resume
   * Resume paused campaign execution
   */
  async resumeCampaign(req: ValidatedRequest, res: Response): Promise<void> {
    const campaignId = req.validatedParams?.campaignId as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign resume request received', {
      campaign_id: campaignId
    });

    try {
      // Get campaign and find paused execution
      const campaign = await this.campaignService.getCampaign(campaignId, req.trace_id);
      const executions = await this.executionService.getAllExecutions();
      const pausedExecution = executions.find(e => 
        e.campaign_id === campaignId && e.status === 'PAUSED'
      );

      if (!pausedExecution) {
        res.status(400).json({
          success: false,
          error: {
            code: 'NO_PAUSED_EXECUTION',
            message: 'No paused execution found for this campaign'
          },
          timestamp: getCurrentTimestamp()
        });
        return;
      }

      await this.executionService.resumeExecution(
        pausedExecution.execution_id,
        campaign,
        req.trace_id
      );

      const response = {
        success: true,
        message: 'Campaign execution resumed successfully',
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign execution resumed successfully', {
        campaign_id: campaignId,
        execution_id: pausedExecution.execution_id
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Campaign resume failed', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * POST /api/v2/campaigns/:campaignId/stop
   * Stop campaign execution
   */
  async stopCampaign(req: ValidatedRequest, res: Response): Promise<void> {
    const campaignId = req.validatedParams?.campaignId as UUID;
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign stop request received', {
      campaign_id: campaignId
    });

    try {
      // Find active or paused execution
      const executions = await this.executionService.getAllExecutions();
      const activeExecution = executions.find(e => 
        e.campaign_id === campaignId && 
        ['RUNNING', 'PAUSED', 'QUEUED'].includes(e.status)
      );

      if (!activeExecution) {
        res.status(400).json({
          success: false,
          error: {
            code: 'NO_ACTIVE_EXECUTION',
            message: 'No active execution found for this campaign'
          },
          timestamp: getCurrentTimestamp()
        });
        return;
      }

      await this.executionService.cancelExecution(activeExecution.execution_id, req.trace_id);

      // Update campaign status
      await this.campaignService.updateCampaign(
        campaignId,
        { status: 'PAUSED' as any },
        req.user_id || 'system',
        req.trace_id
      );

      const response = {
        success: true,
        message: 'Campaign execution stopped successfully',
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign execution stopped successfully', {
        campaign_id: campaignId,
        execution_id: activeExecution.execution_id
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Campaign stop failed', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/campaigns/count-by-status
   * Get campaign counts grouped by status
   */
  async getCampaignCountsByStatus(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
    requestLogger.info('Campaign counts by status request received');

    try {
      const counts = await this.campaignService.getCampaignCountByStatus();

      const response = {
        success: true,
        data: counts,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Campaign counts by status retrieved successfully', {
        status_counts: counts
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get campaign counts by status failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }

  /**
   * GET /api/v2/campaigns/stuck
   * Get stuck campaigns that need attention
   */
  async getStuckCampaigns(req: ValidatedRequest, res: Response): Promise<void> {
    const requestLogger = createRequestLogger(req.trace_id!, req.user_id);
    
      const timeoutMinutes = parseInt((req.query as any)['timeout_minutes'] as string) || 30;
    
    requestLogger.info('Get stuck campaigns request received', {
      timeout_minutes: timeoutMinutes
    });

    try {
      const stuckCampaigns = await this.campaignService.getStuckCampaigns(
        timeoutMinutes,
        req.trace_id
      );

      const response = {
        success: true,
        data: stuckCampaigns,
        message: `Found ${stuckCampaigns.length} stuck campaigns`,
        timestamp: getCurrentTimestamp()
      };

      requestLogger.info('Stuck campaigns retrieved successfully', {
        stuck_count: stuckCampaigns.length,
        timeout_minutes: timeoutMinutes
      });

      res.status(200).json(response);

    } catch (error) {
      requestLogger.error('Get stuck campaigns failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      sendErrorResponse(res, error, req.trace_id);
    }
  }
}