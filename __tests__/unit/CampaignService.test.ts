import { CampaignService } from '@/services/CampaignService';
import { CampaignStatus, CampaignType, ServiceType } from '@/types';
import { ValidationError, NotFoundError, ConflictError } from '@/utils/errors';

describe('CampaignService', () => {
  let campaignService: CampaignService;

  beforeEach(() => {
    campaignService = new CampaignService();
  });

  describe('createCampaign', () => {
    it('should create a campaign successfully', async () => {
      const campaignRequest = {
        name: 'Test Campaign',
        description: 'Test campaign description',
        campaign_type: CampaignType.ACQUISITION,
        priority: 'MEDIUM' as any,
        service: ServiceType.EMAIL,
        target_audience: {
          total_count: 1000,
          filters: [{
            field: 'user_segment',
            operator: 'EQUALS' as any,
            value: 'premium'
          }],
          segments: ['premium_users']
        },
        configuration: {
          delivery_settings: {
            batch_size: 100,
            delay_between_batches_ms: 1000,
            max_concurrent_batches: 3
          }
        }
      };

      const result = await campaignService.createCampaign(
        campaignRequest,
        'test-user',
        'test-trace-id'
      );

      expect(result).toBeDefined();
      expect(result.campaign_id).toBeDefined();
      expect(result.name).toBe('Test Campaign');
      expect(result.status).toBe(CampaignStatus.DRAFT);
      expect(result.created_by).toBe('test-user');
      expect(result.target_audience.total_count).toBe(1000);
    });

    it('should throw ValidationError for invalid audience size', async () => {
      const campaignRequest = {
        name: 'Test Campaign',
        campaign_type: CampaignType.ACQUISITION,
        service: ServiceType.EMAIL,
        target_audience: {
          total_count: 2000000, // Exceeds maximum
          filters: [],
          segments: []
        },
        configuration: {}
      };

      await expect(
        campaignService.createCampaign(campaignRequest, 'test-user', 'test-trace-id')
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ConflictError for duplicate campaign name', async () => {
      const campaignRequest = {
        name: 'Duplicate Campaign',
        campaign_type: CampaignType.ACQUISITION,
        service: ServiceType.EMAIL,
        target_audience: {
          total_count: 1000,
          filters: [],
          segments: []
        },
        configuration: {}
      };

      // Create first campaign
      await campaignService.createCampaign(campaignRequest, 'test-user', 'test-trace-id');

      // Try to create duplicate
      await expect(
        campaignService.createCampaign(campaignRequest, 'test-user', 'test-trace-id')
      ).rejects.toThrow(ConflictError);
    });

    it('should sanitize campaign name and description', async () => {
      const campaignRequest = {
        name: '  Test Campaign with <script>alert("xss")</script>  ',
        description: 'Description with\x00control\x01characters\x1F',
        campaign_type: CampaignType.ACQUISITION,
        service: ServiceType.EMAIL,
        target_audience: {
          total_count: 1000,
          filters: [],
          segments: []
        },
        configuration: {}
      };

      const result = await campaignService.createCampaign(
        campaignRequest,
        'test-user',
        'test-trace-id'
      );

      expect(result.name).toBe('Test Campaign with scriptalert(xss)/script');
      expect(result.description).toBe('Description withcontrolcharacters');
    });
  });

  describe('getCampaign', () => {
    it('should retrieve an existing campaign', async () => {
      // Create a campaign first
      const campaignRequest = {
        name: 'Test Campaign',
        campaign_type: CampaignType.ACQUISITION,
        service: ServiceType.EMAIL,
        target_audience: {
          total_count: 1000,
          filters: [],
          segments: []
        },
        configuration: {}
      };

      const created = await campaignService.createCampaign(
        campaignRequest,
        'test-user',
        'test-trace-id'
      );

      const result = await campaignService.getCampaign(created.campaign_id, 'test-trace-id');

      expect(result).toEqual(created);
    });

    it('should throw NotFoundError for non-existent campaign', async () => {
      const nonExistentId = '550e8400-e29b-41d4-a716-446655440000';

      await expect(
        campaignService.getCampaign(nonExistentId, 'test-trace-id')
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('searchCampaigns', () => {
    beforeEach(async () => {
      // Create test campaigns
      const campaigns = [
        {
          name: 'Email Campaign 1',
          campaign_type: CampaignType.ACQUISITION,
          service: ServiceType.EMAIL,
          priority: 'HIGH' as any
        },
        {
          name: 'SMS Campaign 1',
          campaign_type: CampaignType.RETENTION,
          service: ServiceType.SMS,
          priority: 'MEDIUM' as any
        },
        {
          name: 'Email Campaign 2',
          campaign_type: CampaignType.ACQUISITION,
          service: ServiceType.EMAIL,
          priority: 'LOW' as any
        }
      ];

      for (const campaignData of campaigns) {
        await campaignService.createCampaign(
          {
            ...campaignData,
            target_audience: {
              total_count: 1000,
              filters: [],
              segments: []
            },
            configuration: {}
          },
          'test-user',
          'test-trace-id'
        );
      }
    });

    it('should return all campaigns with default parameters', async () => {
      const result = await campaignService.searchCampaigns({}, 'test-trace-id');

      expect(result.campaigns).toHaveLength(3);
      expect(result.pagination.total_count).toBe(3);
      expect(result.pagination.current_page).toBe(1);
    });

    it('should filter campaigns by service type', async () => {
      const result = await campaignService.searchCampaigns(
        { service: ServiceType.EMAIL },
        'test-trace-id'
      );

      expect(result.campaigns).toHaveLength(2);
      expect(result.campaigns.every(c => c.service === ServiceType.EMAIL)).toBe(true);
    });

    it('should filter campaigns by campaign type', async () => {
      const result = await campaignService.searchCampaigns(
        { campaign_type: CampaignType.RETENTION },
        'test-trace-id'
      );

      expect(result.campaigns).toHaveLength(1);
      expect(result.campaigns[0].campaign_type).toBe(CampaignType.RETENTION);
    });

    it('should apply pagination correctly', async () => {
      const result = await campaignService.searchCampaigns(
        { limit: 2, offset: 1 },
        'test-trace-id'
      );

      expect(result.campaigns).toHaveLength(2);
      expect(result.pagination.total_count).toBe(3);
      expect(result.pagination.current_page).toBe(2);
      expect(result.pagination.has_next).toBe(false);
      expect(result.pagination.has_previous).toBe(true);
    });

    it('should sort campaigns correctly', async () => {
      const result = await campaignService.searchCampaigns(
        { sort_by: 'name', sort_order: 'asc' },
        'test-trace-id'
      );

      expect(result.campaigns[0].name).toBe('Email Campaign 1');
      expect(result.campaigns[1].name).toBe('Email Campaign 2');
      expect(result.campaigns[2].name).toBe('SMS Campaign 1');
    });
  });

  describe('updateCampaign', () => {
    let campaignId: string;

    beforeEach(async () => {
      const campaignRequest = {
        name: 'Original Campaign',
        campaign_type: CampaignType.ACQUISITION,
        service: ServiceType.EMAIL,
        target_audience: {
          total_count: 1000,
          filters: [],
          segments: []
        },
        configuration: {}
      };

      const created = await campaignService.createCampaign(
        campaignRequest,
        'test-user',
        'test-trace-id'
      );
      campaignId = created.campaign_id;
    });

    it('should update campaign name', async () => {
      const updateRequest = { name: 'Updated Campaign Name' };

      const result = await campaignService.updateCampaign(
        campaignId,
        updateRequest,
        'test-user',
        'test-trace-id'
      );

      expect(result.name).toBe('Updated Campaign Name');
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should update campaign status', async () => {
      const updateRequest = { status: CampaignStatus.PENDING };

      const result = await campaignService.updateCampaign(
        campaignId,
        updateRequest,
        'test-user',
        'test-trace-id'
      );

      expect(result.status).toBe(CampaignStatus.PENDING);
    });

    it('should throw ValidationError for invalid status transition', async () => {
      // First update to completed
      await campaignService.updateCampaign(
        campaignId,
        { status: CampaignStatus.PENDING },
        'test-user',
        'test-trace-id'
      );

      await campaignService.updateCampaign(
        campaignId,
        { status: CampaignStatus.ACTIVE },
        'test-user',
        'test-trace-id'
      );

      await campaignService.updateCampaign(
        campaignId,
        { status: CampaignStatus.COMPLETED },
        'test-user',
        'test-trace-id'
      );

      // Try invalid transition from completed
      await expect(
        campaignService.updateCampaign(
          campaignId,
          { status: CampaignStatus.DRAFT },
          'test-user',
          'test-trace-id'
        )
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError when trying to modify completed campaign', async () => {
      // Set campaign to completed
      await campaignService.updateCampaign(
        campaignId,
        { status: CampaignStatus.PENDING },
        'test-user',
        'test-trace-id'
      );

      await campaignService.updateCampaign(
        campaignId,
        { status: CampaignStatus.ACTIVE },
        'test-user',
        'test-trace-id'
      );

      await campaignService.updateCampaign(
        campaignId,
        { status: CampaignStatus.COMPLETED },
        'test-user',
        'test-trace-id'
      );

      // Try to modify completed campaign
      await expect(
        campaignService.updateCampaign(
          campaignId,
          { name: 'New Name' },
          'test-user',
          'test-trace-id'
        )
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('deleteCampaign', () => {
    let campaignId: string;

    beforeEach(async () => {
      const campaignRequest = {
        name: 'Campaign to Delete',
        campaign_type: CampaignType.ACQUISITION,
        service: ServiceType.EMAIL,
        target_audience: {
          total_count: 1000,
          filters: [],
          segments: []
        },
        configuration: {}
      };

      const created = await campaignService.createCampaign(
        campaignRequest,
        'test-user',
        'test-trace-id'
      );
      campaignId = created.campaign_id;
    });

    it('should delete campaign successfully', async () => {
      await campaignService.deleteCampaign(campaignId, 'test-user', 'test-trace-id');

      const campaign = await campaignService.getCampaign(campaignId, 'test-trace-id');
      expect(campaign.status).toBe(CampaignStatus.CANCELLED);
      expect(campaign.completed_at).toBeInstanceOf(Date);
    });

    it('should throw ValidationError when trying to delete active campaign', async () => {
      // Make campaign active
      await campaignService.updateCampaign(
        campaignId,
        { status: CampaignStatus.PENDING },
        'test-user',
        'test-trace-id'
      );

      await campaignService.updateCampaign(
        campaignId,
        { status: CampaignStatus.ACTIVE },
        'test-user',
        'test-trace-id'
      );

      await expect(
        campaignService.deleteCampaign(campaignId, 'test-user', 'test-trace-id')
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('getCampaignStats', () => {
    let campaignId: string;

    beforeEach(async () => {
      const campaignRequest = {
        name: 'Stats Campaign',
        campaign_type: CampaignType.ACQUISITION,
        service: ServiceType.EMAIL,
        target_audience: {
          total_count: 1000,
          filters: [],
          segments: []
        },
        configuration: {}
      };

      const created = await campaignService.createCampaign(
        campaignRequest,
        'test-user',
        'test-trace-id'
      );
      campaignId = created.campaign_id;
    });

    it('should return campaign statistics', async () => {
      const stats = await campaignService.getCampaignStats(campaignId, 'test-trace-id');

      expect(stats).toHaveProperty('total_targeted');
      expect(stats).toHaveProperty('total_sent');
      expect(stats).toHaveProperty('success_rate');
      expect(stats).toHaveProperty('failure_rate');
      expect(stats.total_targeted).toBe(1000);
    });
  });

  describe('getStuckCampaigns', () => {
    it('should return empty array when no stuck campaigns exist', async () => {
      const stuckCampaigns = await campaignService.getStuckCampaigns(30, 'test-trace-id');
      expect(stuckCampaigns).toEqual([]);
    });

    // Note: Testing stuck campaigns would require mocking dates or using time travel
    // which is beyond the scope of this basic test suite
  });

  describe('getCampaignCountByStatus', () => {
    beforeEach(async () => {
      // Create campaigns with different statuses
      const campaignRequests = [
        {
          name: 'Draft Campaign',
          status: CampaignStatus.DRAFT,
          campaign_type: CampaignType.ACQUISITION,
          service: ServiceType.EMAIL
        },
        {
          name: 'Pending Campaign',
          status: CampaignStatus.DRAFT,
          campaign_type: CampaignType.RETENTION,
          service: ServiceType.SMS
        }
      ];

      for (const campaignData of campaignRequests) {
        await campaignService.createCampaign(
          {
            ...campaignData,
            target_audience: {
              total_count: 1000,
              filters: [],
              segments: []
            },
            configuration: {}
          },
          'test-user',
          'test-trace-id'
        );
      }
    });

    it('should return campaign counts by status', async () => {
      const counts = await campaignService.getCampaignCountByStatus();

      expect(counts).toHaveProperty(CampaignStatus.DRAFT);
      expect(counts[CampaignStatus.DRAFT]).toBe(2);
      expect(counts[CampaignStatus.ACTIVE]).toBe(0);
      expect(counts[CampaignStatus.COMPLETED]).toBe(0);
    });
  });
});