import express from 'express';
import { config } from './config';
import logger from './utils/logger';
import { createRoutes } from './routes';

// Import services
import { LMSApiClient } from './services/LMSApiClient';
import { CMApiClient } from './services/CMApiClient';
import { LoanBookService } from './services/LoanBookService';
import { AllocationProcessor } from './services/AllocationProcessor';
import { CampaignStatusManager } from './services/CampaignStatusManager';
import { DataSyncService } from './services/DataSyncService';

// Import controllers
import { AllocationController } from './controllers/AllocationController';
import { CampaignController } from './controllers/CampaignController';
import { SyncController } from './controllers/SyncController';

class CreditMateAllocationService {
  private app: express.Application;
  private server: any;

  // Services
  private lmsClient!: LMSApiClient;
  private cmClient!: CMApiClient;
  private loanBookService!: LoanBookService;
  private allocationProcessor!: AllocationProcessor;
  private campaignStatusManager!: CampaignStatusManager;
  private dataSyncService!: DataSyncService;

  // Controllers
  private allocationController!: AllocationController;
  private campaignController!: CampaignController;
  private syncController!: SyncController;

  constructor() {
    this.app = express();
    this.setupMiddleware();
    this.initializeServices();
    this.initializeControllers();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  private setupMiddleware(): void {
    // Body parsing middleware
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true }));

    // Request logging middleware
    this.app.use((req, res, next) => {
      logger.info(`${req.method} ${req.path}`, {
        userAgent: req.get('User-Agent'),
        ip: req.ip,
        body: req.method === 'POST' ? req.body : undefined
      });
      next();
    });

    // CORS middleware (adjust as needed for your environment)
    this.app.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
      
      if (req.method === 'OPTIONS') {
        res.sendStatus(200);
      } else {
        next();
      }
    });
  }

  private initializeServices(): void {
    logger.info('Initializing services...');

    // Initialize API clients
    this.lmsClient = new LMSApiClient();
    this.cmClient = new CMApiClient();

    // Initialize core services
    this.loanBookService = new LoanBookService(this.lmsClient, this.cmClient);
    this.allocationProcessor = new AllocationProcessor(this.loanBookService, this.cmClient, this.lmsClient);
    this.campaignStatusManager = new CampaignStatusManager(this.cmClient);
    this.dataSyncService = new DataSyncService(this.lmsClient, this.cmClient, this.loanBookService);

    logger.info('Services initialized successfully');
  }

  private initializeControllers(): void {
    logger.info('Initializing controllers...');

    this.allocationController = new AllocationController(this.allocationProcessor, this.loanBookService);
    this.campaignController = new CampaignController(this.campaignStatusManager);
    this.syncController = new SyncController(this.dataSyncService);

    logger.info('Controllers initialized successfully');
  }

  private setupRoutes(): void {
    logger.info('Setting up routes...');

    const routes = createRoutes(this.allocationController, this.campaignController, this.syncController);
    this.app.use('/api/v1', routes);

    // Root endpoint with service information
    this.app.get('/', (req, res) => {
      res.json({
        service: 'Credit Mate Allocation Service',
        version: '1.0.0',
        description: 'Service to handle Credit Mate allocation errors and LMS integration',
        issue: 'Feb 2026 Allocation - Credit Mate Errors',
        endpoints: {
          health: '/api/v1/health',
          allocation: '/api/v1/allocations/*',
          campaigns: '/api/v1/campaigns/*',
          sync: '/api/v1/sync/*',
          issueFixAll: '/api/v1/issue-fixes/feb-2026-allocation-errors'
        },
        timestamp: new Date()
      });
    });

    logger.info('Routes setup completed');
  }

  private setupErrorHandling(): void {
    // Global error handler
    this.app.use((error: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
      logger.error('Unhandled error:', error);

      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: config.nodeEnv === 'production' 
            ? 'An internal server error occurred' 
            : error.message
        },
        timestamp: new Date()
      });
    });

    // 404 handler
    this.app.use((req, res) => {
      res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: `Route ${req.method} ${req.path} not found`
        },
        timestamp: new Date()
      });
    });
  }

  private startBackgroundServices(): void {
    logger.info('Starting background services...');

    try {
      // Start campaign monitoring
      this.campaignStatusManager.startMonitoring();

      // Start regular data sync (every 24 hours)
      this.dataSyncService.startRegularSync(24);

      logger.info('Background services started successfully');
    } catch (error) {
      logger.error('Error starting background services:', error);
    }
  }

  public async start(): Promise<void> {
    try {
      // Start the HTTP server
      this.server = this.app.listen(config.port, () => {
        logger.info(`Credit Mate Allocation Service started on port ${config.port}`);
        logger.info(`Environment: ${config.nodeEnv}`);
        logger.info(`Service URL: http://localhost:${config.port}`);
        logger.info(`API Base URL: http://localhost:${config.port}/api/v1`);
      });

      // Start background services
      this.startBackgroundServices();

      // Handle graceful shutdown
      process.on('SIGTERM', () => {
        logger.info('SIGTERM received, shutting down gracefully');
        this.stop();
      });

      process.on('SIGINT', () => {
        logger.info('SIGINT received, shutting down gracefully');
        this.stop();
      });

      logger.info('Credit Mate Allocation Service fully initialized and ready to handle requests');
      logger.info('Issue Context: Feb 2026 Allocation - Credit Mate Errors');
      logger.info('Key fixes: SMFG Personal Loan sync, Campaign 77748 fix, Loan Book ID validation');

    } catch (error) {
      logger.error('Error starting the service:', error);
      process.exit(1);
    }
  }

  public stop(): void {
    if (this.server) {
      this.server.close(() => {
        logger.info('HTTP server closed');
        process.exit(0);
      });

      // Force close after 30 seconds
      setTimeout(() => {
        logger.warn('Forcefully closing the server');
        process.exit(1);
      }, 30000);
    }
  }
}

// Start the service if this file is run directly
if (require.main === module) {
  const service = new CreditMateAllocationService();
  service.start().catch(error => {
    logger.error('Failed to start the service:', error);
    process.exit(1);
  });
}

export default CreditMateAllocationService;