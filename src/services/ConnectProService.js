const Database = require('../utils/Database');
const Logger = require('../utils/Logger');

class ConnectProService {
    constructor() {
        this.db = new Database();
        this.logger = new Logger();
    }

    async checkIPWhitelist(clientIP) {
        const connection = await this.db.getConnection();
        
        try {
            // Clean up IPv6 formatting (remove ::ffff: prefix for IPv4-mapped addresses)
            const cleanIP = clientIP.replace(/^::ffff:/, '');
            
            // Check for exact IP match
            const [exactMatch] = await connection.execute(
                'SELECT * FROM ip_whitelist WHERE ip_address = ? AND is_active = 1',
                [cleanIP]
            );

            if (exactMatch.length > 0) {
                this.logger.info(`IP ${cleanIP} found in whitelist (exact match)`);
                return true;
            }

            // Check for IP range matches (CIDR notation)
            const [ranges] = await connection.execute(
                'SELECT ip_address, ip_range FROM ip_whitelist WHERE ip_range IS NOT NULL AND is_active = 1'
            );

            for (const range of ranges) {
                if (this.isIPInRange(cleanIP, range.ip_range || range.ip_address)) {
                    this.logger.info(`IP ${cleanIP} found in whitelist (range match: ${range.ip_range || range.ip_address})`);
                    return true;
                }
            }

            // Allow localhost and local networks for development
            if (this.isLocalIP(cleanIP)) {
                this.logger.info(`IP ${cleanIP} allowed as local/development IP`);
                return true;
            }

            this.logger.warn(`IP ${cleanIP} not found in whitelist`);
            return false;

        } catch (error) {
            this.logger.error('IP whitelist check error:', error);
            // In case of error, we might want to allow or deny based on security policy
            // For now, we'll deny to be safe
            return false;
        } finally {
            connection.release();
        }
    }

    async checkConnectProAvailability(agentId, campaignId) {
        const connection = await this.db.getConnection();
        
        try {
            // Check agent status
            const [agents] = await connection.execute(
                'SELECT is_active, login_status, agent_status, access_token FROM agents WHERE agent_id = ?',
                [agentId]
            );

            if (agents.length === 0) {
                return {
                    available: false,
                    reason: 'Agent not found'
                };
            }

            const agent = agents[0];

            if (!agent.is_active) {
                return {
                    available: false,
                    reason: 'Agent account is inactive'
                };
            }

            if (agent.login_status !== 'logged_in') {
                return {
                    available: false,
                    reason: 'Agent not logged in'
                };
            }

            if (!agent.access_token) {
                return {
                    available: false,
                    reason: 'Agent authentication token missing'
                };
            }

            // Check campaign status and Connect Pro enablement
            const [campaigns] = await connection.execute(
                'SELECT is_active, connect_pro_enabled FROM campaigns WHERE campaign_id = ?',
                [campaignId]
            );

            if (campaigns.length === 0) {
                return {
                    available: false,
                    reason: 'Campaign not found'
                };
            }

            const campaign = campaigns[0];

            if (!campaign.is_active) {
                return {
                    available: false,
                    reason: 'Campaign is inactive'
                };
            }

            if (!campaign.connect_pro_enabled) {
                return {
                    available: false,
                    reason: 'Connect Pro is disabled for this campaign'
                };
            }

            // Check campaign assignment
            const [assignments] = await connection.execute(
                'SELECT is_active FROM campaign_agents WHERE campaign_id = ? AND agent_id = ?',
                [campaignId, agentId]
            );

            if (assignments.length === 0 || !assignments[0].is_active) {
                return {
                    available: false,
                    reason: 'Agent is not assigned to this campaign or assignment is inactive'
                };
            }

            // All checks passed - Connect Pro is available
            this.logger.info(`Connect Pro available for agent ${agentId} on campaign ${campaignId}`);
            
            return {
                available: true,
                reason: 'Connect Pro is available'
            };

        } catch (error) {
            this.logger.error('Connect Pro availability check error:', error);
            return {
                available: false,
                reason: 'System error checking Connect Pro availability'
            };
        } finally {
            connection.release();
        }
    }

    async addIPToWhitelist(ipAddress, agencyName, ipRange = null) {
        const connection = await this.db.getConnection();
        
        try {
            const [result] = await connection.execute(
                'INSERT INTO ip_whitelist (ip_address, ip_range, agency_name, is_active, created_at) VALUES (?, ?, ?, 1, NOW())',
                [ipAddress, ipRange, agencyName]
            );

            this.logger.info(`Added IP to whitelist: ${ipAddress} (${agencyName})`);
            
            return {
                success: true,
                id: result.insertId
            };

        } catch (error) {
            this.logger.error('Add IP to whitelist error:', error);
            
            if (error.code === 'ER_DUP_ENTRY') {
                return {
                    success: false,
                    message: 'IP address already in whitelist'
                };
            }
            
            return {
                success: false,
                message: 'Failed to add IP to whitelist'
            };
        } finally {
            connection.release();
        }
    }

