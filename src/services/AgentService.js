const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const Database = require('../utils/Database');
const Logger = require('../utils/Logger');

class AgentService {
    constructor() {
        this.db = new Database();
        this.logger = new Logger();
    }

    async authenticateAgent(email, password, ipAddress) {
        const connection = await this.db.getConnection();
        
        try {
            // Get agent details
            const [agents] = await connection.execute(
                'SELECT * FROM agents WHERE email = ? AND is_active = 1',
                [email]
            );

            if (agents.length === 0) {
                await this.logLoginAttempt(null, 'login', ipAddress, false, 'Agent not found or inactive');
                return {
                    success: false,
                    message: 'Invalid credentials or agent not active'
                };
            }

            const agent = agents[0];

            // For demo purposes, we'll accept any password if it's not set
            // In production, this would validate against a hashed password
            const isPasswordValid = !agent.password_hash || await bcrypt.compare(password, agent.password_hash || '');

            if (!isPasswordValid) {
                await this.logLoginAttempt(agent.agent_id, 'login', ipAddress, false, 'Invalid password');
                return {
                    success: false,
                    message: 'Invalid credentials'
                };
            }

            // Generate access token
            const token = jwt.sign(
                { 
                    agentId: agent.agent_id,
                    email: agent.email,
                    cmAgentId: agent.cm_agent_id
                },
                process.env.JWT_SECRET || 'default-secret',
                { expiresIn: '8h' }
            );

            // Update agent status and store token
            await connection.execute(
                'UPDATE agents SET access_token = ?, login_status = ?, ip_address = ?, updated_at = NOW() WHERE agent_id = ?',
                [token, 'logged_in', ipAddress, agent.agent_id]
            );

            // Log successful login
            await this.logLoginAttempt(agent.agent_id, 'login', ipAddress, true);

            return {
                success: true,
                agent: {
                    agent_id: agent.agent_id,
                    cm_agent_id: agent.cm_agent_id,
                    email: agent.email,
                    username: agent.username,
                    supervisor: agent.supervisor === 1,
                    dial_mode: agent.dial_mode,
                    login_status: 'logged_in',
                    agent_status: agent.agent_status
                },
                token
            };

        } catch (error) {
            this.logger.error('Agent authentication error:', error);
            return {
                success: false,
                message: 'Authentication system error'
            };
        } finally {
            connection.release();
        }
    }

    async updateAgentStatus(agentId, newStatus) {
        const connection = await this.db.getConnection();
        
        try {
            const validStatuses = ['available', 'busy', 'unavailable', 'offline'];
            if (!validStatuses.includes(newStatus)) {
                return {
                    success: false,
                    message: 'Invalid status'
                };
            }

            await connection.execute(
                'UPDATE agents SET agent_status = ?, updated_at = NOW() WHERE agent_id = ?',
                [newStatus, agentId]
            );

            // Log status change
            await this.logLoginAttempt(agentId, 'status_change', null, true, null, newStatus);

            return {
                success: true,
                newStatus
            };

        } catch (error) {
            this.logger.error('Agent status update error:', error);
            return {
                success: false,
                message: 'Status update failed'
            };
        } finally {
            connection.release();
        }
    }

