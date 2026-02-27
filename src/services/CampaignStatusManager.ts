import { CampaignInfo, CampaignStatus } from '../types';
import { CMApiClient } from './CMApiClient';
import { config } from '../config';
import logger from '../utils/logger';

export class CampaignStatusManager {
  private cmClient: CMApiClient;

  constructor(cmClient: CMApiClient) {
    this.cmClient = cmClient;
  }

  /**
   * Monitors and fixes stuck campaigns
   */
  async monitorAndFixStuckCampaigns(): Promise<{
    checked: number;
    fixed: number;
    failed: number;
    results: Array<{
      campaignId: string;
      oldStatus: CampaignStatus;
      newStatus: CampaignStatus;
      action: string;
      success: boolean;
      errorMessage?: string;
    }>;
  }> {
    logger.info('Starting stuck campaigns monitoring and fix process');

    const results: Array<{
      campaignId: string;
      oldStatus: CampaignStatus;
      newStatus: CampaignStatus;
      action: string;
      success: boolean;
      errorMessage?: string;
    }> = [];

    try {
      // Get stuck campaigns
      const stuckCampaigns = await this.cmClient.getStuckCampaigns(config.campaign.timeoutMinutes);
      logger.info(`Found ${stuckCampaigns.length} stuck campaigns`);

      for (const campaign of stuckCampaigns) {
        try {
          const fixResult = await this.fixStuckCampaign(campaign);
          results.push(fixResult);
        } catch (error) {
          logger.error(`Error fixing stuck campaign ${campaign.campaignId}:`, error);
          results.push({
            campaignId: campaign.campaignId,
            oldStatus: campaign.status,
            newStatus: campaign.status,
            action: 'FIX_ATTEMPT',
            success: false,
            errorMessage: error instanceof Error ? error.message : 'Unknown fix error'
          });
        }
      }

      const summary = {
        checked: stuckCampaigns.length,
        fixed: results.filter(r => r.success).length,
        failed: results.filter(r => !r.success).length,
        results
      };

      logger.info('Stuck campaigns monitoring completed:', {
        checked: summary.checked,
        fixed: summary.fixed,
        failed: summary.failed
      });

      return summary;

    } catch (error) {
      logger.error('Error during stuck campaigns monitoring:', error);
      throw error;
    }
  }

  /**
   * Fixes a specific stuck campaign
   */
  async fixStuckCampaign(campaign: CampaignInfo): Promise<{
    campaignId: string;
    oldStatus: CampaignStatus;
    newStatus: CampaignStatus;
    action: string;
    success: boolean;
    errorMessage?: string;
  }> {
    logger.info(`Fixing stuck campaign: ${campaign.campaignId}`);

    const fixResult = {
      campaignId: campaign.campaignId,
      oldStatus: campaign.status,
      newStatus: campaign.status,
      action: '',
      success: false,
      errorMessage: undefined as string | undefined
    };

    try {
      // Determine the appropriate action based on campaign status and age
      const action = this.determineFixAction(campaign);
      fixResult.action = action;

      switch (action) {
        case 'MARK_AS_TIMEOUT':
          fixResult.newStatus = CampaignStatus.TIMEOUT;
          fixResult.success = await this.cmClient.updateCampaignStatus(
            campaign.campaignId,
            CampaignStatus.TIMEOUT,
            `Campaign timed out after ${this.getAgeInMinutes(campaign)} minutes`
          );
          break;

        case 'MARK_AS_FAILED':
          fixResult.newStatus = CampaignStatus.FAILED;
          fixResult.success = await this.cmClient.updateCampaignStatus(
            campaign.campaignId,
            CampaignStatus.FAILED,
            `Campaign marked as failed due to prolonged INITIATED status`
          );
          break;

        case 'RETRY_PROCESSING':
          fixResult.newStatus = CampaignStatus.PROCESSING;
          fixResult.success = await this.cmClient.updateCampaignStatus(
            campaign.campaignId,
            CampaignStatus.PROCESSING,
            'Retrying stuck campaign processing'
          );
          break;

        case 'FORCE_COMPLETE':
          fixResult.newStatus = CampaignStatus.COMPLETED;
          fixResult.success = await this.cmClient.updateCampaignStatus(
            campaign.campaignId,
            CampaignStatus.COMPLETED,
            'Forced completion of stuck campaign'
          );
          break;

        default:
          fixResult.errorMessage = `Unknown fix action: ${action}`;
      }

      if (fixResult.success) {
        logger.info(`Successfully fixed stuck campaign ${campaign.campaignId}: ${fixResult.oldStatus} -> ${fixResult.newStatus}`);
      } else {
        logger.warn(`Failed to fix stuck campaign ${campaign.campaignId}: ${fixResult.errorMessage}`);
      }

    } catch (error) {
      fixResult.errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error(`Error fixing stuck campaign ${campaign.campaignId}:`, error);
    }

    return fixResult;
  }

