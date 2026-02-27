import { LoanApplication, LMSApplicationData, CMApplicationData, SyncResult } from '../types';
import logger from '../utils/logger';
import { LMSApiClient } from './LMSApiClient';
import { CMApiClient } from './CMApiClient';

export class LoanBookService {
  private lmsClient: LMSApiClient;
  private cmClient: CMApiClient;

  constructor(lmsClient: LMSApiClient, cmClient: CMApiClient) {
    this.lmsClient = lmsClient;
    this.cmClient = cmClient;
  }

  /**
   * Validates if a loan book ID is required and available for allocation
   */
  async validateLoanBookId(applicationId: string): Promise<{
    valid: boolean;
    loanBookId?: string;
    reason?: string;
  }> {
    logger.info(`Validating loan book ID for application: ${applicationId}`);

    try {
      // First, check if the application exists in LMS
      const lmsData = await this.lmsClient.getApplicationData(applicationId);
      
      if (!lmsData) {
        logger.warn(`Application ${applicationId} not found in LMS`);
        return {
          valid: false,
          reason: 'Application not found in LMS'
        };
      }

      // Check if LMS has a loan book ID
      if (!lmsData.loanBookId || lmsData.loanBookId.trim() === '') {
        logger.warn(`Application ${applicationId} missing loan book ID in LMS`);
        return {
          valid: false,
          reason: 'Loan book ID missing in LMS data'
        };
      }

      // Verify the loan book ID format and validity
      if (!this.isValidLoanBookIdFormat(lmsData.loanBookId)) {
        logger.warn(`Invalid loan book ID format for application ${applicationId}: ${lmsData.loanBookId}`);
        return {
          valid: false,
          reason: 'Invalid loan book ID format'
        };
      }

      // Check if the application is active and eligible for allocation
      if (!lmsData.isActive) {
        logger.warn(`Application ${applicationId} is not active in LMS`);
        return {
          valid: false,
          reason: 'Application is not active in LMS'
        };
      }

      logger.info(`Loan book ID validation successful for application ${applicationId}: ${lmsData.loanBookId}`);
      return {
        valid: true,
        loanBookId: lmsData.loanBookId
      };

    } catch (error) {
      logger.error(`Error validating loan book ID for application ${applicationId}:`, error);
      return {
        valid: false,
        reason: `Validation error: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  /**
   * Synchronizes loan book data from LMS to CM platform
   */
  async syncLoanBookData(applicationIds: string[]): Promise<SyncResult[]> {
    logger.info(`Starting loan book data sync for ${applicationIds.length} applications`);
    const results: SyncResult[] = [];

    for (const applicationId of applicationIds) {
      try {
        const syncResult = await this.syncSingleApplication(applicationId);
        results.push(syncResult);
      } catch (error) {
        logger.error(`Error syncing application ${applicationId}:`, error);
        results.push({
          applicationId,
          lmsFound: false,
          cmFound: false,
          loanBookIdMatches: false,
          syncRequired: false,
          syncPerformed: false,
          syncErrors: [error instanceof Error ? error.message : 'Unknown sync error']
        });
      }
    }

    logger.info(`Loan book data sync completed. Results: ${JSON.stringify({
      total: results.length,
      successful: results.filter(r => r.syncPerformed).length,
      failed: results.filter(r => r.syncErrors && r.syncErrors.length > 0).length
    })}`);

    return results;
  }

  /**
   * Fixes missing loan book IDs for SME lender applications
   */
  async fixMissingLoanBookIds(productType: string = 'PERSONAL_LOAN', subLender: string = 'SMFG'): Promise<{
    processed: number;
    fixed: number;
    errors: Array<{ applicationId: string; error: string }>;
  }> {
    logger.info(`Starting loan book ID fix for product: ${productType}, sub-lender: ${subLender}`);

    const results = {
      processed: 0,
      fixed: 0,
      errors: [] as Array<{ applicationId: string; error: string }>
    };

    try {
      // Get applications that are missing loan book IDs in CM but exist in LMS
      const problematicApps = await this.findApplicationsMissingLoanBookIds(productType, subLender);
      logger.info(`Found ${problematicApps.length} applications with missing loan book IDs`);

      for (const applicationId of problematicApps) {
        results.processed++;

        try {
          const validation = await this.validateLoanBookId(applicationId);
          
          if (validation.valid && validation.loanBookId) {
            // Update CM with the correct loan book ID
            const updated = await this.cmClient.updateApplicationLoanBookId(applicationId, validation.loanBookId);
            
            if (updated) {
              results.fixed++;
              logger.info(`Successfully fixed loan book ID for application ${applicationId}: ${validation.loanBookId}`);
            } else {
              results.errors.push({
                applicationId,
                error: 'Failed to update loan book ID in CM'
              });
            }
          } else {
            results.errors.push({
              applicationId,
              error: validation.reason || 'Loan book ID validation failed'
            });
          }
        } catch (error) {
          results.errors.push({
            applicationId,
            error: error instanceof Error ? error.message : 'Unknown processing error'
          });
        }
      }

      logger.info(`Loan book ID fix completed. Results: ${JSON.stringify(results)}`);
      return results;

    } catch (error) {
      logger.error('Error during loan book ID fix process:', error);
      throw error;
    }
  }

  /**
   * Ensures loan book ID is available before allocation
   */
  async ensureLoanBookIdForAllocation(applicationId: string): Promise<{
    ready: boolean;
    loanBookId?: string;
    errorMessage?: string;
  }> {
    logger.info(`Ensuring loan book ID availability for allocation: ${applicationId}`);

    try {
      // Validate the loan book ID
      const validation = await this.validateLoanBookId(applicationId);
      
      if (!validation.valid) {
        // If validation fails, try to sync the data and retry
        logger.info(`Initial validation failed, attempting sync for application: ${applicationId}`);
        
        const syncResults = await this.syncLoanBookData([applicationId]);
        const syncResult = syncResults[0];
        
        if (syncResult && syncResult.syncPerformed && !syncResult.syncErrors?.length) {
          // Retry validation after sync
          const retryValidation = await this.validateLoanBookId(applicationId);
          
          if (retryValidation.valid && retryValidation.loanBookId) {
            return {
              ready: true,
              loanBookId: retryValidation.loanBookId
            };
          }
        }

        return {
          ready: false,
          errorMessage: validation.reason || 'Loan book ID not available for allocation'
        };
      }

      return {
        ready: true,
        loanBookId: validation.loanBookId
      };

    } catch (error) {
      logger.error(`Error ensuring loan book ID for allocation ${applicationId}:`, error);
      return {
        ready: false,
        errorMessage: error instanceof Error ? error.message : 'Unknown error ensuring loan book ID'
      };
    }
  }

  private async syncSingleApplication(applicationId: string): Promise<SyncResult> {
    logger.debug(`Syncing single application: ${applicationId}`);

    // Get data from both systems
    const [lmsData, cmData] = await Promise.all([
      this.lmsClient.getApplicationData(applicationId).catch(() => null),
      this.cmClient.getApplicationData(applicationId).catch(() => null)
    ]);

    const result: SyncResult = {
      applicationId,
      lmsFound: !!lmsData,
      cmFound: !!cmData,
      loanBookIdMatches: false,
      syncRequired: false,
      syncPerformed: false
    };

    if (!lmsData) {
      result.syncErrors = ['Application not found in LMS'];
      return result;
    }

    if (!cmData) {
      // Application exists in LMS but not in CM - needs to be created
      result.syncRequired = true;
      
      try {
        await this.cmClient.createApplication({
          applicationId,
          loanBookId: lmsData.loanBookId,
          productCode: lmsData.productCode,
          lenderCode: lmsData.lenderCode
        });
        
        result.syncPerformed = true;
        result.loanBookIdMatches = true;
      } catch (error) {
        result.syncErrors = [`Failed to create application in CM: ${error instanceof Error ? error.message : 'Unknown error'}`];
      }
    } else {
      // Check if loan book IDs match
      result.loanBookIdMatches = lmsData.loanBookId === cmData.loanBookId;
      
      if (!result.loanBookIdMatches || !cmData.loanBookId) {
        result.syncRequired = true;
        
        try {
          await this.cmClient.updateApplicationLoanBookId(applicationId, lmsData.loanBookId);
          result.syncPerformed = true;
          result.loanBookIdMatches = true;
        } catch (error) {
          result.syncErrors = [`Failed to update loan book ID in CM: ${error instanceof Error ? error.message : 'Unknown error'}`];
        }
      }
    }

    return result;
  }

  private async findApplicationsMissingLoanBookIds(productType: string, subLender: string): Promise<string[]> {
    logger.debug(`Finding applications missing loan book IDs for ${productType}/${subLender}`);
    
    try {
      // This would typically query a database or API to find problematic applications
      // For now, we'll use the CM API to find applications without loan book IDs
      const applicationsWithoutLoanBookId = await this.cmClient.findApplicationsWithoutLoanBookId(productType, subLender);
      return applicationsWithoutLoanBookId.map(app => app.applicationId);
    } catch (error) {
      logger.error('Error finding applications missing loan book IDs:', error);
      return [];
    }
  }

  private isValidLoanBookIdFormat(loanBookId: string): boolean {
    // Validate loan book ID format (customize based on actual format requirements)
    if (!loanBookId || typeof loanBookId !== 'string') {
      return false;
    }

    // Basic validation - non-empty string with reasonable length
    const trimmed = loanBookId.trim();
    if (trimmed.length < 3 || trimmed.length > 50) {
      return false;
    }

    // Check for invalid characters (adjust pattern as needed)
    const validPattern = /^[A-Za-z0-9_-]+$/;
    return validPattern.test(trimmed);
  }
}