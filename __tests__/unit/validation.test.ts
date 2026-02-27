import {
  extractAndValidateSearchParams,
  validateCampaignCreate,
  validateCampaignUpdate,
  sanitizeCampaignName,
  sanitizeDescription
} from '@/utils/validation';
import { ValidationError } from '@/utils/errors';
import { CampaignType, ServiceType } from '@/types';

describe('Validation Utils', () => {
  describe('extractAndValidateSearchParams', () => {
    it('should handle standard parameter names', () => {
      const query = {
        campaign_id: '550e8400-e29b-41d4-a716-446655440000',
        campaign_status: 'ACTIVE',
        service: 'EMAIL',
        limit: '10',
        offset: '20'
      };

      const result = extractAndValidateSearchParams(query, 'test-trace-id');

      expect(result.campaign_id).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(result.campaign_status).toBe('ACTIVE');
      expect(result.service).toBe('EMAIL');
      expect(result.limit).toBe(10);
      expect(result.offset).toBe(20);
    });

    it('should handle alternative parameter names (camelCase)', () => {
      const query = {
        campaignId: '550e8400-e29b-41d4-a716-446655440000',
        campaignStatus: 'ACTIVE',
        serviceType: 'EMAIL',
        pageSize: '10'
      };

      const result = extractAndValidateSearchParams(query, 'test-trace-id');

      expect(result.campaign_id).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(result.campaign_status).toBe('ACTIVE');
      expect(result.service).toBe('EMAIL');
      expect(result.limit).toBe(10);
    });

    it('should handle legacy parameter names', () => {
      const query = {
        id: '550e8400-e29b-41d4-a716-446655440000',
        status: 'ACTIVE',
        type: 'ACQUISITION',
        userId: 'test-user',
        fromDate: '2026-01-01T00:00:00Z',
        toDate: '2026-12-31T23:59:59Z'
      };

      const result = extractAndValidateSearchParams(query, 'test-trace-id');

      expect(result.campaign_id).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(result.campaign_status).toBe('ACTIVE');
      expect(result.campaign_type).toBe('ACQUISITION');
      expect(result.created_by).toBe('test-user');
      expect(result.created_after).toBeInstanceOf(Date);
      expect(result.created_before).toBeInstanceOf(Date);
    });

    it('should handle mixed parameter naming conventions', () => {
      const query = {
        campaign_id: '550e8400-e29b-41d4-a716-446655440000', // snake_case
        campaignStatus: 'ACTIVE', // camelCase
        service: 'EMAIL', // standard
        userId: 'test-user', // camelCase
        sort_by: 'created_at', // snake_case
        sortOrder: 'desc' // camelCase
      };

      const result = extractAndValidateSearchParams(query, 'test-trace-id');

      expect(result.campaign_id).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(result.campaign_status).toBe('ACTIVE');
      expect(result.service).toBe('EMAIL');
      expect(result.created_by).toBe('test-user');
      expect(result.sort_by).toBe('created_at');
      expect(result.sort_order).toBe('desc');
    });

    it('should apply default values for pagination', () => {
      const query = {};

      const result = extractAndValidateSearchParams(query, 'test-trace-id');

      expect(result.limit).toBe(20);
      expect(result.offset).toBe(0);
      expect(result.sort_by).toBe('created_at');
      expect(result.sort_order).toBe('desc');
    });

    it('should validate enum values', () => {
      const query = {
        campaign_status: 'INVALID_STATUS',
        service: 'INVALID_SERVICE'
      };

      expect(() => {
        extractAndValidateSearchParams(query, 'test-trace-id');
      }).toThrow(ValidationError);
    });

    it('should validate numeric parameters', () => {
      const query = {
        limit: 'invalid_number',
        offset: '-5'
      };

      expect(() => {
        extractAndValidateSearchParams(query, 'test-trace-id');
      }).toThrow(ValidationError);
    });

    it('should validate date parameters', () => {
      const query = {
        created_after: 'invalid_date',
        created_before: 'not-a-date'
      };

      expect(() => {
        extractAndValidateSearchParams(query, 'test-trace-id');
      }).toThrow(ValidationError);
    });

    it('should handle empty query parameters', () => {
      const query = {
        campaign_id: '',
        campaign_status: '',
        limit: '',
        offset: ''
      };

      const result = extractAndValidateSearchParams(query, 'test-trace-id');

      // Empty strings should be filtered out, defaults should apply
      expect(result.campaign_id).toBeUndefined();
      expect(result.campaign_status).toBeUndefined();
      expect(result.limit).toBe(20);
      expect(result.offset).toBe(0);
    });
  });

  describe('validateCampaignCreate', () => {
    const validCampaignData = {
      name: 'Test Campaign',
      description: 'Test campaign description',
      campaign_type: CampaignType.ACQUISITION,
      priority: 'MEDIUM',
      service: ServiceType.EMAIL,
      target_audience: {
        total_count: 1000,
        filters: [{
          field: 'user_segment',
          operator: 'EQUALS',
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

    it('should validate correct campaign data', () => {
      const result = validateCampaignCreate(validCampaignData, 'test-trace-id');

      expect(result.name).toBe('Test Campaign');
      expect(result.campaign_type).toBe(CampaignType.ACQUISITION);
      expect(result.service).toBe(ServiceType.EMAIL);
      expect(result.target_audience.total_count).toBe(1000);
    });

    it('should throw ValidationError for missing required fields', () => {
      const invalidData = { ...validCampaignData };
      delete (invalidData as any).name;

      expect(() => {
        validateCampaignCreate(invalidData, 'test-trace-id');
      }).toThrow(ValidationError);
    });

    it('should throw ValidationError for invalid enum values', () => {
      const invalidData = {
        ...validCampaignData,
        campaign_type: 'INVALID_TYPE',
        service: 'INVALID_SERVICE'
      };

      expect(() => {
        validateCampaignCreate(invalidData, 'test-trace-id');
      }).toThrow(ValidationError);
    });

    it('should apply default values', () => {
      const minimalData = {
        name: 'Minimal Campaign',
        campaign_type: CampaignType.ACQUISITION,
        service: ServiceType.EMAIL,
        target_audience: {
          total_count: 1000,
          filters: [{
            field: 'user_segment',
            operator: 'EQUALS',
            value: 'premium'
          }]
        },
        configuration: {}
      };

      const result = validateCampaignCreate(minimalData, 'test-trace-id');

      expect(result.priority).toBe('MEDIUM'); // Default value
      expect(result.target_audience.segments).toEqual([]); // Default empty array
    });

    it('should validate nested objects', () => {
      const invalidData = {
        ...validCampaignData,
        target_audience: {
          total_count: 0, // Invalid: must be at least 1
          filters: [],
          segments: []
        }
      };

      expect(() => {
        validateCampaignCreate(invalidData, 'test-trace-id');
      }).toThrow(ValidationError);
    });
  });

  describe('validateCampaignUpdate', () => {
    it('should validate partial update data', () => {
      const updateData = {
        name: 'Updated Campaign Name',
        description: 'Updated description'
      };

      const result = validateCampaignUpdate(updateData, 'test-trace-id');

      expect(result.name).toBe('Updated Campaign Name');
      expect(result.description).toBe('Updated description');
      expect(result.status).toBeUndefined(); // Not provided
    });

    it('should validate status updates', () => {
      const updateData = {
        status: 'ACTIVE'
      };

      const result = validateCampaignUpdate(updateData, 'test-trace-id');

      expect(result.status).toBe('ACTIVE');
    });

    it('should throw ValidationError for invalid status', () => {
      const updateData = {
        status: 'INVALID_STATUS'
      };

      expect(() => {
        validateCampaignUpdate(updateData, 'test-trace-id');
      }).toThrow(ValidationError);
    });

    it('should validate partial configuration updates', () => {
      const updateData = {
        configuration: {
          delivery_settings: {
            batch_size: 200
          }
        }
      };

      const result = validateCampaignUpdate(updateData, 'test-trace-id');

      expect(result.configuration?.delivery_settings?.batch_size).toBe(200);
    });

    it('should handle empty update data', () => {
      const updateData = {};

      // Should not throw error for empty updates
      const result = validateCampaignUpdate(updateData, 'test-trace-id');

      expect(Object.keys(result)).toHaveLength(0);
    });
  });

  describe('sanitizeCampaignName', () => {
    it('should remove dangerous characters', () => {
      const dangerousName = 'Campaign <script>alert("xss")</script>';
      const result = sanitizeCampaignName(dangerousName);

      expect(result).toBe('Campaign scriptalert(xss)script');
    });

    it('should trim whitespace', () => {
      const nameWithSpaces = '   Campaign Name   ';
      const result = sanitizeCampaignName(nameWithSpaces);

      expect(result).toBe('Campaign Name');
    });

    it('should limit length', () => {
      const longName = 'A'.repeat(300);
      const result = sanitizeCampaignName(longName);

      expect(result.length).toBe(200);
    });

    it('should preserve safe characters', () => {
      const safeName = 'Campaign-Name_123 (v2.0).Final';
      const result = sanitizeCampaignName(safeName);

      expect(result).toBe('Campaign-Name_123 (v2.0).Final');
    });
  });

  describe('sanitizeDescription', () => {
    it('should remove control characters', () => {
      const descWithControlChars = 'Description\x00with\x01control\x1Fcharacters';
      const result = sanitizeDescription(descWithControlChars);

      expect(result).toBe('Descriptionwithcontrolcharacters');
    });

    it('should limit length to 1000 characters', () => {
      const longDesc = 'A'.repeat(1500);
      const result = sanitizeDescription(longDesc);

      expect(result.length).toBe(1000);
    });

    it('should trim whitespace', () => {
      const descWithSpaces = '   Description   ';
      const result = sanitizeDescription(descWithSpaces);

      expect(result).toBe('Description');
    });
  });

  describe('Error handling with trace IDs', () => {
    it('should include trace ID in validation errors', () => {
      const traceId = 'test-trace-123';

      try {
        extractAndValidateSearchParams({ campaign_status: 'INVALID' }, traceId);
        fail('Should have thrown ValidationError');
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).traceId).toBe(traceId);
      }
    });

    it('should work without trace ID', () => {
      const query = { campaign_status: 'ACTIVE' };

      // Should not throw when no trace ID provided
      const result = extractAndValidateSearchParams(query);

      expect(result.campaign_status).toBe('ACTIVE');
    });
  });
});