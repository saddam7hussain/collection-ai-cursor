import { Request, Response } from 'express';
import { AllocationProcessor } from '../services/AllocationProcessor';
import { LoanBookService } from '../services/LoanBookService';
import { AllocationRequest, AllocationPriority, ApiResponse } from '../types';
import logger from '../utils/logger';

export class AllocationController {
  private allocationProcessor: AllocationProcessor;
  private loanBookService: LoanBookService;

  constructor(allocationProcessor: AllocationProcessor, loanBookService: LoanBookService) {
    this.allocationProcessor = allocationProcessor;
    this.loanBookService = loanBookService;
  }

  /**
   * Process allocation request
   */
  async processAllocation(req: Request, res: Response): Promise<void> {
    try {
      const { applicationIds, campaignId, requestedBy, priority = 'MEDIUM', metadata } = req.body;

      // Validate request
      if (!applicationIds || !Array.isArray(applicationIds) || applicationIds.length === 0) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'applicationIds array is required and must not be empty'
          },
          timestamp: new Date()
        } as ApiResponse);
        return;
      }

      if (!campaignId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'campaignId is required'
          },
          timestamp: new Date()
        } as ApiResponse);
        return;
      }

      const allocationRequest: AllocationRequest = {
        applicationIds,
        campaignId,
        requestedBy: requestedBy || 'API',
        priority: priority as AllocationPriority,
        metadata
      };

      logger.info(`Processing allocation request for campaign: ${campaignId}`, {
        applicationCount: applicationIds.length,
        priority
      });

      const result = await this.allocationProcessor.processAllocation(allocationRequest);

      res.json({
        success: result.success,
        data: {
          results: result.results,
          summary: result.summary
        },
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error processing allocation:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'PROCESSING_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Pre-validate applications before allocation
   */
  async preValidateApplications(req: Request, res: Response): Promise<void> {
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

      const result = await this.allocationProcessor.preValidateApplications(applicationIds);

      res.json({
        success: true,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error pre-validating applications:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Fix application issues (mainly loan book ID issues)
   */
  async fixApplicationIssues(req: Request, res: Response): Promise<void> {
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

      logger.info(`Attempting to fix issues for ${applicationIds.length} applications`);

      const result = await this.allocationProcessor.fixApplicationIssues(applicationIds);

      res.json({
        success: true,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error fixing application issues:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'FIX_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Fix missing loan book IDs for SMFG personal loans (specific to the issue)
   */
  async fixSMFGPersonalLoans(req: Request, res: Response): Promise<void> {
    try {
      const { productType = 'PERSONAL_LOAN', subLender = 'SMFG' } = req.body;

      logger.info(`Fixing loan book IDs for ${productType}/${subLender}`);

      const result = await this.loanBookService.fixMissingLoanBookIds(productType, subLender);

      res.json({
        success: result.fixed > 0,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error('Error fixing SMFG personal loans:', error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'SMFG_FIX_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Validate loan book ID for a specific application
   */
  async validateLoanBookId(req: Request, res: Response): Promise<void> {
    try {
      const { applicationId } = req.params;

      if (!applicationId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'applicationId parameter is required'
          },
          timestamp: new Date()
        } as ApiResponse);
        return;
      }

      const result = await this.loanBookService.validateLoanBookId(applicationId);

      res.json({
        success: result.valid,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error(`Error validating loan book ID for ${req.params.applicationId}:`, error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }

  /**
   * Ensure loan book ID is ready for allocation
   */
  async ensureLoanBookId(req: Request, res: Response): Promise<void> {
    try {
      const { applicationId } = req.params;

      if (!applicationId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'applicationId parameter is required'
          },
          timestamp: new Date()
        } as ApiResponse);
        return;
      }

      const result = await this.loanBookService.ensureLoanBookIdForAllocation(applicationId);

      res.json({
        success: result.ready,
        data: result,
        timestamp: new Date()
      } as ApiResponse);

    } catch (error) {
      logger.error(`Error ensuring loan book ID for ${req.params.applicationId}:`, error);
      
      res.status(500).json({
        success: false,
        error: {
          code: 'ENSURE_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        },
        timestamp: new Date()
      } as ApiResponse);
    }
  }
}