  /**
   * Fixes a specific campaign by campaign ID (like campaign 77748 mentioned in the issue)
   */
  async fixSpecificCampaign(campaignId: string): Promise<{
    campaignId: string;
    found: boolean;
    fixed: boolean;
    oldStatus?: CampaignStatus;
    newStatus?: CampaignStatus;
    action?: string;
    errorMessage?: string;
  }> {
    logger.info(`Fixing specific campaign: ${campaignId}`);

    try {
      // Get campaign details
      const campaign = await this.cmClient.getCampaignDetails(campaignId);
      
      if (!campaign) {
        logger.warn(`Campaign not found: ${campaignId}`);
        return {
          campaignId,
          found: false,
          fixed: false,
          errorMessage: 'Campaign not found'
        };
      }

      // Check if the campaign is stuck
      if (campaign.status !== CampaignStatus.INITIATED) {
        logger.info(`Campaign ${campaignId} is not stuck (status: ${campaign.status})`);
        return {
          campaignId,
          found: true,
          fixed: false,
          oldStatus: campaign.status,
          newStatus: campaign.status,
          errorMessage: 'Campaign is not stuck'
        };
      }

      // Fix the campaign
      const fixResult = await this.fixStuckCampaign(campaign);

      return {
        campaignId,
        found: true,
        fixed: fixResult.success,
        oldStatus: fixResult.oldStatus,
        newStatus: fixResult.newStatus,
        action: fixResult.action,
        errorMessage: fixResult.errorMessage
      };

    } catch (error) {
      logger.error(`Error fixing specific campaign ${campaignId}:`, error);
      return {
        campaignId,
        found: false,
        fixed: false,
        errorMessage: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Gets campaign health status
   */
  async getCampaignHealthStatus(campaignId: string): Promise<{
    campaignId: string;
    status: CampaignStatus;
    isHealthy: boolean;
    ageInMinutes: number;
    recommendations: string[];
  }> {
    logger.debug(`Checking campaign health: ${campaignId}`);

    try {
      const campaign = await this.cmClient.getCampaignDetails(campaignId);
      
      if (!campaign) {
        return {
          campaignId,
          status: CampaignStatus.FAILED,
          isHealthy: false,
          ageInMinutes: 0,
          recommendations: ['Campaign not found - may need recreation']
        };
      }

      const ageInMinutes = this.getAgeInMinutes(campaign);
      const recommendations: string[] = [];
      let isHealthy = true;

      // Analyze campaign health
      switch (campaign.status) {
        case CampaignStatus.INITIATED:
          if (ageInMinutes > config.campaign.timeoutMinutes) {
            isHealthy = false;
            recommendations.push(`Campaign has been in INITIATED status for ${ageInMinutes} minutes`);
            recommendations.push('Consider marking as timeout or failed');
          } else if (ageInMinutes > config.campaign.timeoutMinutes / 2) {
            recommendations.push('Campaign is taking longer than expected');
          }
          break;

        case CampaignStatus.PROCESSING:
          if (ageInMinutes > config.campaign.timeoutMinutes * 2) {
            isHealthy = false;
            recommendations.push('Campaign has been processing for too long');
            recommendations.push('Consider checking for processing issues');
          }
          break;

        case CampaignStatus.FAILED:
          isHealthy = false;
          recommendations.push('Campaign has failed');
          if (campaign.errorMessage) {
            recommendations.push(`Error: ${campaign.errorMessage}`);
          }
          break;

        case CampaignStatus.TIMEOUT:
          isHealthy = false;
          recommendations.push('Campaign has timed out');
          break;

        case CampaignStatus.COMPLETED:
          // Campaign is healthy
          break;

        default:
          isHealthy = false;
          recommendations.push('Unknown campaign status');
      }

      return {
        campaignId,
        status: campaign.status,
        isHealthy,
        ageInMinutes,
        recommendations
      };

    } catch (error) {
      logger.error(`Error checking campaign health ${campaignId}:`, error);
      
      return {
        campaignId,
        status: CampaignStatus.FAILED,
        isHealthy: false,
        ageInMinutes: 0,
        recommendations: [`Health check failed: ${error instanceof Error ? error.message : 'Unknown error'}`]
      };
    }
  }

  /**
   * Schedules regular monitoring of campaigns
   */
  startMonitoring(): void {
    logger.info('Starting campaign status monitoring service');

    const monitoringInterval = config.campaign.statusCheckIntervalMs;

    const monitor = async () => {
      try {
        logger.debug('Running scheduled campaign monitoring');
        await this.monitorAndFixStuckCampaigns();
      } catch (error) {
        logger.error('Error during scheduled campaign monitoring:', error);
      }
    };

    // Run initial monitoring
    monitor();

    // Schedule periodic monitoring
    setInterval(monitor, monitoringInterval);

    logger.info(`Campaign monitoring scheduled every ${monitoringInterval / 1000} seconds`);
  }

  private determineFixAction(campaign: CampaignInfo): string {
    const ageInMinutes = this.getAgeInMinutes(campaign);
    const retryCount = campaign.retryCount || 0;

    // Logic to determine the best fix action
    if (ageInMinutes > config.campaign.timeoutMinutes * 2) {
      // Campaign is very old, mark as timeout
      return 'MARK_AS_TIMEOUT';
    } else if (retryCount > 2 || campaign.errorMessage) {
      // Campaign has been retried multiple times or has errors
      return 'MARK_AS_FAILED';
    } else if (ageInMinutes > config.campaign.timeoutMinutes && retryCount < 2) {
      // Campaign is stuck but can be retried
      return 'RETRY_PROCESSING';
    } else {
      // Default action for edge cases
      return 'MARK_AS_FAILED';
    }
  }

  private getAgeInMinutes(campaign: CampaignInfo): number {
    const now = new Date();
    const createdAt = campaign.createdAt;
    return Math.floor((now.getTime() - createdAt.getTime()) / (1000 * 60));
  }
}