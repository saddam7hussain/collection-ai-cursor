import { LoanBookService } from '../../src/services/LoanBookService';
import { LMSApiClient } from '../../src/services/LMSApiClient';
import { CMApiClient } from '../../src/services/CMApiClient';

// Mock the API clients
jest.mock('../../src/services/LMSApiClient');
jest.mock('../../src/services/CMApiClient');

describe('LoanBookService', () => {
  let loanBookService: LoanBookService;
  let mockLMSClient: jest.Mocked<LMSApiClient>;
  let mockCMClient: jest.Mocked<CMApiClient>;

  beforeEach(() => {
    mockLMSClient = new LMSApiClient() as jest.Mocked<LMSApiClient>;
    mockCMClient = new CMApiClient() as jest.Mocked<CMApiClient>;
    loanBookService = new LoanBookService(mockLMSClient, mockCMClient);
  });

  describe('validateLoanBookId', () => {
    test('should return valid when application has loan book ID', async () => {
      // Arrange
      const applicationId = 'APP001';
      const mockLMSData = {
        applicationId: 'APP001',
        loanBookId: 'LB001',
        productCode: 'PERSONAL_LOAN',
        lenderCode: 'SMFG',
        isActive: true,
        lastSyncedAt: new Date()
      };

      mockLMSClient.getApplicationData.mockResolvedValue(mockLMSData);

      // Act
      const result = await loanBookService.validateLoanBookId(applicationId);

      // Assert
      expect(result.valid).toBe(true);
      expect(result.loanBookId).toBe('LB001');
      expect(result.reason).toBeUndefined();
      expect(mockLMSClient.getApplicationData).toHaveBeenCalledWith(applicationId);
    });

    test('should return invalid when application not found in LMS', async () => {
      // Arrange
      const applicationId = 'APP002';
      mockLMSClient.getApplicationData.mockResolvedValue(null);

      // Act
      const result = await loanBookService.validateLoanBookId(applicationId);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.loanBookId).toBeUndefined();
      expect(result.reason).toBe('Application not found in LMS');
    });

    test('should return invalid when loan book ID is missing', async () => {
      // Arrange
      const applicationId = 'APP003';
      const mockLMSData = {
        applicationId: 'APP003',
        loanBookId: '',
        productCode: 'PERSONAL_LOAN',
        lenderCode: 'SMFG',
        isActive: true,
        lastSyncedAt: new Date()
      };

      mockLMSClient.getApplicationData.mockResolvedValue(mockLMSData);

      // Act
      const result = await loanBookService.validateLoanBookId(applicationId);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('Loan book ID missing in LMS data');
    });

    test('should return invalid when application is not active', async () => {
      // Arrange
      const applicationId = 'APP004';
      const mockLMSData = {
        applicationId: 'APP004',
        loanBookId: 'LB004',
        productCode: 'PERSONAL_LOAN',
        lenderCode: 'SMFG',
        isActive: false,
        lastSyncedAt: new Date()
      };

      mockLMSClient.getApplicationData.mockResolvedValue(mockLMSData);

      // Act
      const result = await loanBookService.validateLoanBookId(applicationId);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('Application is not active in LMS');
    });
  });

  describe('ensureLoanBookIdForAllocation', () => {
    test('should return ready when validation passes', async () => {
      // Arrange
      const applicationId = 'APP001';
      const mockLMSData = {
        applicationId: 'APP001',
        loanBookId: 'LB001',
        productCode: 'PERSONAL_LOAN',
        lenderCode: 'SMFG',
        isActive: true,
        lastSyncedAt: new Date()
      };

      mockLMSClient.getApplicationData.mockResolvedValue(mockLMSData);

      // Act
      const result = await loanBookService.ensureLoanBookIdForAllocation(applicationId);

      // Assert
      expect(result.ready).toBe(true);
      expect(result.loanBookId).toBe('LB001');
      expect(result.errorMessage).toBeUndefined();
    });

    test('should attempt sync when initial validation fails', async () => {
      // Arrange
      const applicationId = 'APP002';
      
      // First call returns null (not found), second call returns data after sync
      mockLMSClient.getApplicationData
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          applicationId: 'APP002',
          loanBookId: 'LB002',
          productCode: 'PERSONAL_LOAN',
          lenderCode: 'SMFG',
          isActive: true,
          lastSyncedAt: new Date()
        });

      mockCMClient.getApplicationData.mockResolvedValue(null);
      mockCMClient.createApplication.mockResolvedValue(true);

      // Act
      const result = await loanBookService.ensureLoanBookIdForAllocation(applicationId);

      // Assert
      expect(result.ready).toBe(true);
      expect(result.loanBookId).toBe('LB002');
      expect(mockLMSClient.getApplicationData).toHaveBeenCalledTimes(2);
    });
  });

  describe('fixMissingLoanBookIds', () => {
    test('should fix missing loan book IDs for SMFG personal loans', async () => {
      // Arrange
      const mockProblematicApps = [
        { applicationId: 'APP001', productType: 'PERSONAL_LOAN', lenderCode: 'SMFG' },
        { applicationId: 'APP002', productType: 'PERSONAL_LOAN', lenderCode: 'SMFG' }
      ];

      mockCMClient.findApplicationsWithoutLoanBookId.mockResolvedValue(mockProblematicApps);

      // Mock successful validation for first app
      mockLMSClient.getApplicationData
        .mockResolvedValueOnce({
          applicationId: 'APP001',
          loanBookId: 'LB001',
          productCode: 'PERSONAL_LOAN',
          lenderCode: 'SMFG',
          isActive: true,
          lastSyncedAt: new Date()
        })
        .mockResolvedValueOnce(null); // Second app not found

      mockCMClient.updateApplicationLoanBookId.mockResolvedValue(true);

      // Act
      const result = await loanBookService.fixMissingLoanBookIds('PERSONAL_LOAN', 'SMFG');

      // Assert
      expect(result.processed).toBe(2);
      expect(result.fixed).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].applicationId).toBe('APP002');
    });
  });
});