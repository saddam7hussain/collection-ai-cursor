import {
  Campaign,
  CampaignRequest,
  CampaignUpdateRequest,
  CampaignSearchParams,
  CampaignResponse,
  CampaignStatus,
  UUID,
  PaginationInfo
} from '@/types';
import { 
  generateCampaignId, 
  getCurrentTimestamp,
  isExpired,
  formatPercentage 
} from '@/utils/helpers';
import { 
  NotFoundError,
  ValidationError,
  ConflictError,
  CampaignEngineError,
  ErrorCode 
} from '@/utils/errors';
import { 
  validateCampaignDates,
  validateCampaignStatusTransition,
  validateAudienceSize,
  sanitizeCampaignName,
  sanitizeDescription 
} from '@/utils/validation';
import { logger, createCampaignLogger } from '@/utils/logger';

/**
 * Campaign Service - Core business logic for campaign management
 * Handles CRUD operations, status management, and campaign lifecycle
 */
export class CampaignService {
  private campaigns: Map<UUID, Campaign> = new Map();
  
  /**
   * Create a new campaign
   */
  async createCampaign(
    request: CampaignRequest,
    userId: string,
    traceId?: UUID
  ): Promise<Campaign> {
    const campaignLogger = createCampaignLogger('new', traceId);
    
    campaignLogger.info('Creating new campaign', {
      campaign_name: request.name,
      campaign_type: request.campaign_type,
      service: request.service,
      user_id: userId
    });

    try {
      // Validate and sanitize input
      const sanitizedName = sanitizeCampaignName(request.name);
      const sanitizedDescription = request.description ? 
        sanitizeDescription(request.description) : undefined;

      // Validate audience size
      validateAudienceSize(request.target_audience.total_count, 1000000, traceId);

      // Validate dates if provided
      validateCampaignDates(request.scheduled_at, request.expires_at, traceId);

      // Check for duplicate campaign names (business rule)
      const existingCampaign = Array.from(this.campaigns.values())
        .find(c => c.name.toLowerCase() === sanitizedName.toLowerCase() && 
                  c.status !== CampaignStatus.CANCELLED);

      if (existingCampaign) {
        throw new ConflictError(
          `Campaign with name '${sanitizedName}' already exists`,
          { existing_campaign_id: existingCampaign.campaign_id },
          traceId
        );
      }

      // Generate campaign ID and timestamps
      const campaignId = generateCampaignId();
      const now = getCurrentTimestamp();
      
      // Create campaign object
      const campaign: Campaign = {
        campaign_id: campaignId,
        name: sanitizedName,
        description: sanitizedDescription,
        campaign_type: request.campaign_type,
        status: CampaignStatus.DRAFT,
        priority: request.priority || 'MEDIUM' as any,
        service: request.service,
        created_at: now,
        updated_at: now,
        created_by: userId,
        target_audience: request.target_audience,
        configuration: request.configuration,
        scheduled_at: request.scheduled_at ? new Date(request.scheduled_at) : undefined,
        expires_at: request.expires_at ? new Date(request.expires_at) : undefined,
        metrics: {
          total_targeted: request.target_audience!.total_count,
          total_sent: 0,
          total_delivered: 0,
          total_failed: 0,
          total_bounced: 0,
          success_rate: 0,
          failure_rate: 0,
          last_updated: now
        }
      };

      // Store campaign
      this.campaigns.set(campaignId, campaign);

      campaignLogger.info('Campaign created successfully', {
        campaign_id: campaignId,
        campaign_name: campaign.name,
        target_count: campaign.target_audience!.total_count
      });

      return campaign;

    } catch (error) {
      campaignLogger.error('Failed to create campaign', {
        error: error instanceof Error ? error.message : 'Unknown error',
        campaign_name: request.name
      });
      throw error;
    }
  }

  /**
   * Get campaign by ID
   */
  async getCampaign(campaignId: UUID, traceId?: UUID): Promise<Campaign> {
    const campaignLogger = createCampaignLogger(campaignId, traceId);
    
    campaignLogger.debug('Retrieving campaign', { campaign_id: campaignId });

    const campaign = this.campaigns.get(campaignId);
    if (!campaign) {
      throw new NotFoundError('Campaign', campaignId, traceId);
    }

    // Check if campaign is expired
    if (campaign.expires_at && isExpired(campaign.expires_at)) {
      campaignLogger.warn('Campaign has expired', {
        campaign_id: campaignId,
        expires_at: campaign.expires_at
      });
      
      // Auto-update status to expired if not already done
      if (campaign.status === CampaignStatus.ACTIVE) {
        campaign.status = CampaignStatus.TIMEOUT;
        campaign.updated_at = getCurrentTimestamp();
      }
    }

    return campaign;
  }