    async removeIPFromWhitelist(ipAddress) {
        const connection = await this.db.getConnection();
        
        try {
            await connection.execute(
                'UPDATE ip_whitelist SET is_active = 0, updated_at = NOW() WHERE ip_address = ?',
                [ipAddress]
            );

            this.logger.info(`Removed IP from whitelist: ${ipAddress}`);
            
            return { success: true };

        } catch (error) {
            this.logger.error('Remove IP from whitelist error:', error);
            return {
                success: false,
                message: 'Failed to remove IP from whitelist'
            };
        } finally {
            connection.release();
        }
    }

    async getWhitelistedIPs() {
        const connection = await this.db.getConnection();
        
        try {
            const [ips] = await connection.execute(
                'SELECT * FROM ip_whitelist WHERE is_active = 1 ORDER BY created_at DESC'
            );

            return ips;

        } catch (error) {
            this.logger.error('Get whitelisted IPs error:', error);
            throw error;
        } finally {
            connection.release();
        }
    }

    isIPInRange(ip, cidr) {
        try {
            // Simple CIDR check - in production, you'd want a more robust implementation
            if (!cidr.includes('/')) {
                return ip === cidr;
            }

            const [range, bits] = cidr.split('/');
            const mask = ~(2 ** (32 - bits) - 1);
            
            return (this.ip2int(ip) & mask) === (this.ip2int(range) & mask);

        } catch (error) {
            this.logger.error('IP range check error:', error);
            return false;
        }
    }

    ip2int(ip) {
        return ip.split('.').reduce((acc, octet) => (acc << 8) + parseInt(octet, 10), 0) >>> 0;
    }

    isLocalIP(ip) {
        const localRanges = [
            '127.0.0.1',      // localhost
            '::1',            // IPv6 localhost
            '0.0.0.0',        // any
        ];

        // Check for private IP ranges
        const privateRanges = [
            /^10\./,                    // 10.0.0.0/8
            /^192\.168\./,              // 192.168.0.0/16
            /^172\.(1[6-9]|2[0-9]|3[01])\./  // 172.16.0.0/12
        ];

        return localRanges.includes(ip) || privateRanges.some(range => range.test(ip));
    }

    async logConnectProAttempt(agentId, campaignId, ipAddress, success, reason) {
        const connection = await this.db.getConnection();
        
        try {
            await connection.execute(
                'INSERT INTO cti_non_login_logs (agent_id, action, details, ip_address, success, error_message, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
                [
                    agentId, 
                    'connect_pro_attempt', 
                    JSON.stringify({ campaignId, ipAddress }), 
                    ipAddress, 
                    success ? 1 : 0, 
                    success ? null : reason
                ]
            );

        } catch (error) {
            this.logger.error('Failed to log Connect Pro attempt:', error);
        } finally {
            connection.release();
        }
    }

    async getConnectProStats() {
        const connection = await this.db.getConnection();
        
        try {
            const [totalAgents] = await connection.execute(
                'SELECT COUNT(*) as count FROM agents WHERE is_active = 1'
            );

            const [loggedInAgents] = await connection.execute(
                'SELECT COUNT(*) as count FROM agents WHERE login_status = "logged_in" AND is_active = 1'
            );

            const [activeCampaigns] = await connection.execute(
                'SELECT COUNT(*) as count FROM campaigns WHERE is_active = 1 AND connect_pro_enabled = 1'
            );

            const [activeConnections] = await connection.execute(
                'SELECT COUNT(*) as count FROM agent_webrtc_details WHERE connection_status = "connected"'
            );

            const [todayLogins] = await connection.execute(
                'SELECT COUNT(*) as count FROM cti_login_logs WHERE action = "login" AND success = 1 AND DATE(created_at) = CURDATE()'
            );

            return {
                totalAgents: totalAgents[0].count,
                loggedInAgents: loggedInAgents[0].count,
                activeCampaigns: activeCampaigns[0].count,
                activeConnections: activeConnections[0].count,
                todayLogins: todayLogins[0].count,
                timestamp: new Date().toISOString()
            };

        } catch (error) {
            this.logger.error('Get Connect Pro stats error:', error);
            throw error;
        } finally {
            connection.release();
        }
    }
}

module.exports = ConnectProService;