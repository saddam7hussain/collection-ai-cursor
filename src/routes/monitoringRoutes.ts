import { Router } from 'express';
import { MonitoringController } from '@/controllers/MonitoringController';
import { monitoringRateLimit, apiRateLimit } from '@/middleware/rateLimiting';
import { asyncErrorHandler } from '@/middleware/errorHandling';

/**
 * Monitoring Routes - REST API endpoints for monitoring and health check operations
 */
export function createMonitoringRoutes(monitoringController: MonitoringController): Router {
  const router = Router();

  /**
   * GET /monitoring/health
   * System health check endpoint
   */
  router.get(
    '/health',
    monitoringRateLimit(),
    asyncErrorHandler(monitoringController.getHealth.bind(monitoringController))
  );

  /**
   * GET /monitoring/metrics
   * Get system metrics and statistics
   */
  router.get(
    '/metrics',
    monitoringRateLimit(),
    asyncErrorHandler(monitoringController.getMetrics.bind(monitoringController))
  );

  /**
   * GET /monitoring/status
   * Get monitoring service status
   */
  router.get(
    '/status',
    monitoringRateLimit(),
    asyncErrorHandler(monitoringController.getMonitoringStatus.bind(monitoringController))
  );

  /**
   * GET /monitoring/stuck-campaigns
   * Detect stuck campaigns
   */
  router.get(
    '/stuck-campaigns',
    apiRateLimit(),
    asyncErrorHandler(monitoringController.getStuckCampaigns.bind(monitoringController))
  );

  /**
   * POST /monitoring/stuck-campaigns/:campaignId/fix
   * Fix a specific stuck campaign
   */
  router.post(
    '/stuck-campaigns/:campaignId/fix',
    apiRateLimit(),
    asyncErrorHandler(monitoringController.fixStuckCampaign.bind(monitoringController))
  );

  /**
   * POST /monitoring/stuck-campaigns/fix-all
   * Fix all stuck campaigns automatically
   */
  router.post(
    '/stuck-campaigns/fix-all',
    apiRateLimit(),
    asyncErrorHandler(monitoringController.fixAllStuckCampaigns.bind(monitoringController))
  );

  /**
   * GET /monitoring/problematic-campaigns
   * Get all campaigns that need attention
   */
  router.get(
    '/problematic-campaigns',
    apiRateLimit(),
    asyncErrorHandler(monitoringController.getProblematicCampaigns.bind(monitoringController))
  );

  /**
   * POST /monitoring/start
   * Start monitoring service
   */
  router.post(
    '/start',
    apiRateLimit(),
    asyncErrorHandler(monitoringController.startMonitoring.bind(monitoringController))
  );

  /**
   * POST /monitoring/stop
   * Stop monitoring service
   */
  router.post(
    '/stop',
    apiRateLimit(),
    asyncErrorHandler(monitoringController.stopMonitoring.bind(monitoringController))
  );

  return router;
}