    async getAgentDebugInfo(cmAgentId) {
        const connection = await this.db.getConnection();
        
        try {
            // Execute the RCA query from the GitHub issue
            const [agentDetails] = await connection.execute(`
                SELECT 
                    a.agent_id as 'cti_agent_id',
                    a.email as 'email',
                    CASE 
                        WHEN a.supervisor = 1 THEN 'true'
                        WHEN a.supervisor = 0 THEN 'false'
                        ELSE NULL
                    END as 'isSupervisor',
                    a.username as 'ctiUsername',
                    a.phone as 'ctiPhone',
                    a.dial_mode as 'Dial Mode',
                    CASE 
                        WHEN a.access_token IS NOT NULL THEN 'Yes'
                        ELSE 'No'
                    END as 'AccessTokenPresent',
                    a.login_status as login_status,
                    a.agent_status as agent_status,
                    CASE 
                        WHEN a.is_active = 1 THEN 'true'
                        WHEN a.is_active = 0 THEN 'false'
                        ELSE NULL
                    END as 'is_active',
                    a.vendor_comments,
                    awd.agent_webrtc_id,
                    awd.agent_webrtc_server,
                    awd.created_at as 'WebRTC registered at'
                FROM agents a 
                LEFT JOIN agent_webrtc_details awd ON awd.agent_id = a.agent_id 
                WHERE a.cm_agent_id = ?
            `, [cmAgentId]);

            // Get recent logs
            const [loginLogs] = await connection.execute(
                'SELECT * FROM cti_login_logs WHERE agent_id = (SELECT agent_id FROM agents WHERE cm_agent_id = ?) ORDER BY created_at DESC LIMIT 10',
                [cmAgentId]
            );

            const [nonLoginLogs] = await connection.execute(
                'SELECT * FROM cti_non_login_logs WHERE agent_id = (SELECT agent_id FROM agents WHERE cm_agent_id = ?) ORDER BY created_at DESC LIMIT 10',
                [cmAgentId]
            );

            const [errorLogs] = await connection.execute(
                'SELECT * FROM cti_save_agent_errs WHERE agent_id = (SELECT agent_id FROM agents WHERE cm_agent_id = ?) ORDER BY created_at DESC LIMIT 10',
                [cmAgentId]
            );

            return {
                agentDetails: agentDetails[0] || null,
                recentLogs: {
                    loginLogs,
                    nonLoginLogs,
                    errorLogs
                },
                debugInfo: {
                    queryExecutedAt: new Date().toISOString(),
                    totalLogs: loginLogs.length + nonLoginLogs.length + errorLogs.length
                }
            };

        } catch (error) {
            this.logger.error('Get agent debug info error:', error);
            throw error;
        } finally {
            connection.release();
        }
    }

    async logLoginAttempt(agentId, action, ipAddress, success, errorMessage = null, status = null) {
        if (!agentId) return; // Skip logging for null agentId
        
        const connection = await this.db.getConnection();
        
        try {
            await connection.execute(
                'INSERT INTO cti_login_logs (agent_id, action, status, ip_address, success, error_message, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
                [agentId, action, status, ipAddress, success ? 1 : 0, errorMessage]
            );
        } catch (error) {
            this.logger.error('Failed to log login attempt:', error);
        } finally {
            connection.release();
        }
    }

    async logError(agentId, errorType, errorMessage, stackTrace = null, requestData = null, ipAddress = null) {
        const connection = await this.db.getConnection();
        
        try {
            await connection.execute(
                'INSERT INTO cti_save_agent_errs (agent_id, error_type, error_message, stack_trace, request_data, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
                [agentId, errorType, errorMessage, stackTrace, requestData ? JSON.stringify(requestData) : null, ipAddress]
            );
        } catch (error) {
            this.logger.error('Failed to log error:', error);
        } finally {
            connection.release();
        }
    }

    async registerAgent(agentData) {
        const connection = await this.db.getConnection();
        
        try {
            const { cm_agent_id, email, username, phone, supervisor = false } = agentData;
            
            const [result] = await connection.execute(
                'INSERT INTO agents (cm_agent_id, email, username, phone, supervisor, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, NOW())',
                [cm_agent_id, email, username, phone, supervisor ? 1 : 0]
            );

            this.logger.info(`Agent registered: ${cm_agent_id} (${email})`);
            
            return {
                success: true,
                agent_id: result.insertId
            };
        } catch (error) {
            this.logger.error('Agent registration error:', error);
            
            if (error.code === 'ER_DUP_ENTRY') {
                return {
                    success: false,
                    message: 'Agent already exists'
                };
            }
            
            return {
                success: false,
                message: 'Registration failed'
            };
        } finally {
            connection.release();
        }
    }
}

module.exports = AgentService;