  /**
   * Search campaigns with filters and pagination
   */
  async searchCampaigns(
    searchParams: CampaignSearchParams,
    traceId?: UUID
  ): Promise<{ campaigns: Campaign[]; pagination: PaginationInfo }> {
    const searchLogger = logger.child({ trace_id: traceId });
    
    searchLogger.info('Searching campaigns', { search_params: searchParams });

    try {
      let filteredCampaigns = Array.from(this.campaigns.values());

      // Apply filters
      if (searchParams.campaign_id) {
        filteredCampaigns = filteredCampaigns.filter(c => c.campaign_id === searchParams.campaign_id);
      }

      if (searchParams.campaign_status) {
        filteredCampaigns = filteredCampaigns.filter(c => c.status === searchParams.campaign_status);
      }

      if (searchParams.campaign_type) {
        filteredCampaigns = filteredCampaigns.filter(c => c.campaign_type === searchParams.campaign_type);
      }

      if (searchParams.service) {
        filteredCampaigns = filteredCampaigns.filter(c => c.service === searchParams.service);
      }

      if (searchParams.priority) {
        filteredCampaigns = filteredCampaigns.filter(c => c.priority === searchParams.priority);
      }

      if (searchParams.created_by) {
        filteredCampaigns = filteredCampaigns.filter(c => c.created_by === searchParams.created_by);
      }

      if (searchParams.created_after) {
        const afterDate = new Date(searchParams.created_after);
        filteredCampaigns = filteredCampaigns.filter(c => c.created_at >= afterDate);
      }

      if (searchParams.created_before) {
        const beforeDate = new Date(searchParams.created_before);
        filteredCampaigns = filteredCampaigns.filter(c => c.created_at <= beforeDate);
      }

      // Sort campaigns
      const sortBy = searchParams.sort_by || 'created_at';
      const sortOrder = searchParams.sort_order || 'desc';
      
      filteredCampaigns.sort((a, b) => {
        let aValue: any, bValue: any;
        
        switch (sortBy) {
          case 'created_at':
            aValue = a.created_at;
            bValue = b.created_at;
            break;
          case 'updated_at':
            aValue = a.updated_at;
            bValue = b.updated_at;
            break;
          case 'name':
            aValue = a.name;
            bValue = b.name;
            break;
          case 'status':
            aValue = a.status;
            bValue = b.status;
            break;
          case 'priority':
            aValue = a.priority;
            bValue = b.priority;
            break;
          default:
            aValue = a.created_at;
            bValue = b.created_at;
        }

        if (typeof aValue === 'string') {
          return sortOrder === 'asc' ? 
            aValue.localeCompare(bValue) : 
            bValue.localeCompare(aValue);
        }

        if (aValue < bValue) return sortOrder === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortOrder === 'asc' ? 1 : -1;
        return 0;
      });

      // Apply pagination
      const totalCount = filteredCampaigns.length;
      const limit = searchParams.limit || 20;
      const offset = searchParams.offset || 0;
      const totalPages = Math.ceil(totalCount / limit);
      const currentPage = Math.floor(offset / limit) + 1;

      const paginatedCampaigns = filteredCampaigns.slice(offset, offset + limit);

      const pagination: PaginationInfo = {
        total_count: totalCount,
        page_size: limit,
        current_page: currentPage,
        total_pages: totalPages,
        has_next: offset + limit < totalCount,
        has_previous: offset > 0
      };

      searchLogger.info('Campaign search completed', {
        total_found: totalCount,
        returned_count: paginatedCampaigns.length,
        current_page: currentPage
      });

      return {
        campaigns: paginatedCampaigns,
        pagination
      };

    } catch (error) {
      searchLogger.error('Campaign search failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        search_params: searchParams
      });
      throw error;
    }
  }

  /**
   * Update campaign
   */
  async updateCampaign(
    campaignId: UUID,
    updateRequest: CampaignUpdateRequest,
    userId: string,
    traceId?: UUID
  ): Promise<Campaign> {
    const campaignLogger = createCampaignLogger(campaignId, traceId);
    
    campaignLogger.info('Updating campaign', {
      campaign_id: campaignId,
      update_fields: Object.keys(updateRequest),
      user_id: userId
    });

    try {
      const campaign = await this.getCampaign(campaignId, traceId);

      // Check if campaign can be modified
      if ([CampaignStatus.COMPLETED, CampaignStatus.CANCELLED].includes(campaign.status)) {
        throw new ValidationError(
          `Cannot modify campaign in ${campaign.status} status`,
          { current_status: campaign.status },
          traceId
        );
      }

      // Store original values for audit
      const originalValues = { ...campaign };

      // Validate status transition if status is being updated
      if (updateRequest.status && updateRequest.status !== campaign.status) {
        validateCampaignStatusTransition(campaign.status, updateRequest.status, traceId);
        campaign.status = updateRequest.status;

        // Update status-specific timestamps
        if (updateRequest.status === CampaignStatus.ACTIVE && !campaign.started_at) {
          campaign.started_at = getCurrentTimestamp();
        } else if (updateRequest.status === CampaignStatus.COMPLETED && !campaign.completed_at) {
          campaign.completed_at = getCurrentTimestamp();
        }
      }

      // Update other fields
      if (updateRequest.name) {
        campaign.name = sanitizeCampaignName(updateRequest.name);
      }

      if (updateRequest.description !== undefined) {
        campaign.description = updateRequest.description ? 
          sanitizeDescription(updateRequest.description) : undefined;
      }

      if (updateRequest.priority) {
        campaign.priority = updateRequest.priority;
      }

      if (updateRequest.configuration) {
        campaign.configuration = {
          ...campaign.configuration,
          ...updateRequest.configuration
        };
      }

      if (updateRequest.scheduled_at !== undefined) {
        campaign.scheduled_at = updateRequest.scheduled_at ? 
          new Date(updateRequest.scheduled_at) : undefined;
      }

      if (updateRequest.expires_at !== undefined) {
        campaign.expires_at = updateRequest.expires_at ? 
          new Date(updateRequest.expires_at) : undefined;
      }

      // Validate dates after update
      validateCampaignDates(campaign.scheduled_at, campaign.expires_at, traceId);

      // Update timestamp
      campaign.updated_at = getCurrentTimestamp();

      // Store updated campaign
      this.campaigns.set(campaignId, campaign);

      campaignLogger.info('Campaign updated successfully', {
        campaign_id: campaignId,
        updated_fields: Object.keys(updateRequest),
        new_status: campaign.status
      });

      return campaign;

    } catch (error) {
      campaignLogger.error('Failed to update campaign', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Delete/Cancel campaign
   */
  async deleteCampaign(campaignId: UUID, userId: string, traceId?: UUID): Promise<void> {
    const campaignLogger = createCampaignLogger(campaignId, traceId);
    
    campaignLogger.info('Deleting campaign', {
      campaign_id: campaignId,
      user_id: userId
    });

    try {
      const campaign = await this.getCampaign(campaignId, traceId);

      // Check if campaign can be deleted
      if (campaign.status === CampaignStatus.ACTIVE) {
        throw new ValidationError(
          'Cannot delete active campaign. Please pause or stop the campaign first.',
          { current_status: campaign.status },
          traceId
        );
      }

      // Mark as cancelled instead of hard delete
      campaign.status = CampaignStatus.CANCELLED;
      campaign.updated_at = getCurrentTimestamp();
      campaign.completed_at = getCurrentTimestamp();

      this.campaigns.set(campaignId, campaign);

      campaignLogger.info('Campaign deleted successfully', {
        campaign_id: campaignId,
        final_status: campaign.status
      });

    } catch (error) {
      campaignLogger.error('Failed to delete campaign', {
        campaign_id: campaignId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get campaign statistics
   */
  async getCampaignStats(campaignId: UUID, traceId?: UUID) {
    const campaign = await this.getCampaign(campaignId, traceId);
    
    if (!campaign.metrics) {
      return {
        total_targeted: campaign.target_audience!.total_count,
        total_sent: 0,
        total_delivered: 0,
        total_failed: 0,
        total_bounced: 0,
        success_rate: '0%',
        failure_rate: '0%'
      };
    }

    return {
      ...campaign.metrics,
      success_rate: formatPercentage(campaign.metrics.total_delivered, campaign.metrics.total_sent),
      failure_rate: formatPercentage(campaign.metrics.total_failed, campaign.metrics.total_sent)
    };
  }

  /**
   * Get stuck campaigns (for monitoring)
   */
  async getStuckCampaigns(timeoutMinutes: number = 30, traceId?: UUID): Promise<Campaign[]> {
    const logger = createCampaignLogger('monitoring', traceId);
    
    logger.info('Checking for stuck campaigns', { timeout_minutes: timeoutMinutes });

    const cutoffTime = new Date(Date.now() - timeoutMinutes * 60000);
    
    const stuckCampaigns = Array.from(this.campaigns.values()).filter(campaign => {
      // Check for campaigns that are in processing states but haven't been updated recently
      return (
        (campaign.status === CampaignStatus.PENDING || campaign.status === CampaignStatus.ACTIVE) &&
        campaign.updated_at < cutoffTime
      );
    });

    logger.info('Stuck campaigns found', {
      stuck_count: stuckCampaigns.length,
      stuck_campaign_ids: stuckCampaigns.map(c => c.campaign_id)
    });

    return stuckCampaigns;
  }

  /**
   * Get all campaigns (for admin/debug purposes)
   */
  async getAllCampaigns(): Promise<Campaign[]> {
    return Array.from(this.campaigns.values());
  }

  /**
   * Get campaign count by status
   */
  async getCampaignCountByStatus(): Promise<Record<CampaignStatus, number>> {
    const campaigns = Array.from(this.campaigns.values());
    const counts = {} as Record<CampaignStatus, number>;

    // Initialize all statuses with 0
    Object.values(CampaignStatus).forEach(status => {
      counts[status] = 0;
    });

    // Count campaigns by status
    campaigns.forEach(campaign => {
      counts[campaign.status]++;
    });

    return counts;
  }
}