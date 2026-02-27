"""
Connect Pro Diagnostic API

FastAPI application for diagnosing and resolving Connect Pro connectivity issues
"""
from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
import structlog
from contextlib import asynccontextmanager

from ..config import get_settings
from .endpoints import diagnostic_router, whitelist_router, agent_router

logger = structlog.configure(
    processors=[
        structlog.stdlib.filter_by_level,
        structlog.stdlib.add_logger_name,
        structlog.stdlib.add_log_level,
        structlog.stdlib.PositionalArgumentsFormatter(),
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.StackInfoRenderer(),
        structlog.processors.format_exc_info,
        structlog.processors.UnicodeDecoder(),
        structlog.processors.JSONRenderer()
    ],
    context_class=dict,
    logger_factory=structlog.stdlib.LoggerFactory(),
    cache_logger_on_first_use=True,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager"""
    # Startup
    logger.info("Starting Connect Pro Diagnostic API")
    
    yield
    
    # Shutdown
    logger.info("Shutting down Connect Pro Diagnostic API")


def create_app() -> FastAPI:
    """Create and configure FastAPI application"""
    
    settings = get_settings()
    
    app = FastAPI(
        title="Connect Pro Diagnostic API",
        description="API for diagnosing and resolving Connect Pro connectivity issues",
        version="1.0.0",
        lifespan=lifespan
    )
    
    # Configure CORS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],  # Configure appropriately for production
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    
    # Include routers
    app.include_router(diagnostic_router, prefix="/api/v1/diagnostic", tags=["diagnostics"])
    app.include_router(whitelist_router, prefix="/api/v1/whitelist", tags=["ip-whitelist"])
    app.include_router(agent_router, prefix="/api/v1/agents", tags=["agents"])
    
    @app.get("/")
    async def root():
        """Root endpoint"""
        return {
            "service": "Connect Pro Diagnostic API",
            "status": "running",
            "version": "1.0.0",
            "description": "Diagnostic and resolution system for Connect Pro connectivity issues"
        }
    
    @app.get("/health")
    async def health_check():
        """Health check endpoint"""
        return {
            "status": "healthy",
            "service": "connect-pro-diagnostic",
            "timestamp": "2024-12-23T15:30:00Z"
        }
    
    return app


# Create the app instance
app = create_app()