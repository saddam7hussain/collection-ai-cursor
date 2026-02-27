import axios, { AxiosInstance, AxiosResponse } from 'axios';
import { CMApplicationData, CMApiResponse, CampaignInfo, CampaignStatus, AllocationStatus } from '../types';
import { config } from '../config';
import logger from '../utils/logger';

export class CMApiClient {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: config.creditMate.baseUrl,
      timeout: config.creditMate.timeout,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': config.creditMate.apiKey,
        'Authorization': `Bearer ${config.creditMate.apiSecret}`
      }
    });

    this.setupInterceptors();
  }

  /**
   * Retrieves application data from Credit Mate platform
   */
  async getApplicationData(applicationId: string): Promise<CMApplicationData | null> {
    logger.debug(`Fetching application data from CM: ${applicationId}`);

    try {
      const response: AxiosResponse<CMApiResponse> = await this.client.get(
        `/applications/${applicationId}`
      );

      if (!response.data.success || !response.data.payload) {
        logger.warn(`Application not found in CM: ${applicationId}`);
        return null;
      }

      const rawData = response.data.payload;

      const applicationData: CMApplicationData = {
        applicationId: rawData.application_id || applicationId,
        loanBookId: rawData.loan_book_id || rawData.loanBookId,
        allocationStatus: this.mapAllocationStatus(rawData.allocation_status || rawData.allocationStatus),
        campaigns: this.mapCampaigns(rawData.campaigns || []),
        lastSyncedAt: new Date(),
        syncErrors: rawData.sync_errors || rawData.syncErrors || []
      };

      logger.debug(`Successfully retrieved application data from CM: ${applicationId}`, {
        hasLoanBookId: !!applicationData.loanBookId,
        allocationStatus: applicationData.allocationStatus,
        campaignCount: applicationData.campaigns.length
      });

      return applicationData;

    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 404) {
          logger.warn(`Application not found in CM: ${applicationId}`);
          return null;
        }
        
        logger.error(`CM API error for application ${applicationId}:`, {
          status: error.response?.status,
          message: error.message,
          data: error.response?.data
        });
      } else {
        logger.error(`Unexpected error fetching application from CM ${applicationId}:`, error);
      }
      
      throw error;
    }
  }

  /**
   * Creates a new application in Credit Mate platform
   */
  async createApplication(data: {
    applicationId: string;
    loanBookId: string;
    productCode: string;
    lenderCode: string;
  }): Promise<boolean> {
    logger.debug(`Creating application in CM: ${data.applicationId}`);

    try {
      const response: AxiosResponse<CMApiResponse> = await this.client.post('/applications', {
        application_id: data.applicationId,
        loan_book_id: data.loanBookId,
        product_code: data.productCode,
        lender_code: data.lenderCode,
        allocation_status: 'NOT_ALLOCATED'
      });

      if (response.data.success) {
        logger.info(`Successfully created application in CM: ${data.applicationId}`);
        return true;
      } else {
        logger.warn(`Failed to create application in CM: ${data.applicationId}`, response.data.errors);
        return false;
      }

    } catch (error) {
      logger.error(`Error creating application in CM ${data.applicationId}:`, error);
      throw error;
    }
  }

  /**
   * Updates the loan book ID for an existing application
   */
  async updateApplicationLoanBookId(applicationId: string, loanBookId: string): Promise<boolean> {
    logger.debug(`Updating loan book ID in CM for application: ${applicationId}`);

    try {
      const response: AxiosResponse<CMApiResponse> = await this.client.patch(
        `/applications/${applicationId}`,
        {
          loan_book_id: loanBookId
        }
      );

      if (response.data.success) {
        logger.info(`Successfully updated loan book ID in CM: ${applicationId} -> ${loanBookId}`);
        return true;
      } else {
        logger.warn(`Failed to update loan book ID in CM: ${applicationId}`, response.data.errors);
        return false;
      }

    } catch (error) {
      logger.error(`Error updating loan book ID in CM ${applicationId}:`, error);
      throw error;
    }
  }

  /**
   * Finds applications without loan book IDs
   */
  async findApplicationsWithoutLoanBookId(productType?: string, subLender?: string): Promise<Array<{
    applicationId: string;
    productType?: string;
    lenderCode?: string;
  }>> {
    logger.debug('Finding applications without loan book ID in CM');

    try {
      const params: any = {
        missing_loan_book_id: true
      };
      
      if (productType) {
        params.product_type = productType;
      }
      
      if (subLender) {
        params.sub_lender = subLender;
      }

      const response: AxiosResponse<CMApiResponse> = await this.client.get('/applications', {
        params
      });

      if (!response.data.success || !response.data.payload) {
        return [];
      }

      const applications = Array.isArray(response.data.payload) ? response.data.payload : [];
      
      return applications.map(app => ({
        applicationId: app.application_id || app.applicationId,
        productType: app.product_type || app.productType,
        lenderCode: app.lender_code || app.lenderCode
      }));

    } catch (error) {
      logger.error('Error finding applications without loan book ID:', error);
      throw error;
    }
  }

  /**
   * Gets campaign details by campaign ID
   */
  async getCampaignDetails(campaignId: string): Promise<CampaignInfo | null> {
    logger.debug(`Fetching campaign details: ${campaignId}`);

    try {
      const response: AxiosResponse<CMApiResponse> = await this.client.get(
        `/campaigns/${campaignId}`
      );

      if (!response.data.success || !response.data.payload) {
        logger.warn(`Campaign not found in CM: ${campaignId}`);
        return null;
      }

      const rawData = response.data.payload;
      
      return {
        campaignId: rawData.campaign_id || campaignId,
        status: this.mapCampaignStatus(rawData.status),
        createdAt: new Date(rawData.created_at || rawData.createdAt || Date.now()),
        updatedAt: new Date(rawData.updated_at || rawData.updatedAt || Date.now()),
        errorMessage: rawData.error_message || rawData.errorMessage,
        retryCount: rawData.retry_count || rawData.retryCount || 0
      };

    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        logger.warn(`Campaign not found in CM: ${campaignId}`);
        return null;
      }
      
      logger.error(`Error fetching campaign details ${campaignId}:`, error);
      throw error;
    }
  }

  /**
   * Updates campaign status
   */
  async updateCampaignStatus(campaignId: string, status: CampaignStatus, errorMessage?: string): Promise<boolean> {
    logger.debug(`Updating campaign status: ${campaignId} -> ${status}`);

    try {
      const updateData: any = {
        status: status,
        updated_at: new Date().toISOString()
      };

      if (errorMessage) {
        updateData.error_message = errorMessage;
      }

      const response: AxiosResponse<CMApiResponse> = await this.client.patch(
        `/campaigns/${campaignId}`,
        updateData
      );

      if (response.data.success) {
        logger.info(`Successfully updated campaign status: ${campaignId} -> ${status}`);
        return true;
      } else {
        logger.warn(`Failed to update campaign status: ${campaignId}`, response.data.errors);
        return false;
      }

    } catch (error) {
      logger.error(`Error updating campaign status ${campaignId}:`, error);
      throw error;
    }
  }

  /**
   * Gets stuck campaigns (campaigns in INITIATED status for too long)
   */
  async getStuckCampaigns(timeoutMinutes: number = 30): Promise<CampaignInfo[]> {
    logger.debug(`Finding stuck campaigns older than ${timeoutMinutes} minutes`);

    try {
      const cutoffTime = new Date(Date.now() - timeoutMinutes * 60 * 1000);
      
      const response: AxiosResponse<CMApiResponse> = await this.client.get('/campaigns', {
        params: {
          status: 'INITIATED',
          created_before: cutoffTime.toISOString()
        }
      });

      if (!response.data.success || !response.data.payload) {
        return [];
      }

      const campaigns = Array.isArray(response.data.payload) ? response.data.payload : [];
      
      return campaigns.map(campaign => ({
        campaignId: campaign.campaign_id || campaign.campaignId,
        status: CampaignStatus.INITIATED,
        createdAt: new Date(campaign.created_at || campaign.createdAt),
        updatedAt: new Date(campaign.updated_at || campaign.updatedAt),
        errorMessage: campaign.error_message || campaign.errorMessage,
        retryCount: campaign.retry_count || campaign.retryCount || 0
      }));

    } catch (error) {
      logger.error('Error finding stuck campaigns:', error);
      throw error;
    }
  }

  /**
   * Performs allocation for applications
   */
  async allocateApplications(applicationIds: string[], campaignId: string): Promise<{
    success: boolean;
    results: Array<{
      applicationId: string;
      success: boolean;
      errorMessage?: string;
    }>;
  }> {
    logger.debug(`Allocating ${applicationIds.length} applications for campaign: ${campaignId}`);

    try {
      const response: AxiosResponse<CMApiResponse> = await this.client.post('/allocations', {
        application_ids: applicationIds,
        campaign_id: campaignId
      });

      if (response.data.success) {
        const results = response.data.payload?.results || [];
        
        logger.info(`Allocation completed for campaign ${campaignId}:`, {
          total: applicationIds.length,
          successful: results.filter((r: any) => r.success).length,
          failed: results.filter((r: any) => !r.success).length
        });

        return {
          success: true,
          results: results.map((result: any) => ({
            applicationId: result.application_id || result.applicationId,
            success: result.success || false,
            errorMessage: result.error_message || result.errorMessage
          }))
        };
      } else {
        logger.warn(`Allocation failed for campaign ${campaignId}:`, response.data.errors);
        return {
          success: false,
          results: applicationIds.map(appId => ({
            applicationId: appId,
            success: false,
            errorMessage: 'Allocation request failed'
          }))
        };
      }

    } catch (error) {
      logger.error(`Error performing allocation for campaign ${campaignId}:`, error);
      throw error;
    }
  }

  private mapAllocationStatus(status: string): AllocationStatus {
    switch (status?.toUpperCase()) {
      case 'NOT_ALLOCATED':
        return AllocationStatus.NOT_ALLOCATED;
      case 'PENDING_ALLOCATION':
        return AllocationStatus.PENDING_ALLOCATION;
      case 'ALLOCATED':
        return AllocationStatus.ALLOCATED;
      case 'ALLOCATION_FAILED':
        return AllocationStatus.ALLOCATION_FAILED;
      default:
        return AllocationStatus.NOT_ALLOCATED;
    }
  }

  private mapCampaignStatus(status: string): CampaignStatus {
    switch (status?.toUpperCase()) {
      case 'INITIATED':
        return CampaignStatus.INITIATED;
      case 'PROCESSING':
        return CampaignStatus.PROCESSING;
      case 'COMPLETED':
        return CampaignStatus.COMPLETED;
      case 'FAILED':
        return CampaignStatus.FAILED;
      case 'TIMEOUT':
        return CampaignStatus.TIMEOUT;
      default:
        return CampaignStatus.INITIATED;
    }
  }

  private mapCampaigns(campaigns: any[]): CampaignInfo[] {
    return campaigns.map(campaign => ({
      campaignId: campaign.campaign_id || campaign.campaignId,
      status: this.mapCampaignStatus(campaign.status),
      createdAt: new Date(campaign.created_at || campaign.createdAt || Date.now()),
      updatedAt: new Date(campaign.updated_at || campaign.updatedAt || Date.now()),
      errorMessage: campaign.error_message || campaign.errorMessage,
      retryCount: campaign.retry_count || campaign.retryCount || 0
    }));
  }

  private setupInterceptors(): void {
    // Request interceptor
    this.client.interceptors.request.use(
      (config) => {
        logger.debug(`CM API Request: ${config.method?.toUpperCase()} ${config.url}`);
        return config;
      },
      (error) => {
        logger.error('CM API Request Error:', error);
        return Promise.reject(error);
      }
    );

    // Response interceptor
    this.client.interceptors.response.use(
      (response) => {
        logger.debug(`CM API Response: ${response.status} ${response.config.url}`);
        return response;
      },
      (error) => {
        logger.error('CM API Response Error:', {
          url: error.config?.url,
          status: error.response?.status,
          message: error.message
        });
        return Promise.reject(error);
      }
    );
  }
}