const { v4: uuidv4 } = require('uuid');
const Database = require('../utils/Database');
const Logger = require('../utils/Logger');

class WebRTCService {
    constructor() {
        this.db = new Database();
        this.logger = new Logger();
        this.webrtcServers = [
            'wss://webrtc1.paytm.com:8443',
            'wss://webrtc2.paytm.com:8443',
            'wss://webrtc3.paytm.com:8443'
        ];
    }

    async establishConnection(agentId, campaignId, clientIP) {
        const connection = await this.db.getConnection();
        
        try {
            // Check if agent already has an active connection
            const [existingConnections] = await connection.execute(
                'SELECT * FROM agent_webrtc_details WHERE agent_id = ? AND connection_status IN ("connected", "connecting") ORDER BY created_at DESC LIMIT 1',
                [agentId]
            );

            if (existingConnections.length > 0) {
                const existing = existingConnections[0];
                const timeSinceLastPing = new Date() - new Date(existing.last_ping || existing.created_at);
                
                // If connection is less than 5 minutes old and still active, return existing details
                if (timeSinceLastPing < 300000) { // 5 minutes
                    this.logger.info(`Using existing WebRTC connection for agent ${agentId}`);
                    return {
                        success: true,
                        connectionDetails: {
                            webrtcId: existing.agent_webrtc_id,
                            server: existing.agent_webrtc_server,
                            connectionId: existing.id,
                            status: existing.connection_status
                        }
                    };
                }
                
                // Mark old connection as disconnected
                await connection.execute(
                    'UPDATE agent_webrtc_details SET connection_status = "disconnected", updated_at = NOW() WHERE id = ?',
                    [existing.id]
                );
            }

            // Create new WebRTC connection
            const webrtcId = uuidv4();
            const selectedServer = this.selectWebRTCServer(clientIP);

            const [result] = await connection.execute(
                'INSERT INTO agent_webrtc_details (agent_id, agent_webrtc_id, agent_webrtc_server, connection_status, last_ping, created_at) VALUES (?, ?, ?, "connecting", NOW(), NOW())',
                [agentId, webrtcId, selectedServer]
            );

            // Simulate WebRTC connection establishment
            const connectionSuccess = await this.simulateWebRTCHandshake(webrtcId, selectedServer, clientIP);
            
            if (connectionSuccess) {
                await connection.execute(
                    'UPDATE agent_webrtc_details SET connection_status = "connected", last_ping = NOW(), updated_at = NOW() WHERE id = ?',
                    [result.insertId]
                );

                this.logger.info(`WebRTC connection established for agent ${agentId} with ID ${webrtcId}`);
                
                // Log successful connection
                await this.logWebRTCEvent(agentId, 'connection_established', {
                    webrtcId,
                    server: selectedServer,
                    campaignId,
                    clientIP
                }, true);

                return {
                    success: true,
                    connectionDetails: {
                        webrtcId,
                        server: selectedServer,
                        connectionId: result.insertId,
                        status: 'connected',
                        iceServers: this.getICEServers(),
                        configuration: this.getWebRTCConfiguration()
                    }
                };
            } else {
                await connection.execute(
                    'UPDATE agent_webrtc_details SET connection_status = "failed", updated_at = NOW() WHERE id = ?',
                    [result.insertId]
                );

                // Log failed connection
                await this.logWebRTCEvent(agentId, 'connection_failed', {
                    webrtcId,
                    server: selectedServer,
                    campaignId,
                    clientIP,
                    reason: 'WebRTC handshake failed'
                }, false);

                return {
                    success: false,
                    message: 'Failed to establish WebRTC connection. Please check your network connection and try again.'
                };
            }

        } catch (error) {
            this.logger.error('WebRTC connection establishment error:', error);
            
            // Log the error
            await this.logWebRTCEvent(agentId, 'connection_error', {
                campaignId,
                clientIP,
                error: error.message
            }, false);

            return {
                success: false,
                message: 'WebRTC connection failed due to system error'
            };
        } finally {
            connection.release();
        }
    }

    selectWebRTCServer(clientIP) {
        // Simple load balancing - in production, this would be more sophisticated
        const hash = this.hashIP(clientIP);
        const serverIndex = hash % this.webrtcServers.length;
        return this.webrtcServers[serverIndex];
    }

    hashIP(ip) {
        let hash = 0;
        for (let i = 0; i < ip.length; i++) {
            const char = ip.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // Convert to 32-bit integer
        }
        return Math.abs(hash);
    }

    async simulateWebRTCHandshake(webrtcId, server, clientIP) {
        // Simulate network delay and potential failure
        await new Promise(resolve => setTimeout(resolve, Math.random() * 2000 + 1000)); // 1-3 seconds

        // Simulate occasional failures for testing (10% failure rate)
        const successRate = 0.9;
        const random = Math.random();
        
        if (random > successRate) {
            this.logger.warn(`Simulated WebRTC connection failure for ${webrtcId} from IP ${clientIP}`);
            return false;
        }

        // Check for network connectivity issues (simulate)
        if (this.isProblematicIP(clientIP)) {
            this.logger.warn(`Problematic IP detected for WebRTC: ${clientIP}`);
            return Math.random() > 0.5; // 50% success rate for problematic IPs
        }

        return true;
    }

