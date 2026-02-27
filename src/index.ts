import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import { config, validateConfig } from '@/config';
import { logger } from '@/utils/logger';

// Services
import { CampaignService } from '@/services/CampaignService';
import { CampaignExecutionService } from '@/services/CampaignExecutionService';
import { CampaignMonitoringService } from '@/services/CampaignMonitoringService';

// Controllers
import { CampaignController } from '@/controllers/CampaignController';
import { ExecutionController } from '@/controllers/ExecutionController';
import { MonitoringController } from '@/controllers/MonitoringController';

// Middleware
import {
  addTraceId,
  validateAuthentication,
  validateContentType,
  sanitizeQuery,
  logRequest
} from '@/middleware/validation';
import {
  globalErrorHandler,
  notFoundHandler,
  requestTimeout,
  securityHeaders,
  corsHandler,
  requestSizeLimit,
  healthCheckBypass,
  processMonitoring,
  gracefulShutdown,
  initiateShutdown
} from '@/middleware/errorHandling';
import { burstRateLimit } from '@/middleware/rateLimiting';

// Routes
import { createApiRoutes, createLegacyRoutes } from '@/routes';

/**
 * Campaign Engine V2 Application
 * Enhanced campaign management with robust error handling and parameter validation
 */
class CampaignEngineApp {
  private app: express.Application;
  private server?: any;
  private isShuttingDown = false;

  // Services
  private campaignService!: CampaignService;
  private executionService!: CampaignExecutionService;
  private monitoringService!: CampaignMonitoringService;

  // Controllers
  private campaignController!: CampaignController;
  private executionController!: ExecutionController;
  private monitoringController!: MonitoringController;

  constructor() {
    this.app = express();
    this.validateConfiguration();
    this.initializeServices();
    this.initializeControllers();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
    this.setupGracefulShutdown();
  }

  /**
   * Validate application configuration
   */
  private validateConfiguration(): void {
    logger.info('Validating configuration...');
    
    const validation = validateConfig();
    if (!validation.isValid) {
      logger.error('Configuration validation failed', {
        errors: validation.errors
      });
      process.exit(1);
    }

    logger.info('Configuration validated successfully', {
      environment: config.NODE_ENV,
      port: config.PORT,
      api_version: config.API_VERSION
    });
  }

