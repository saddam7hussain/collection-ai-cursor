const Database = require('../utils/Database');
const Logger = require('../utils/Logger');

class CampaignService {
    constructor() {
        this.db = new Database();
        this.logger = new Logger();
    }

    async getAgentCampaigns(agentId) {
        const connection = await this.db.getConnection();
        
        try {
            const [campaigns] = await connection.execute(`
                SELECT 
                    c.campaign_id,
                    c.campaign_name,
                    c.campaign_type,
                    c.connect_pro_enabled,
                    ca.assigned_at,
                    ca.is_active as assignment_active
                FROM campaigns c
                INNER JOIN campaign_agents ca ON c.campaign_id = ca.campaign_id
                WHERE ca.agent_id = ? 
                AND ca.is_active = 1 
                AND c.is_active = 1
                ORDER BY ca.assigned_at DESC
            `, [agentId]);

            // Add Connect Pro availability status for each campaign
            const campaignsWithStatus = await Promise.all(campaigns.map(async (campaign) => {
                const connectProStatus = await this.checkConnectProAvailability(agentId, campaign.campaign_id);
                
                return {
                    ...campaign,
                    connect_pro_available: connectProStatus.available,
                    connect_pro_reason: connectProStatus.reason
                };
            }));

            this.logger.info(`Retrieved ${campaigns.length} campaigns for agent ${agentId}`);
            
            return campaignsWithStatus;

        } catch (error) {
            this.logger.error('Get agent campaigns error:', error);
            throw error;
        } finally {
            connection.release();
        }
    }

    async checkConnectProAvailability(agentId, campaignId) {
        const connection = await this.db.getConnection();
        
        try {
            // Check if campaign exists and has Connect Pro enabled
            const [campaigns] = await connection.execute(
                'SELECT connect_pro_enabled, is_active FROM campaigns WHERE campaign_id = ?',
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
                    reason: 'Connect Pro not enabled for this campaign'
                };
            }

            // Check if agent is properly assigned to the campaign
            const [assignments] = await connection.execute(
                'SELECT is_active FROM campaign_agents WHERE campaign_id = ? AND agent_id = ?',
                [campaignId, agentId]
            );

            if (assignments.length === 0 || !assignments[0].is_active) {
                return {
                    available: false,
                    reason: 'Agent not assigned to this campaign or assignment inactive'
                };
            }

            // Check agent status
            const [agents] = await connection.execute(
                'SELECT is_active, login_status, agent_status FROM agents WHERE agent_id = ?',
                [agentId]
            );

            if (agents.length === 0 || !agents[0].is_active) {
                return {
                    available: false,
                    reason: 'Agent account inactive'
                };
            }

            const agent = agents[0];
            
            if (agent.login_status !== 'logged_in') {
                return {
                    available: false,
                    reason: 'Agent not logged in'
                };
            }

            // Check WebRTC connection status
            const [webrtcDetails] = await connection.execute(
                'SELECT connection_status FROM agent_webrtc_details WHERE agent_id = ? ORDER BY created_at DESC LIMIT 1',
                [agentId]
            );

            // If no WebRTC record exists, we can still allow Connect Pro but note it
            if (webrtcDetails.length === 0) {
                this.logger.warn(`No WebRTC connection record for agent ${agentId}`);
                return {
                    available: true,
                    reason: 'Connect Pro available - WebRTC connection will be established'
                };
            }

            const webrtcStatus = webrtcDetails[0].connection_status;
            
            if (webrtcStatus === 'failed') {
                return {
                    available: false,
                    reason: 'WebRTC connection failed - please refresh and try again'
                };
            }

            // All checks passed
            return {
                available: true,
                reason: 'Connect Pro available'
            };

        } catch (error) {
            this.logger.error('Connect Pro availability check error:', error);
            return {
                available: false,
                reason: 'System error checking availability'
            };
        } finally {
            connection.release();
        }
    }

    async assignAgentToCampaign(agentId, campaignId) {
        const connection = await this.db.getConnection();
        
        try {
            // Check if assignment already exists
            const [existing] = await connection.execute(
                'SELECT id, is_active FROM campaign_agents WHERE campaign_id = ? AND agent_id = ?',
                [campaignId, agentId]
            );

            if (existing.length > 0) {
                // Reactivate if it was inactive
                if (!existing[0].is_active) {
                    await connection.execute(
                        'UPDATE campaign_agents SET is_active = 1 WHERE id = ?',
                        [existing[0].id]
                    );
                    
                    this.logger.info(`Reactivated campaign assignment: agent ${agentId} to campaign ${campaignId}`);
                    return { success: true, message: 'Assignment reactivated' };
                }
                
                return { success: true, message: 'Agent already assigned to campaign' };
            }

            // Create new assignment
            await connection.execute(
                'INSERT INTO campaign_agents (campaign_id, agent_id, assigned_at, is_active) VALUES (?, ?, NOW(), 1)',
                [campaignId, agentId]
            );

            this.logger.info(`Assigned agent ${agentId} to campaign ${campaignId}`);
            
            return { success: true, message: 'Agent assigned to campaign successfully' };

        } catch (error) {
            this.logger.error('Campaign assignment error:', error);
            return { success: false, message: 'Assignment failed' };
        } finally {
            connection.release();
        }
    }

    async getCampaignDetails(campaignId) {
        const connection = await this.db.getConnection();
        
        try {
            const [campaigns] = await connection.execute(
                'SELECT * FROM campaigns WHERE campaign_id = ?',
                [campaignId]
            );

            if (campaigns.length === 0) {
                return null;
            }

            const campaign = campaigns[0];

            // Get assigned agents count
            const [agentCount] = await connection.execute(
                'SELECT COUNT(*) as agent_count FROM campaign_agents WHERE campaign_id = ? AND is_active = 1',
                [campaignId]
            );

            return {
                ...campaign,
                assigned_agents: agentCount[0].agent_count
            };

        } catch (error) {
            this.logger.error('Get campaign details error:', error);
            throw error;
        } finally {
            connection.release();
        }
    }

    async createCampaign(campaignData) {
        const connection = await this.db.getConnection();
        
        try {
            const { campaign_name, campaign_type = 'outbound', connect_pro_enabled = true } = campaignData;
            
            const [result] = await connection.execute(
                'INSERT INTO campaigns (campaign_name, campaign_type, connect_pro_enabled, is_active, created_at) VALUES (?, ?, ?, 1, NOW())',
                [campaign_name, campaign_type, connect_pro_enabled ? 1 : 0]
            );

            this.logger.info(`Campaign created: ${campaign_name} (ID: ${result.insertId})`);
            
            return {
                success: true,
                campaign_id: result.insertId
            };

        } catch (error) {
            this.logger.error('Campaign creation error:', error);
            return {
                success: false,
                message: 'Campaign creation failed'
            };
        } finally {
            connection.release();
        }
    }

    async updateCampaignConnectProStatus(campaignId, enabled) {
        const connection = await this.db.getConnection();
        
        try {
            await connection.execute(
                'UPDATE campaigns SET connect_pro_enabled = ?, updated_at = NOW() WHERE campaign_id = ?',
                [enabled ? 1 : 0, campaignId]
            );

            this.logger.info(`Updated Connect Pro status for campaign ${campaignId}: ${enabled ? 'enabled' : 'disabled'}`);
            
            return { success: true };

        } catch (error) {
            this.logger.error('Update campaign Connect Pro status error:', error);
            return { success: false, message: 'Update failed' };
        } finally {
            connection.release();
        }
    }
}

module.exports = CampaignService;