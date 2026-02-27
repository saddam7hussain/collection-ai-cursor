import { LMSApiClient } from './LMSApiClient';
import { CMApiClient } from './CMApiClient';
import { LoanBookService } from './LoanBookService';
import { SyncResult, LMSApplicationData, CMApplicationData } from '../types';
import { config } from '../config';
import logger from '../utils/logger';

export class DataSyncService {
  private lmsClient: LMSApiClient;
  private cmClient: CMApiClient;
  private loanBookService: LoanBookService;

  constructor(lmsClient: LMSApiClient, cmClient: CMApiClient, loanBookService: LoanBookService) {
    this.lmsClient = lmsClient;
    this.cmClient = cmClient;
    this.loanBookService = loanBookService;
  }

  /**
   * Comprehensive sync of LMS data to Credit Mate platform
   */
  async syncLMSToCM(options: {
    productType?: string;
    subLender?: string;
    applicationIds?: string[];
    forceSync?: boolean;
    batchSize?: number;
  } = {}): Promise<{
    totalProcessed: number;
    successful: number;
    failed: number;
    created: number;
    updated: number;
    errors: Array<{
      applicationId: string;
      error: string;
      type: 'CREATE_ERROR' | 'UPDATE_ERROR' | 'VALIDATION_ERROR';
    }>;
    summary: string;
  }> {
    logger.info('Starting comprehensive LMS to CM sync', options);

    const batchSize = options.batchSize || config.allocation.batchProcessingSize;
    const results = {
      totalProcessed: 0,
      successful: 0,
      failed: 0,
      created: 0,
      updated: 0,
      errors: [] as Array<{
        applicationId: string;
        error: string;
        type: 'CREATE_ERROR' | 'UPDATE_ERROR' | 'VALIDATION_ERROR';
      }>
    };

    try {
      let applicationIds: string[];

      if (options.applicationIds) {
        applicationIds = options.applicationIds;
      } else {
        // Get applications from LMS based on criteria
        applicationIds = await this.getApplicationsToSync(options.productType, options.subLender);
      }

      logger.info(`Found ${applicationIds.length} applications to sync`);

      // Process in batches
      const batches = this.createBatches(applicationIds, batchSize);
      
      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        logger.info(`Processing sync batch ${i + 1}/${batches.length} (${batch.length} applications)`);

        const batchResults = await this.syncBatch(batch, options.forceSync || false);
        
        // Aggregate results
        results.totalProcessed += batchResults.length;
        results.successful += batchResults.filter(r => r.syncPerformed && !r.syncErrors?.length).length;
        results.failed += batchResults.filter(r => r.syncErrors?.length).length;
        results.created += batchResults.filter(r => r.syncPerformed && !r.cmFound).length;
        results.updated += batchResults.filter(r => r.syncPerformed && r.cmFound).length;

        // Collect errors
        batchResults.forEach(result => {
          if (result.syncErrors?.length) {
            result.syncErrors.forEach(error => {
              results.errors.push({
                applicationId: result.applicationId,
                error: error,
                type: result.cmFound ? 'UPDATE_ERROR' : 'CREATE_ERROR'
              });
            });
          }
        });

        // Small delay between batches
        if (i < batches.length - 1) {
          await this.delay(1000);
        }
      }

      results.summary = this.generateSyncSummary(results);
      logger.info('LMS to CM sync completed:', results.summary);

      return results;

    } catch (error) {
      logger.error('Critical error during LMS to CM sync:', error);
      throw error;
    }
  }

  /**
   * Syncs SMFG personal loan applications (specific issue from the email)
   */
  async syncSMFGPersonalLoans(): Promise<{
    summary: string;
    details: any;
  }> {
    logger.info('Starting SMFG personal loan sync to fix allocation errors');

    try {
      const result = await this.syncLMSToCM({
        productType: 'PERSONAL_LOAN',
        subLender: 'SMFG',
        forceSync: true
      });

      const summary = `SMFG Personal Loan Sync: ${result.successful}/${result.totalProcessed} successful, ${result.created} created, ${result.updated} updated`;
      
      return {
        summary,
        details: result
      };

    } catch (error) {
      logger.error('Error during SMFG personal loan sync:', error);
      throw error;
    }
  }

  /**
   * Fixes specific applications mentioned in delinquency dump but missing from CM
   */
  async syncDelinquencyApplications(year: number, month: number): Promise<{
    totalDelinquent: number;
    synced: number;
    errors: string[];
    summary: string;
  }> {
    logger.info(`Syncing delinquency applications for ${year}-${month}`);

    try {
      // Get delinquency applications from LMS
      const delinquentApps = await this.lmsClient.getDelinquencyApplications(year, month);
      logger.info(`Found ${delinquentApps.length} applications in delinquency dump`);

      if (delinquentApps.length === 0) {
        return {
          totalDelinquent: 0,
          synced: 0,
          errors: [],
          summary: 'No delinquency applications found'
        };
      }

      // Sync these applications to CM
      const syncResult = await this.syncLMSToCM({
        applicationIds: delinquentApps,
        forceSync: true
      });

      return {
        totalDelinquent: delinquentApps.length,
        synced: syncResult.successful,
        errors: syncResult.errors.map(e => `${e.applicationId}: ${e.error}`),
        summary: `Delinquency Sync: ${syncResult.successful}/${delinquentApps.length} applications synced successfully`
      };

    } catch (error) {
      logger.error(`Error syncing delinquency applications for ${year}-${month}:`, error);
      throw error;
    }
  }

  /**
   * Validates data consistency between LMS and CM
   */
  async validateDataConsistency(applicationIds: string[]): Promise<{
    consistent: string[];
    inconsistent: Array<{
      applicationId: string;
      issues: string[];
      lmsData?: any;
      cmData?: any;
    }>;
    missing: Array<{
      applicationId: string;
      missingFrom: 'LMS' | 'CM';
    }>;
    summary: string;
  }> {
    logger.info(`Validating data consistency for ${applicationIds.length} applications`);

    const consistent: string[] = [];
    const inconsistent: Array<{
      applicationId: string;
      issues: string[];
      lmsData?: any;
      cmData?: any;
    }> = [];
    const missing: Array<{
      applicationId: string;
      missingFrom: 'LMS' | 'CM';
    }> = [];

    for (const applicationId of applicationIds) {
      try {
        const [lmsData, cmData] = await Promise.all([
          this.lmsClient.getApplicationData(applicationId).catch(() => null),
          this.cmClient.getApplicationData(applicationId).catch(() => null)
        ]);

        if (!lmsData && !cmData) {
          // Application missing from both systems
          continue;
        }

        if (!lmsData) {
          missing.push({ applicationId, missingFrom: 'LMS' });
          continue;
        }

        if (!cmData) {
          missing.push({ applicationId, missingFrom: 'CM' });
          continue;
        }

        // Check consistency
        const issues = this.findDataInconsistencies(lmsData, cmData);
        
        if (issues.length > 0) {
          inconsistent.push({
            applicationId,
            issues,
            lmsData: {
              loanBookId: lmsData.loanBookId,
              productCode: lmsData.productCode,
              lenderCode: lmsData.lenderCode,
              isActive: lmsData.isActive
            },
            cmData: {
              loanBookId: cmData.loanBookId,
              allocationStatus: cmData.allocationStatus
            }
          });
        } else {
          consistent.push(applicationId);
        }

      } catch (error) {
        logger.warn(`Error validating consistency for application ${applicationId}:`, error);
        inconsistent.push({
          applicationId,
          issues: [`Validation error: ${error instanceof Error ? error.message : 'Unknown error'}`]
        });
      }
    }

    const summary = `Consistency Check: ${consistent.length} consistent, ${inconsistent.length} inconsistent, ${missing.length} missing`;
    
    logger.info('Data consistency validation completed:', summary);

    return { consistent, inconsistent, missing, summary };
  }

  /**
   * Auto-heals data inconsistencies
   */
  async autoHealInconsistencies(applicationIds: string[]): Promise<{
    healed: string[];
    failed: Array<{
      applicationId: string;
      reason: string;
    }>;
    summary: string;
  }> {
    logger.info(`Auto-healing data inconsistencies for ${applicationIds.length} applications`);

    const healed: string[] = [];
    const failed: Array<{ applicationId: string; reason: string; }> = [];

    for (const applicationId of applicationIds) {
      try {
        const syncResults = await this.loanBookService.syncLoanBookData([applicationId]);
        const syncResult = syncResults[0];

        if (syncResult && syncResult.syncPerformed && !syncResult.syncErrors?.length) {
          healed.push(applicationId);
        } else {
          failed.push({
            applicationId,
            reason: syncResult?.syncErrors?.[0] || 'Unknown sync error'
          });
        }
      } catch (error) {
        failed.push({
          applicationId,
          reason: error instanceof Error ? error.message : 'Unknown healing error'
        });
      }
    }

    const summary = `Auto-heal: ${healed.length} healed, ${failed.length} failed`;
    logger.info('Auto-healing completed:', summary);

    return { healed, failed, summary };
  }

  /**
   * Schedules regular data synchronization
   */
  startRegularSync(intervalHours: number = 24): void {
    logger.info(`Starting regular data sync every ${intervalHours} hours`);

    const sync = async () => {
      try {
        logger.info('Running scheduled data sync');
        
        // Sync SMFG personal loans (the main issue)
        await this.syncSMFGPersonalLoans();
        
        // Sync current month's delinquency applications
        const now = new Date();
        await this.syncDelinquencyApplications(now.getFullYear(), now.getMonth() + 1);
        
        logger.info('Scheduled data sync completed');
      } catch (error) {
        logger.error('Error during scheduled data sync:', error);
      }
    };

    // Run initial sync
    sync();

    // Schedule regular sync
    setInterval(sync, intervalHours * 60 * 60 * 1000);
  }

  private async getApplicationsToSync(productType?: string, subLender?: string): Promise<string[]> {
    try {
      if (productType) {
        const applications = await this.lmsClient.getApplicationsByProduct(productType, subLender);
        return applications.map(app => app.applicationId);
      } else {
        // Get applications missing in CM but present in LMS
        const missingApps = await this.cmClient.findApplicationsWithoutLoanBookId(productType, subLender);
        return missingApps.map(app => app.applicationId);
      }
    } catch (error) {
      logger.error('Error getting applications to sync:', error);
      return [];
    }
  }

  private async syncBatch(applicationIds: string[], forceSync: boolean): Promise<SyncResult[]> {
    const promises = applicationIds.map(appId => this.syncSingleApplication(appId, forceSync));
    const results = await Promise.allSettled(promises);

    return results.map((result, index) => {
      const applicationId = applicationIds[index];
      
      if (result.status === 'fulfilled') {
        return result.value;
      } else {
        return {
          applicationId,
          lmsFound: false,
          cmFound: false,
          loanBookIdMatches: false,
          syncRequired: false,
          syncPerformed: false,
          syncErrors: [`Sync error: ${result.reason}`]
        };
      }
    });
  }

  private async syncSingleApplication(applicationId: string, forceSync: boolean): Promise<SyncResult> {
    logger.debug(`Syncing application: ${applicationId}`);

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

    // Validate LMS data
    if (!lmsData.loanBookId) {
      result.syncErrors = ['No loan book ID in LMS data'];
      return result;
    }

    if (!cmData) {
      // Create new application in CM
      result.syncRequired = true;
      
      try {
        const created = await this.cmClient.createApplication({
          applicationId,
          loanBookId: lmsData.loanBookId,
          productCode: lmsData.productCode,
          lenderCode: lmsData.lenderCode
        });
        
        if (created) {
          result.syncPerformed = true;
          result.loanBookIdMatches = true;
        } else {
          result.syncErrors = ['Failed to create application in CM'];
        }
      } catch (error) {
        result.syncErrors = [`Create error: ${error instanceof Error ? error.message : 'Unknown error'}`];
      }
    } else {
      // Update existing application if needed
      result.loanBookIdMatches = lmsData.loanBookId === cmData.loanBookId;
      
      if (!result.loanBookIdMatches || forceSync) {
        result.syncRequired = true;
        
        try {
          const updated = await this.cmClient.updateApplicationLoanBookId(applicationId, lmsData.loanBookId);
          
          if (updated) {
            result.syncPerformed = true;
            result.loanBookIdMatches = true;
          } else {
            result.syncErrors = ['Failed to update loan book ID in CM'];
          }
        } catch (error) {
          result.syncErrors = [`Update error: ${error instanceof Error ? error.message : 'Unknown error'}`];
        }
      }
    }

    return result;
  }

  private findDataInconsistencies(lmsData: LMSApplicationData, cmData: CMApplicationData): string[] {
    const issues: string[] = [];

    // Check loan book ID consistency
    if (lmsData.loanBookId !== cmData.loanBookId) {
      issues.push(`Loan book ID mismatch: LMS(${lmsData.loanBookId}) vs CM(${cmData.loanBookId})`);
    }

    // Check if CM has loan book ID when LMS has it
    if (lmsData.loanBookId && !cmData.loanBookId) {
      issues.push('CM missing loan book ID that exists in LMS');
    }

    return issues;
  }

  private generateSyncSummary(results: any): string {
    const successRate = results.totalProcessed > 0 
      ? Math.round((results.successful / results.totalProcessed) * 100) 
      : 0;

    return `Sync completed: ${results.successful}/${results.totalProcessed} (${successRate}%) successful, ` +
           `${results.created} created, ${results.updated} updated, ${results.failed} failed`;
  }

  private createBatches<T>(items: T[], batchSize: number): T[][] {
    const batches: T[][] = [];
    
    for (let i = 0; i < items.length; i += batchSize) {
      batches.push(items.slice(i, i + batchSize));
    }
    
    return batches;
  }

  private async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}