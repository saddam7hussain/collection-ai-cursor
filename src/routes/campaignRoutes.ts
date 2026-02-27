import { Router } from 'express';
import { CampaignController } from '@/controllers/CampaignController';
import { 
  validateCampaignSearchParams,
  validateCampaignIdParam,
  validateCampaignCreation,
  validateCampaignUpdate
} from '@/middleware/validation';
import { 
  campaignCreationRateLimit,
  campaignExecutionRateLimit,
  apiRateLimit 
} from '@/middleware/rateLimiting';
import { asyncErrorHandler } from '@/middleware/errorHandling';

/**
 * Campaign Routes - REST API endpoints for campaign operations
 */
export function createCampaignRoutes(campaignController: CampaignController): Router {
  const router = Router();

  /**
   * GET /campaigns
   * Search and list campaigns with pagination and filtering
   */
  router.get(
    '/',
    apiRateLimit(),
    validateCampaignSearchParams(),
    asyncErrorHandler(campaignController.searchCampaigns.bind(campaignController))
  );

  /**
   * POST /campaigns
   * Create a new campaign
   */
  router.post(
    '/',
    campaignCreationRateLimit(),
    validateCampaignCreation(),
    asyncErrorHandler(campaignController.createCampaign.bind(campaignController))
  );

  /**
   * GET /campaigns/count-by-status
   * Get campaign counts grouped by status
   */
  router.get(
    '/count-by-status',
    apiRateLimit(),
    asyncErrorHandler(campaignController.getCampaignCountsByStatus.bind(campaignController))
  );

  /**
   * GET /campaigns/stuck
   * Get stuck campaigns that need attention
   */
  router.get(
    '/stuck',
    apiRateLimit(),
    asyncErrorHandler(campaignController.getStuckCampaigns.bind(campaignController))
  );

  /**
   * GET /campaigns/:campaignId
   * Get a specific campaign by ID
   */
  router.get(
    '/:campaignId',
    apiRateLimit(),
    validateCampaignIdParam(),
    asyncErrorHandler(campaignController.getCampaign.bind(campaignController))
  );

  /**
   * PUT /campaigns/:campaignId
   * Update a campaign
   */
  router.put(
    '/:campaignId',
    apiRateLimit(),
    validateCampaignIdParam(),
    validateCampaignUpdate(),
    asyncErrorHandler(campaignController.updateCampaign.bind(campaignController))
  );

  /**
   * DELETE /campaigns/:campaignId
   * Delete/Cancel a campaign
   */
  router.delete(
    '/:campaignId',
    apiRateLimit(),
    validateCampaignIdParam(),
    asyncErrorHandler(campaignController.deleteCampaign.bind(campaignController))
  );

  /**
   * GET /campaigns/:campaignId/stats
   * Get campaign statistics and metrics
   */
  router.get(
    '/:campaignId/stats',
    apiRateLimit(),
    validateCampaignIdParam(),
    asyncErrorHandler(campaignController.getCampaignStats.bind(campaignController))
  );

  /**
   * POST /campaigns/:campaignId/execute
   * Start campaign execution
   */
  router.post(
    '/:campaignId/execute',
    campaignExecutionRateLimit(),
    validateCampaignIdParam(),
    asyncErrorHandler(campaignController.executeCampaign.bind(campaignController))
  );

  /**
   * POST /campaigns/:campaignId/pause
   * Pause campaign execution
   */
  router.post(
    '/:campaignId/pause',
    apiRateLimit(),
    validateCampaignIdParam(),
    asyncErrorHandler(campaignController.pauseCampaign.bind(campaignController))
  );

  /**
   * POST /campaigns/:campaignId/resume
   * Resume paused campaign execution
   */
  router.post(
    '/:campaignId/resume',
    apiRateLimit(),
    validateCampaignIdParam(),
    asyncErrorHandler(campaignController.resumeCampaign.bind(campaignController))
  );

  /**
   * POST /campaigns/:campaignId/stop
   * Stop campaign execution
   */
  router.post(
    '/:campaignId/stop',
    apiRateLimit(),
    validateCampaignIdParam(),
    asyncErrorHandler(campaignController.stopCampaign.bind(campaignController))
  );

  return router;
}