  /**
   * Initialize services with dependency injection
   */
  private initializeServices(): void {
    logger.info('Initializing services...');

    try {
      // Initialize core services
      this.campaignService = new CampaignService();
      this.executionService = new CampaignExecutionService();
      this.monitoringService = new CampaignMonitoringService(
        this.campaignService,
        this.executionService
      );

      logger.info('Services initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize services', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      process.exit(1);
    }
  }

  /**
   * Initialize controllers
   */
  private initializeControllers(): void {
    logger.info('Initializing controllers...');

    try {
      this.campaignController = new CampaignController(
        this.campaignService,
        this.executionService
      );
      
      this.executionController = new ExecutionController(
        this.executionService
      );
      
      this.monitoringController = new MonitoringController(
        this.monitoringService
      );

      logger.info('Controllers initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize controllers', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      process.exit(1);
    }
  }

  /**
   * Setup Express middleware
   */
  private setupMiddleware(): void {
    logger.info('Setting up middleware...');

    // Health check bypass (must be first)
    this.app.use(healthCheckBypass());

    // Security middleware
    this.app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
        },
      },
    }));
    this.app.use(securityHeaders());
    this.app.use(corsHandler());

    // Request processing middleware
    this.app.use(compression());
    this.app.use(requestSizeLimit('10mb'));
    this.app.use(requestTimeout(30000));
    this.app.use(gracefulShutdown());

    // Parsing middleware
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Request enhancement middleware
    this.app.use(addTraceId());
    this.app.use(sanitizeQuery());
    this.app.use(validateContentType());
    this.app.use(validateAuthentication());

    // Rate limiting
    this.app.use(burstRateLimit());

    // Logging middleware
    this.app.use(morgan('combined', {
      stream: {
        write: (message) => {
          logger.info(message.trim(), { source: 'morgan' });
        }
      },
      skip: (req) => req.url === '/health' || req.url === '/ping'
    }));
    this.app.use(logRequest());
    this.app.use(processMonitoring());

    logger.info('Middleware setup completed');
  }

  /**
   * Setup API routes
   */
  private setupRoutes(): void {
    logger.info('Setting up routes...');

    try {
      // Main API routes
      this.app.use(
        config.API_BASE_PATH,
        createApiRoutes(
          this.campaignController,
          this.executionController,
          this.monitoringController
        )
      );

      // Legacy API routes for backward compatibility
      this.app.use(
        '/api/v1',
        createLegacyRoutes(
          this.campaignController,
          this.monitoringController
        )
      );

      // Root health check
      this.app.get('/health', (req, res) => {
        res.json({
          status: 'healthy',
          service: 'campaign-engine-v2',
          version: config.CAMPAIGN_ENGINE_VERSION,
          timestamp: new Date().toISOString()
        });
      });

      logger.info('Routes setup completed', {
        api_base_path: config.API_BASE_PATH,
        legacy_path: '/api/v1'
      });
    } catch (error) {
      logger.error('Failed to setup routes', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      process.exit(1);
    }
  }

  /**
   * Setup error handling middleware
   */
  private setupErrorHandling(): void {
    logger.info('Setting up error handling...');

    // 404 handler (must be before global error handler)
    this.app.use(notFoundHandler());

    // Global error handler (must be last)
    this.app.use(globalErrorHandler());

    logger.info('Error handling setup completed');
  }

  /**
   * Setup graceful shutdown handlers
   */
  private setupGracefulShutdown(): void {
    const shutdown = async (signal: string) => {
      if (this.isShuttingDown) return;
      
      this.isShuttingDown = true;
      logger.info(`Received ${signal}. Starting graceful shutdown...`);
      
      // Initiate shutdown in error handling middleware
      initiateShutdown();

      try {
        // Stop monitoring service
        this.monitoringService.stopMonitoring();

        // Close HTTP server
        if (this.server) {
          await new Promise<void>((resolve) => {
            this.server.close(() => {
              logger.info('HTTP server closed');
              resolve();
            });
          });
        }

        logger.info('Graceful shutdown completed');
        process.exit(0);
      } catch (error) {
        logger.error('Error during graceful shutdown', {
          error: error instanceof Error ? error.message : 'Unknown error'
        });
        process.exit(1);
      }
    };

    // Handle various shutdown signals
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGUSR2', () => shutdown('SIGUSR2')); // Nodemon restart

    // Handle uncaught exceptions and rejections
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught Exception', {
        error: error.message,
        stack: error.stack
      });
      shutdown('UNCAUGHT_EXCEPTION');
    });

    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Unhandled Promise Rejection', {
        reason: reason instanceof Error ? reason.message : String(reason),
        promise: promise.toString()
      });
      shutdown('UNHANDLED_REJECTION');
    });
  }

  /**
   * Start the application server
   */
  public async start(): Promise<void> {
    try {
      // Start background services
      logger.info('Starting background services...');
      this.monitoringService.startMonitoring();

      // Start HTTP server
      this.server = this.app.listen(config.PORT, () => {
        logger.info('Campaign Engine V2 started successfully', {
          port: config.PORT,
          environment: config.NODE_ENV,
          api_base_path: config.API_BASE_PATH,
          version: config.CAMPAIGN_ENGINE_VERSION,
          process_id: process.pid,
          node_version: process.version
        });

        // Log available endpoints
        logger.info('Available endpoints:', {
          health: `http://localhost:${config.PORT}/health`,
          api_docs: `http://localhost:${config.PORT}${config.API_BASE_PATH}`,
          campaigns: `http://localhost:${config.PORT}${config.API_BASE_PATH}/campaigns`,
          monitoring: `http://localhost:${config.PORT}${config.API_BASE_PATH}/monitoring/health`
        });
      });

      // Handle server errors
      this.server.on('error', (error: any) => {
        if (error.code === 'EADDRINUSE') {
          logger.error(`Port ${config.PORT} is already in use`);
        } else {
          logger.error('Server error', {
            error: error.message,
            code: error.code
          });
        }
        process.exit(1);
      });

    } catch (error) {
      logger.error('Failed to start application', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      process.exit(1);
    }
  }

  /**
   * Get the Express application instance
   */
  public getApp(): express.Application {
    return this.app;
  }
}

// Start the application if this file is run directly
if (require.main === module) {
  const app = new CampaignEngineApp();
  app.start();
}

export default CampaignEngineApp;