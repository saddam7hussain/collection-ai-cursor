const winston = require('winston');
const path = require('path');

class Logger {
    constructor() {
        // Create logs directory if it doesn't exist
        const logsDir = path.join(process.cwd(), 'logs');
        
        this.logger = winston.createLogger({
            level: process.env.LOG_LEVEL || 'info',
            format: winston.format.combine(
                winston.format.timestamp({
                    format: 'YYYY-MM-DD HH:mm:ss'
                }),
                winston.format.errors({ stack: true }),
                winston.format.json()
            ),
            defaultMeta: { 
                service: 'connect-pro',
                version: '1.0.0',
                environment: process.env.NODE_ENV || 'development'
            },
            transports: [
                // Write all logs with level `error` and below to `error.log`
                new winston.transports.File({ 
                    filename: path.join(logsDir, 'error.log'), 
                    level: 'error',
                    maxsize: 5242880, // 5MB
                    maxFiles: 5,
                    tailable: true
                }),
                // Write all logs with level `info` and below to `combined.log`
                new winston.transports.File({ 
                    filename: path.join(logsDir, 'combined.log'),
                    maxsize: 10485760, // 10MB
                    maxFiles: 10,
                    tailable: true
                }),
                // Write Connect Pro specific logs
                new winston.transports.File({
                    filename: path.join(logsDir, 'connect-pro.log'),
                    level: 'info',
                    maxsize: 10485760, // 10MB
                    maxFiles: 5,
                    tailable: true,
                    format: winston.format.combine(
                        winston.format.timestamp(),
                        winston.format.printf(({ timestamp, level, message, ...meta }) => {
                            return `${timestamp} [${level.toUpperCase()}] ${message} ${Object.keys(meta).length ? JSON.stringify(meta, null, 2) : ''}`;
                        })
                    )
                })
            ],
            exceptionHandlers: [
                new winston.transports.File({ 
                    filename: path.join(logsDir, 'exceptions.log'),
                    maxsize: 5242880, // 5MB
                    maxFiles: 3
                })
            ],
            rejectionHandlers: [
                new winston.transports.File({ 
                    filename: path.join(logsDir, 'rejections.log'),
                    maxsize: 5242880, // 5MB
                    maxFiles: 3
                })
            ]
        });

        // If we're not in production, log to the console with the format:
        if (process.env.NODE_ENV !== 'production') {
            this.logger.add(new winston.transports.Console({
                format: winston.format.combine(
                    winston.format.colorize(),
                    winston.format.timestamp({
                        format: 'HH:mm:ss'
                    }),
                    winston.format.printf(({ timestamp, level, message, ...meta }) => {
                        const metaStr = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
                        return `${timestamp} [${level}] ${message}${metaStr}`;
                    })
                )
            }));
        }
    }

    info(message, meta = {}) {
        this.logger.info(message, meta);
    }

    warn(message, meta = {}) {
        this.logger.warn(message, meta);
    }

    error(message, meta = {}) {
        this.logger.error(message, meta);
    }

    debug(message, meta = {}) {
        this.logger.debug(message, meta);
    }

    verbose(message, meta = {}) {
        this.logger.verbose(message, meta);
    }

    // Specific logging methods for Connect Pro events
    logAgentEvent(agentId, event, details = {}) {
        this.info(`Agent Event: ${event}`, {
            agentId,
            event,
            ...details,
            category: 'agent'
        });
    }

    logCampaignEvent(campaignId, event, details = {}) {
        this.info(`Campaign Event: ${event}`, {
            campaignId,
            event,
            ...details,
            category: 'campaign'
        });
    }

    logWebRTCEvent(agentId, event, details = {}) {
        this.info(`WebRTC Event: ${event}`, {
            agentId,
            event,
            ...details,
            category: 'webrtc'
        });
    }

    logConnectProEvent(agentId, campaignId, event, details = {}) {
        this.info(`Connect Pro Event: ${event}`, {
            agentId,
            campaignId,
            event,
            ...details,
            category: 'connect-pro'
        });
    }

    logSecurityEvent(ipAddress, event, details = {}) {
        this.warn(`Security Event: ${event}`, {
            ipAddress,
            event,
            ...details,
            category: 'security'
        });
    }

    logSystemError(component, error, details = {}) {
        this.error(`System Error in ${component}`, {
            component,
            error: error.message,
            stack: error.stack,
            ...details,
            category: 'system'
        });
    }

    logPerformance(operation, duration, details = {}) {
        this.info(`Performance: ${operation}`, {
            operation,
            duration: `${duration}ms`,
            ...details,
            category: 'performance'
        });
    }

    // Method to create structured logs for troubleshooting
    createTroubleshootLog(agentId, issue, context = {}) {
        const troubleshootData = {
            timestamp: new Date().toISOString(),
            agentId,
            issue,
            context,
            category: 'troubleshoot',
            severity: 'high'
        };

        this.error(`Troubleshoot Log: ${issue}`, troubleshootData);
        
        return troubleshootData;
    }

    // Method for GitHub issue related logs
    logGitHubIssue(issueId, event, details = {}) {
        this.info(`GitHub Issue ${issueId}: ${event}`, {
            issueId,
            event,
            ...details,
            category: 'github-issue'
        });
    }
}

module.exports = Logger;