    isProblematicIP(ip) {
        // Simulate some IPs having connectivity issues
        const problematicRanges = [
            /^192\.168\.1\./,  // Simulate issues with this range
            /^10\.0\.1\./      // Another problematic range
        ];
        
        return problematicRanges.some(range => range.test(ip));
    }

    getICEServers() {
        return [
            {
                urls: 'stun:stun.paytm.com:3478'
            },
            {
                urls: 'turn:turn.paytm.com:3478',
                username: 'paytm_user',
                credential: 'paytm_cred'
            }
        ];
    }

    getWebRTCConfiguration() {
        return {
            iceServers: this.getICEServers(),
            iceCandidatePoolSize: 10,
            bundlePolicy: 'max-bundle',
            rtcpMuxPolicy: 'require',
            iceTransportPolicy: 'all'
        };
    }

    async updateConnectionStatus(connectionId, status) {
        const connection = await this.db.getConnection();
        
        try {
            await connection.execute(
                'UPDATE agent_webrtc_details SET connection_status = ?, last_ping = NOW(), updated_at = NOW() WHERE id = ?',
                [status, connectionId]
            );

            return { success: true };

        } catch (error) {
            this.logger.error('Update connection status error:', error);
            return { success: false };
        } finally {
            connection.release();
        }
    }

    async handleHeartbeat(connectionId) {
        const connection = await this.db.getConnection();
        
        try {
            await connection.execute(
                'UPDATE agent_webrtc_details SET last_ping = NOW() WHERE id = ?',
                [connectionId]
            );

            return { success: true };

        } catch (error) {
            this.logger.error('Heartbeat update error:', error);
            return { success: false };
        } finally {
            connection.release();
        }
    }

    async disconnectAgent(agentId) {
        const connection = await this.db.getConnection();
        
        try {
            await connection.execute(
                'UPDATE agent_webrtc_details SET connection_status = "disconnected", updated_at = NOW() WHERE agent_id = ? AND connection_status IN ("connected", "connecting")',
                [agentId]
            );

            this.logger.info(`Disconnected all WebRTC connections for agent ${agentId}`);
            
            // Log disconnection
            await this.logWebRTCEvent(agentId, 'disconnection', {}, true);

            return { success: true };

        } catch (error) {
            this.logger.error('Agent disconnection error:', error);
            return { success: false };
        } finally {
            connection.release();
        }
    }

    async getConnectionDetails(agentId) {
        const connection = await this.db.getConnection();
        
        try {
            const [connections] = await connection.execute(
                'SELECT * FROM agent_webrtc_details WHERE agent_id = ? ORDER BY created_at DESC LIMIT 5',
                [agentId]
            );

            return connections;

        } catch (error) {
            this.logger.error('Get connection details error:', error);
            throw error;
        } finally {
            connection.release();
        }
    }

    async logWebRTCEvent(agentId, eventType, details, success) {
        const connection = await this.db.getConnection();
        
        try {
            await connection.execute(
                'INSERT INTO cti_non_login_logs (agent_id, action, details, success, created_at) VALUES (?, ?, ?, ?, NOW())',
                [agentId, `webrtc_${eventType}`, JSON.stringify(details), success ? 1 : 0]
            );

        } catch (error) {
            this.logger.error('Failed to log WebRTC event:', error);
        } finally {
            connection.release();
        }
    }

    async cleanupStaleConnections() {
        const connection = await this.db.getConnection();
        
        try {
            // Mark connections as disconnected if they haven't pinged in 10 minutes
            const [result] = await connection.execute(
                'UPDATE agent_webrtc_details SET connection_status = "disconnected", updated_at = NOW() WHERE connection_status IN ("connected", "connecting") AND (last_ping IS NULL OR last_ping < DATE_SUB(NOW(), INTERVAL 10 MINUTE))'
            );

            if (result.affectedRows > 0) {
                this.logger.info(`Cleaned up ${result.affectedRows} stale WebRTC connections`);
            }

        } catch (error) {
            this.logger.error('Cleanup stale connections error:', error);
        } finally {
            connection.release();
        }
    }

    async getWebRTCStatistics() {
        const connection = await this.db.getConnection();
        
        try {
            const [totalConnections] = await connection.execute(
                'SELECT COUNT(*) as count FROM agent_webrtc_details WHERE DATE(created_at) = CURDATE()'
            );

            const [activeConnections] = await connection.execute(
                'SELECT COUNT(*) as count FROM agent_webrtc_details WHERE connection_status = "connected"'
            );

            const [failedConnections] = await connection.execute(
                'SELECT COUNT(*) as count FROM agent_webrtc_details WHERE connection_status = "failed" AND DATE(created_at) = CURDATE()'
            );

            const [serverStats] = await connection.execute(
                'SELECT agent_webrtc_server, COUNT(*) as connection_count FROM agent_webrtc_details WHERE connection_status = "connected" GROUP BY agent_webrtc_server'
            );

            return {
                todayTotal: totalConnections[0].count,
                currentActive: activeConnections[0].count,
                todayFailed: failedConnections[0].count,
                serverDistribution: serverStats,
                timestamp: new Date().toISOString()
            };

        } catch (error) {
            this.logger.error('Get WebRTC statistics error:', error);
            throw error;
        } finally {
            connection.release();
        }
    }
}

module.exports = WebRTCService;