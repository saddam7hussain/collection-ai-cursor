import { Router } from 'express';
import { ExecutionController } from '@/controllers/ExecutionController';
import { apiRateLimit } from '@/middleware/rateLimiting';
import { asyncErrorHandler } from '@/middleware/errorHandling';

/**
 * Execution Routes - REST API endpoints for campaign execution operations
 */
export function createExecutionRoutes(executionController: ExecutionController): Router {
  const router = Router();

  /**
   * GET /executions
   * Get all executions with optional filtering
   */
  router.get(
    '/',
    apiRateLimit(),
    asyncErrorHandler(executionController.getAllExecutions.bind(executionController))
  );

  /**
   * GET /executions/active
   * Get currently active executions
   */
  router.get(
    '/active',
    apiRateLimit(),
    asyncErrorHandler(executionController.getActiveExecutions.bind(executionController))
  );

  /**
   * GET /executions/stats
   * Get execution statistics and metrics
   */
  router.get(
    '/stats',
    apiRateLimit(),
    asyncErrorHandler(executionController.getExecutionStats.bind(executionController))
  );

  /**
   * POST /executions/cleanup
   * Clean up completed executions
   */
  router.post(
    '/cleanup',
    apiRateLimit(),
    asyncErrorHandler(executionController.cleanupExecutions.bind(executionController))
  );

  /**
   * GET /executions/:executionId
   * Get execution status and details
   */
  router.get(
    '/:executionId',
    apiRateLimit(),
    asyncErrorHandler(executionController.getExecution.bind(executionController))
  );

  /**
   * GET /executions/:executionId/progress
   * Get detailed progress information for an execution
   */
  router.get(
    '/:executionId/progress',
    apiRateLimit(),
    asyncErrorHandler(executionController.getExecutionProgress.bind(executionController))
  );

  /**
   * POST /executions/:executionId/pause
   * Pause a running execution
   */
  router.post(
    '/:executionId/pause',
    apiRateLimit(),
    asyncErrorHandler(executionController.pauseExecution.bind(executionController))
  );

  /**
   * POST /executions/:executionId/cancel
   * Cancel an execution
   */
  router.post(
    '/:executionId/cancel',
    apiRateLimit(),
    asyncErrorHandler(executionController.cancelExecution.bind(executionController))
  );

  return router;
}