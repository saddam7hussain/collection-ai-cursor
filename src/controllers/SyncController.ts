import { Request, Response } from 'express';
import { DataSyncService } from '../services/DataSyncService';
import { ApiResponse } from '../types';
import logger from '../utils/logger';

export class SyncController {
  private dataSyncService: DataSyncService;

  constructor(dataSyncService: DataSyncService) {
    this.dataSyncService = dataSyncService;
  }

  /**
   * Sync LMS data to Credit Mate platform
   */
  async syncLMSToCM(req: Request, res: Response): Promise<void> {
    try {
      const { productType, subLender, applicationIds, forceSync, batchSize } = req.body;

      logger.info('Manual LMS to CM sync requested', { productType, subLender, applicationCount: applicationIds?.length });

      const result = await this.dataSyncService.syncLMSToCM({
        productType,
        subLender,
        applicationIds,
        forceSync: forceSync || false,
        batchSize
      });

      res.json({
        success: result.successful > 0,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error during LMS to CM sync:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'SYNC_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Sync SMFG personal loans specifically (addresses the main issue)
   */
  async syncSMFGPersonalLoans(req: Request, res: Response): Promise<void> {
    try {
      logger.info('SMFG personal loans sync requested (fixing main issue)');

      const result = await this.dataSyncService.syncSMFGPersonalLoans();

      res.json({
        success: true,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error syncing SMFG personal loans:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'SMFG_SYNC_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Sync delinquency applications (mentioned in the issue)
   */
  async syncDelinquencyApplications(req: Request, res: Response): Promise<void> {
    try {
      const { year, month } = req.body;

      if (!year || !month) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'year and month are required'
          },
          timestamp: new Date()
        } as ApiResponse);
        return;
      }

      logger.info(`Delinquency applications sync requested for ${year}-${month}`);

      const result = await this.dataSyncService.syncDelinquencyApplications(year, month);

      res.json({
        success: result.synced > 0,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error syncing delinquency applications:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'DELINQUENCY_SYNC_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Sync current month's delinquency applications
   */
  async syncCurrentMonthDelinquency(req: Request, res: Response): Promise<void> {
    try {
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1; // JavaScript months are 0-based

      logger.info(`Current month delinquency sync requested for ${year}-${month}`);

      const result = await this.dataSyncService.syncDelinquencyApplications(year, month);

      res.json({
        success: result.synced > 0,
        data: {
          ...result,
          note: `Synced delinquency applications for current month: ${year}-${month}`
        },
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error syncing current month delinquency applications:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'CURRENT_DELINQUENCY_SYNC_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Validate data consistency between LMS and CM
   */
  async validateDataConsistency(req: Request, res: Response): Promise<void> {
    try {
      const { applicationIds } = req.body;

      if (!applicationIds || !Array.isArray(applicationIds) || applicationIds.length === 0) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'applicationIds array is required'
          },
          timestamp: new Date()
        } as ApiResponse);
        return;
      }

      logger.info(`Data consistency validation requested for ${applicationIds.length} applications`);

      const result = await this.dataSyncService.validateDataConsistency(applicationIds);

      res.json({
        success: true,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error validating data consistency:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'CONSISTENCY_VALIDATION_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Auto-heal data inconsistencies
   */
  async autoHealInconsistencies(req: Request, res: Response): Promise<void> {
    try {
      const { applicationIds } = req.body;

      if (!applicationIds || !Array.isArray(applicationIds) || applicationIds.length === 0) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'applicationIds array is required'
          },
          timestamp: new Date()
        } as ApiResponse);
        return;
      }

      logger.info(`Auto-healing requested for ${applicationIds.length} applications`);

      const result = await this.dataSyncService.autoHealInconsistencies(applicationIds);

      res.json({
        success: result.healed.length > 0,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error auto-healing inconsistencies:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'AUTO_HEAL_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Get sync status and statistics
   */
  async getSyncStatus(req: Request, res: Response): Promise<void> {
    try {
      // This would typically query a database or cache for sync statistics
      // For now, we'll provide a basic status response
      const status = {
        lastSyncTime: new Date().toISOString(),
        isActive: true,
        services: {
          lms: 'connected',
          creditMate: 'connected'
        },
        recentActivity: 'Regular sync operations running',
        nextScheduledSync: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      };

      res.json({
        success: true,
        data: status,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error getting sync status:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'SYNC_STATUS_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }
}