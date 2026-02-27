import request from 'supertest';
import express from 'express';
import { AllocationController } from '../../src/controllers/AllocationController';
import { AllocationProcessor } from '../../src/services/AllocationProcessor';
import { LoanBookService } from '../../src/services/LoanBookService';
import { AllocationPriority } from '../../src/types';

jest.mock('../../src/services/AllocationProcessor');
jest.mock('../../src/services/LoanBookService');

describe('AllocationController', () => {
  let app: express.Application;
  let allocationController: AllocationController;
  let mockAllocationProcessor: jest.Mocked<AllocationProcessor>;
  let mockLoanBookService: jest.Mocked<LoanBookService>;

  beforeEach(() => {
    mockAllocationProcessor = new AllocationProcessor({} as any, {} as any, {} as any) as jest.Mocked<AllocationProcessor>;
    mockLoanBookService = new LoanBookService({} as any, {} as any) as jest.Mocked<LoanBookService>;
    
    allocationController = new AllocationController(mockAllocationProcessor, mockLoanBookService);
    
    app = express();
    app.use(express.json());
    
    // Setup routes
    app.post('/allocations/process', (req, res) => allocationController.processAllocation(req, res));
    app.post('/allocations/validate', (req, res) => allocationController.preValidateApplications(req, res));
    app.get('/allocations/loan-book-id/:applicationId/validate', (req, res) => allocationController.validateLoanBookId(req, res));
  });

  describe('POST /allocations/process', () => {
    test('should process allocation successfully', async () => {
      // Arrange
      const requestBody = {
        applicationIds: ['APP001', 'APP002'],
        campaignId: 'CAMP001',
        requestedBy: 'test@paytm.com',
        priority: 'HIGH'
      };

      const mockResult = {
        success: true,
        results: [
          {
            applicationId: 'APP001',
            success: true,
            loanBookId: 'LB001',
            campaignId: 'CAMP001',
            processedAt: new Date()
          },
          {
            applicationId: 'APP002',
            success: true,
            loanBookId: 'LB002',
            campaignId: 'CAMP001',
            processedAt: new Date()
          }
        ],
        summary: {
          total: 2,
          successful: 2,
          failed: 0,
          errors: []
        }
      };

      mockAllocationProcessor.processAllocation.mockResolvedValue(mockResult);

      // Act
      const response = await request(app)
        .post('/allocations/process')
        .send(requestBody);

      // Assert
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.summary.successful).toBe(2);
      expect(mockAllocationProcessor.processAllocation).toHaveBeenCalledWith({
        applicationIds: ['APP001', 'APP002'],
        campaignId: 'CAMP001',
        requestedBy: 'test@paytm.com',
        priority: AllocationPriority.HIGH,
        metadata: undefined
      });
    });

    test('should return 400 when applicationIds is missing', async () => {
      // Arrange
      const requestBody = {
        campaignId: 'CAMP001'
      };

      // Act
      const response = await request(app)
        .post('/allocations/process')
        .send(requestBody);

      // Assert
      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_REQUEST');
      expect(response.body.error.message).toContain('applicationIds array is required');
    });

    test('should return 400 when campaignId is missing', async () => {
      // Arrange
      const requestBody = {
        applicationIds: ['APP001', 'APP002']
      };

      // Act
      const response = await request(app)
        .post('/allocations/process')
        .send(requestBody);

      // Assert
      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_REQUEST');
      expect(response.body.error.message).toContain('campaignId is required');
    });
  });

  describe('POST /allocations/validate', () => {
    test('should validate applications successfully', async () => {
      // Arrange
      const requestBody = {
        applicationIds: ['APP001', 'APP002']
      };

      const mockResult = {
        valid: ['APP001'],
        invalid: [
          {
            applicationId: 'APP002',
            reason: 'Loan book ID missing in LMS data',
            fixable: true
          }
        ],
        summary: {
          total: 2,
          valid: 1,
          invalid: 1,
          fixable: 1
        }
      };

      mockAllocationProcessor.preValidateApplications.mockResolvedValue(mockResult);

      // Act
      const response = await request(app)
        .post('/allocations/validate')
        .send(requestBody);

      // Assert
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.summary.valid).toBe(1);
      expect(response.body.data.summary.invalid).toBe(1);
    });
  });

  describe('GET /allocations/loan-book-id/:applicationId/validate', () => {
    test('should validate loan book ID successfully', async () => {
      // Arrange
      const applicationId = 'APP001';
      const mockResult = {
        valid: true,
        loanBookId: 'LB001'
      };

      mockLoanBookService.validateLoanBookId.mockResolvedValue(mockResult);

      // Act
      const response = await request(app)
        .get(`/allocations/loan-book-id/${applicationId}/validate`);

      // Assert
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.valid).toBe(true);
      expect(response.body.data.loanBookId).toBe('LB001');
      expect(mockLoanBookService.validateLoanBookId).toHaveBeenCalledWith(applicationId);
    });

    test('should return invalid when loan book ID validation fails', async () => {
      // Arrange
      const applicationId = 'APP002';
      const mockResult = {
        valid: false,
        reason: 'Application not found in LMS'
      };

      mockLoanBookService.validateLoanBookId.mockResolvedValue(mockResult);

      // Act
      const response = await request(app)
        .get(`/allocations/loan-book-id/${applicationId}/validate`);

      // Assert
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(false);
      expect(response.body.data.valid).toBe(false);
      expect(response.body.data.reason).toBe('Application not found in LMS');
    });
  });
});