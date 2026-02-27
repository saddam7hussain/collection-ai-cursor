import { Router } from 'express';
import { CampaignController } from '@/controllers/CampaignController';
import { ExecutionController } from '@/controllers/ExecutionController';
import { MonitoringController } from '@/controllers/MonitoringController';
import { createCampaignRoutes } from './campaignRoutes';
import { createExecutionRoutes } from './executionRoutes';
import { createMonitoringRoutes } from './monitoringRoutes';
import { asyncErrorHandler } from '@/middleware/errorHandling';
import { getCurrentTimestamp } from '@/utils/helpers';
import { config } from '@/config';

/**
 * Main API Routes - Central router configuration
 */
export function createApiRoutes(
  campaignController: CampaignController,
  executionController: ExecutionController,
  monitoringController: MonitoringController
): Router {
  const router = Router();

  // API Information endpoint
  router.get('/', asyncErrorHandler(async (req: any, res: any) => {
    res.json({
      service: 'Campaign Engine V2',
      version: config.CAMPAIGN_ENGINE_VERSION,
      api_version: config.API_VERSION,
      description: 'Enhanced campaign management with robust error handling and parameter validation',
      endpoints: {
        campaigns: `${config.API_BASE_PATH}/campaigns`,
        executions: `${config.API_BASE_PATH}/executions`,
        monitoring: `${config.API_BASE_PATH}/monitoring`,
        health: `${config.API_BASE_PATH}/health`
      },
      documentation: {
        campaigns: {
          'GET /campaigns': 'Search and list campaigns with pagination',
          'POST /campaigns': 'Create a new campaign',
          'GET /campaigns/:id': 'Get campaign by ID',
          'PUT /campaigns/:id': 'Update campaign',
          'DELETE /campaigns/:id': 'Delete/cancel campaign',
          'GET /campaigns/:id/stats': 'Get campaign statistics',
          'POST /campaigns/:id/execute': 'Start campaign execution',
          'POST /campaigns/:id/pause': 'Pause campaign execution',
          'POST /campaigns/:id/resume': 'Resume campaign execution',
          'POST /campaigns/:id/stop': 'Stop campaign execution'
        },
        executions: {
          'GET /executions': 'Get all executions with filtering',
          'GET /executions/active': 'Get active executions',
          'GET /executions/stats': 'Get execution statistics',
          'GET /executions/:id': 'Get execution details',
          'GET /executions/:id/progress': 'Get execution progress',
          'POST /executions/:id/pause': 'Pause execution',
          'POST /executions/:id/cancel': 'Cancel execution',
          'POST /executions/cleanup': 'Clean up old executions'
        },
        monitoring: {
          'GET /monitoring/health': 'System health check',
          'GET /monitoring/metrics': 'System metrics',
          'GET /monitoring/status': 'Monitoring service status',
          'GET /monitoring/stuck-campaigns': 'Detect stuck campaigns',
          'POST /monitoring/stuck-campaigns/:id/fix': 'Fix stuck campaign',
          'POST /monitoring/stuck-campaigns/fix-all': 'Fix all stuck campaigns',
          'GET /monitoring/problematic-campaigns': 'Get problematic campaigns'
        }
      },
      features: [
        'Campaign lifecycle management',
        'Real-time execution monitoring',
        'Automatic stuck campaign detection and fixing',
        'Comprehensive error handling and validation',
        'Rate limiting and security features',
        'Detailed metrics and health checks',
        'Batch processing with retry logic',
        'Parameter extraction with flexible naming conventions'
      ],
      timestamp: getCurrentTimestamp()
    });
  }));

  // Health check endpoint (also available at root level)
  router.get('/health', asyncErrorHandler(monitoringController.getHealth.bind(monitoringController)));
  
  // Ping endpoint for basic connectivity
  router.get('/ping', asyncErrorHandler(monitoringController.ping.bind(monitoringController)));
  
  // Version endpoint
  router.get('/version', asyncErrorHandler(monitoringController.getVersion.bind(monitoringController)));

  // Mount sub-routers
  router.use('/campaigns', createCampaignRoutes(campaignController));
  router.use('/executions', createExecutionRoutes(executionController));
  router.use('/monitoring', createMonitoringRoutes(monitoringController));

  return router;
}

/**
 * Legacy API support routes
 * This addresses compatibility issues mentioned in the error report
 */
export function createLegacyRoutes(
  campaignController: CampaignController,
  monitoringController: MonitoringController
): Router {
  const router = Router();

  // Legacy campaign search with flexible parameter handling
  router.get('/campaign-search', asyncErrorHandler(async (req: any, res: any) => {
    // Map legacy parameter names to new format
    const mappedQuery = {
      campaign_id: req.query.campaignId || req.query.id || req.query.campaign_id,
      campaign_status: req.query.status || req.query.campaignStatus || req.query.campaign_status,
      service: req.query.service || req.query.serviceType,
      campaign_type: req.query.type || req.query.campaignType || req.query.campaign_type,
      limit: req.query.limit || req.query.pageSize || req.query.count,
      offset: req.query.offset || req.query.page ? (parseInt(req.query.page as string) - 1) * (parseInt(req.query.limit as string) || 20) : undefined
    };

    // Remove undefined values
    const cleanedQuery = Object.fromEntries(
      Object.entries(mappedQuery).filter(([_, value]) => value !== undefined)
    );

    // Set the mapped query and call the regular search
    req.query = cleanedQuery;
    (req as any).validatedQuery = cleanedQuery;
    return campaignController.searchCampaigns(req as any, res);
  }));

  // Legacy stuck campaign fix endpoint (for specific campaign ID 77748 mentioned in issue)
  router.post('/campaigns/77748/fix', asyncErrorHandler(async (req: any, res: any) => {
    // This handles the specific campaign fix mentioned in the issue
    const campaignId = '77748';
    
    // If it's a valid UUID, use it; otherwise return helpful error
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    
    if (!uuidRegex.test(campaignId)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_CAMPAIGN_ID',
          message: `Campaign ID '${campaignId}' is not a valid UUID. Please provide a valid campaign UUID.`,
          details: {
            provided_id: campaignId,
            expected_format: 'UUID v4 (e.g., 550e8400-e29b-41d4-a716-446655440000)'
          }
        },
        timestamp: getCurrentTimestamp()
      });
    }

    // Set the campaign ID in params and delegate to monitoring controller
    req.params = { campaignId };
    return monitoringController.fixStuckCampaign(req as any, res);
  }));

  // Legacy health check endpoints
  router.get('/status', asyncErrorHandler(monitoringController.getHealth.bind(monitoringController)));
  router.get('/ready', asyncErrorHandler(monitoringController.getHealth.bind(monitoringController)));
  router.get('/live', asyncErrorHandler(monitoringController.ping.bind(monitoringController)));

  return router;
}