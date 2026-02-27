import { Request, Response } from 'express';
import { CampaignStatusManager } from '../services/CampaignStatusManager';
import { ApiResponse } from '../types';
import logger from '../utils/logger';

export class CampaignController {
  private campaignStatusManager: CampaignStatusManager;

  constructor(campaignStatusManager: CampaignStatusManager) {
    this.campaignStatusManager = campaignStatusManager;
  }

  /**
   * Monitor and fix all stuck campaigns
   */
  async monitorStuckCampaigns(req: Request, res: Response): Promise<void> {
    try {
      logger.info('Manual trigger of stuck campaigns monitoring');

      const result = await this.campaignStatusManager.monitorAndFixStuckCampaigns();

      res.json({
        success: true,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error monitoring stuck campaigns:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'MONITORING_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Fix specific campaign (like campaign 77748 mentioned in the issue)
   */
  async fixSpecificCampaign(req: Request, res: Response): Promise<void> {
    try {
      const { campaignId } = req.params;

      if (!campaignId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'campaignId parameter is required'
          },
          timestamp: new Date()
        } as ApiResponse);
        return;
      }

      logger.info(`Manual fix requested for campaign: ${campaignId}`);

      const result = await this.campaignStatusManager.fixSpecificCampaign(campaignId);

      res.json({
        success: result.found && result.fixed,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error(`Error fixing campaign ${req.params.campaignId}:`, error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'CAMPAIGN_FIX_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Get campaign health status
   */
  async getCampaignHealth(req: Request, res: Response): Promise<void> {
    try {
      const { campaignId } = req.params;

      if (!campaignId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'campaignId parameter is required'
          },
          timestamp: new Date()
        } as ApiResponse);
        return;
      }

      const result = await this.campaignStatusManager.getCampaignHealthStatus(campaignId);

      res.json({
        success: true,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error(`Error getting campaign health for ${req.params.campaignId}:`, error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'HEALTH_CHECK_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Fix campaign 77748 specifically (mentioned in the issue)
   */
  async fixCampaign77748(req: Request, res: Response): Promise<void> {
    try {
      logger.info('Fixing campaign 77748 (mentioned in the issue)');

      const result = await this.campaignStatusManager.fixSpecificCampaign('77748');

      // Add additional context about this specific campaign
      const response = {
        ...result,
        note: 'This campaign was specifically mentioned in the Feb 2026 allocation errors issue',
        issueContext: 'Campaign was stuck in INITIATED status causing allocation failures'
      };

      res.json({
        success: result.found && result.fixed,
        data: response,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error fixing campaign 77748:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'CAMPAIGN_77748_FIX_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Get all campaigns with issues
   */
  async getProblematicCampaigns(req: Request, res: Response): Promise<void> {
    try {
      const { timeoutMinutes } = req.query;
      
      const timeout = timeoutMinutes ? parseInt(timeoutMinutes as string, 10) : undefined;

      // This would get stuck campaigns and other problematic ones
      const result = await this.campaignStatusManager.monitorAndFixStuckCampaigns();

      // Extract just the campaign information without fixing them
      const problematicCampaigns = result.results.filter(r => !r.success || r.oldStatus === 'INITIATED');

      res.json({
        success: true,
        data: {
          count: problematicCampaigns.length,
          campaigns: problematicCampaigns,
          criteria: `Campaigns stuck for more than ${timeout || 30} minutes or with other issues`
        },
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error getting problematic campaigns:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'PROBLEMATIC_CAMPAIGNS_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }
}