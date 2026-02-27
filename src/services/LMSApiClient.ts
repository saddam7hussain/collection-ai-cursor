import axios, { AxiosInstance, AxiosResponse } from 'axios';
import { LMSApplicationData, LMSApiResponse } from '../types';
import { config } from '../config';
import logger from '../utils/logger';

export class LMSApiClient {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: config.lms.baseUrl,
      timeout: config.lms.timeout,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': config.lms.apiKey,
        'Authorization': `Bearer ${config.lms.apiSecret}`
      }
    });

    this.setupInterceptors();
  }

  /**
   * Retrieves application data from LMS
   */
  async getApplicationData(applicationId: string): Promise<LMSApplicationData | null> {
    logger.debug(`Fetching application data from LMS: ${applicationId}`);

    try {
      const response: AxiosResponse<LMSApiResponse> = await this.client.get(
        `/applications/${applicationId}`
      );

      if (response.data.status !== 'success' || !response.data.data) {
        logger.warn(`Application not found in LMS: ${applicationId}`);
        return null;
      }

      const rawData = response.data.data;

      // Transform LMS response to our internal format
      const applicationData: LMSApplicationData = {
        applicationId: rawData.application_id || applicationId,
        loanBookId: rawData.loan_book_id || rawData.loanBookId || '',
        productCode: rawData.product_code || rawData.productCode || '',
        lenderCode: rawData.lender_code || rawData.lenderCode || '',
        isActive: rawData.is_active !== undefined ? rawData.is_active : rawData.isActive !== undefined ? rawData.isActive : true,
        delinquencyData: rawData.delinquency ? {
          isDelinquent: rawData.delinquency.is_delinquent || false,
          delinquencyAmount: rawData.delinquency.amount || 0,
          delinquencyDays: rawData.delinquency.days || 0,
          lastUpdated: new Date(rawData.delinquency.last_updated || Date.now())
        } : undefined,
        lastSyncedAt: new Date()
      };

      logger.debug(`Successfully retrieved application data from LMS: ${applicationId}`, {
        hasLoanBookId: !!applicationData.loanBookId,
        isActive: applicationData.isActive
      });

      return applicationData;

    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 404) {
          logger.warn(`Application not found in LMS: ${applicationId}`);
          return null;
        }
        
        logger.error(`LMS API error for application ${applicationId}:`, {
          status: error.response?.status,
          message: error.message,
          data: error.response?.data
        });
      } else {
        logger.error(`Unexpected error fetching application from LMS ${applicationId}:`, error);
      }
      
      throw error;
    }
  }

  /**
   * Retrieves multiple applications from LMS
   */
  async getApplicationsData(applicationIds: string[]): Promise<LMSApplicationData[]> {
    logger.debug(`Fetching ${applicationIds.length} applications from LMS`);

    try {
      const response: AxiosResponse<LMSApiResponse> = await this.client.post(
        '/applications/bulk',
        { application_ids: applicationIds }
      );

      if (response.data.status !== 'success' || !response.data.data) {
        logger.warn('No applications found in LMS bulk request');
        return [];
      }

      const applications = Array.isArray(response.data.data) ? response.data.data : [response.data.data];
      
      return applications.map(rawData => ({
        applicationId: rawData.application_id || rawData.applicationId,
        loanBookId: rawData.loan_book_id || rawData.loanBookId || '',
        productCode: rawData.product_code || rawData.productCode || '',
        lenderCode: rawData.lender_code || rawData.lenderCode || '',
        isActive: rawData.is_active !== undefined ? rawData.is_active : rawData.isActive !== undefined ? rawData.isActive : true,
        delinquencyData: rawData.delinquency ? {
          isDelinquent: rawData.delinquency.is_delinquent || false,
          delinquencyAmount: rawData.delinquency.amount || 0,
          delinquencyDays: rawData.delinquency.days || 0,
          lastUpdated: new Date(rawData.delinquency.last_updated || Date.now())
        } : undefined,
        lastSyncedAt: new Date()
      }));

    } catch (error) {
      logger.error('Error fetching applications from LMS:', error);
      throw error;
    }
  }

  /**
   * Gets applications from delinquency dump for a specific month
   */
  async getDelinquencyApplications(year: number, month: number, productType?: string): Promise<string[]> {
    logger.debug(`Fetching delinquency applications for ${year}-${month}`);

    try {
      const params: any = { year, month };
      if (productType) {
        params.product_type = productType;
      }

      const response: AxiosResponse<LMSApiResponse> = await this.client.get('/delinquency/applications', {
        params
      });

      if (response.data.status !== 'success' || !response.data.data) {
        logger.warn(`No delinquency applications found for ${year}-${month}`);
        return [];
      }

      const applications = Array.isArray(response.data.data) ? response.data.data : [];
      
      return applications.map(app => app.application_id || app.applicationId).filter(Boolean);

    } catch (error) {
      logger.error(`Error fetching delinquency applications for ${year}-${month}:`, error);
      throw error;
    }
  }

  /**
   * Validates if an application exists and is active in LMS
   */
  async validateApplication(applicationId: string): Promise<{
    exists: boolean;
    isActive: boolean;
    hasLoanBookId: boolean;
    loanBookId?: string;
  }> {
    logger.debug(`Validating application in LMS: ${applicationId}`);

    try {
      const applicationData = await this.getApplicationData(applicationId);
      
      if (!applicationData) {
        return {
          exists: false,
          isActive: false,
          hasLoanBookId: false
        };
      }

      return {
        exists: true,
        isActive: applicationData.isActive,
        hasLoanBookId: !!applicationData.loanBookId,
        loanBookId: applicationData.loanBookId
      };

    } catch (error) {
      logger.error(`Error validating application in LMS ${applicationId}:`, error);
      return {
        exists: false,
        isActive: false,
        hasLoanBookId: false
      };
    }
  }

  /**
   * Gets applications by product type and lender
   */
  async getApplicationsByProduct(productType: string, lenderCode?: string): Promise<LMSApplicationData[]> {
    logger.debug(`Fetching applications by product: ${productType}, lender: ${lenderCode}`);

    try {
      const params: any = { product_type: productType };
      if (lenderCode) {
        params.lender_code = lenderCode;
      }

      const response: AxiosResponse<LMSApiResponse> = await this.client.get('/applications', {
        params
      });

      if (response.data.status !== 'success' || !response.data.data) {
        return [];
      }

      const applications = Array.isArray(response.data.data) ? response.data.data : [];
      
      return applications.map(rawData => ({
        applicationId: rawData.application_id || rawData.applicationId,
        loanBookId: rawData.loan_book_id || rawData.loanBookId || '',
        productCode: rawData.product_code || rawData.productCode || '',
        lenderCode: rawData.lender_code || rawData.lenderCode || '',
        isActive: rawData.is_active !== undefined ? rawData.is_active : true,
        lastSyncedAt: new Date()
      }));

    } catch (error) {
      logger.error(`Error fetching applications by product ${productType}:`, error);
      throw error;
    }
  }

  private setupInterceptors(): void {
    // Request interceptor
    this.client.interceptors.request.use(
      (config) => {
        logger.debug(`LMS API Request: ${config.method?.toUpperCase()} ${config.url}`);
        return config;
      },
      (error) => {
        logger.error('LMS API Request Error:', error);
        return Promise.reject(error);
      }
    );

    // Response interceptor
    this.client.interceptors.response.use(
      (response) => {
        logger.debug(`LMS API Response: ${response.status} ${response.config.url}`);
        return response;
      },
      (error) => {
        logger.error('LMS API Response Error:', {
          url: error.config?.url,
          status: error.response?.status,
          message: error.message
        });
        return Promise.reject(error);
      }
    );
  }
}