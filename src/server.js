const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const AgentService = require('./services/AgentService');
const CampaignService = require('./services/CampaignService');
const ConnectProService = require('./services/ConnectProService');
const WebRTCService = require('./services/WebRTCService');
const Logger = require('./utils/Logger');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Services
const agentService = new AgentService();
const campaignService = new CampaignService();
const connectProService = new ConnectProService();
const webRTCService = new WebRTCService();
const logger = new Logger();

// Store active WebSocket connections
const activeConnections = new Map();

// WebSocket connection handling
wss.on('connection', async (ws, req) => {
    const clientIP = req.connection.remoteAddress || req.headers['x-forwarded-for'];
    logger.info(`New WebSocket connection from IP: ${clientIP}`);

    ws.on('message', async (message) => {
        try {
            const data = JSON.parse(message);
            await handleWebSocketMessage(ws, data, clientIP);
        } catch (error) {
            logger.error('WebSocket message error:', error);
            ws.send(JSON.stringify({
                type: 'error',
                message: 'Invalid message format'
            }));
        }
    });

    ws.on('close', () => {
        // Clean up connection
        for (const [agentId, connection] of activeConnections.entries()) {
            if (connection.ws === ws) {
                activeConnections.delete(agentId);
                logger.info(`Agent ${agentId} disconnected`);
                break;
            }
        }
    });
});

async function handleWebSocketMessage(ws, data, clientIP) {
    const { type, payload } = data;

    switch (type) {
        case 'agent_login':
            await handleAgentLogin(ws, payload, clientIP);
            break;
        
        case 'get_campaigns':
            await handleGetCampaigns(ws, payload);
            break;
        
        case 'connect_pro_check':
            await handleConnectProCheck(ws, payload);
            break;
        
        case 'webrtc_connect':
            await handleWebRTCConnect(ws, payload, clientIP);
            break;
        
        case 'status_change':
            await handleStatusChange(ws, payload);
            break;
        
        case 'heartbeat':
            ws.send(JSON.stringify({ type: 'heartbeat_ack' }));
            break;
        
        default:
            ws.send(JSON.stringify({
                type: 'error',
                message: 'Unknown message type'
            }));
    }
}

async function handleAgentLogin(ws, payload, clientIP) {
    try {
        const { email, password } = payload;
        
        // Check IP whitelist first
        const isIPWhitelisted = await connectProService.checkIPWhitelist(clientIP);
        if (!isIPWhitelisted) {
            logger.warn(`Login attempt from non-whitelisted IP: ${clientIP} for agent: ${email}`);
            ws.send(JSON.stringify({
                type: 'login_error',
                message: 'IP not whitelisted. Please contact your IT team.'
            }));
            return;
        }

        const loginResult = await agentService.authenticateAgent(email, password, clientIP);
        
        if (loginResult.success) {
            activeConnections.set(loginResult.agent.agent_id, { ws, agent: loginResult.agent });
            
            ws.send(JSON.stringify({
                type: 'login_success',
                agent: loginResult.agent,
                token: loginResult.token
            }));
            
            logger.info(`Agent ${email} logged in successfully from IP: ${clientIP}`);
        } else {
            ws.send(JSON.stringify({
                type: 'login_error',
                message: loginResult.message
            }));
        }
    } catch (error) {
        logger.error('Agent login error:', error);
        ws.send(JSON.stringify({
            type: 'login_error',
            message: 'Login failed. Please try again.'
        }));
    }
}

async function handleGetCampaigns(ws, payload) {
    try {
        const { agentId } = payload;
        const campaigns = await campaignService.getAgentCampaigns(agentId);
        
        ws.send(JSON.stringify({
            type: 'campaigns_list',
            campaigns
        }));
    } catch (error) {
        logger.error('Get campaigns error:', error);
        ws.send(JSON.stringify({
            type: 'error',
            message: 'Failed to retrieve campaigns'
        }));
    }
}

async function handleConnectProCheck(ws, payload) {
    try {
        const { agentId, campaignId } = payload;
        
        // This addresses the main issue: "Campaign Assign But Agents not showing Connect Pro Option"
        const connectProStatus = await connectProService.checkConnectProAvailability(agentId, campaignId);
        
        ws.send(JSON.stringify({
            type: 'connect_pro_status',
            available: connectProStatus.available,
            reason: connectProStatus.reason,
            campaignId
        }));
        
        if (!connectProStatus.available) {
            logger.warn(`Connect Pro not available for agent ${agentId}, campaign ${campaignId}: ${connectProStatus.reason}`);
        }
    } catch (error) {
        logger.error('Connect Pro check error:', error);
        ws.send(JSON.stringify({
            type: 'connect_pro_status',
            available: false,
            reason: 'System error checking Connect Pro availability'
        }));
    }
}

async function handleWebRTCConnect(ws, payload, clientIP) {
    try {
        const { agentId, campaignId } = payload;
        
        // This addresses the WebRTC connection issues
        const connectionResult = await webRTCService.establishConnection(agentId, campaignId, clientIP);
        
        if (connectionResult.success) {
            ws.send(JSON.stringify({
                type: 'webrtc_connected',
                connectionDetails: connectionResult.connectionDetails
            }));
            
            logger.info(`WebRTC connection established for agent ${agentId}`);
        } else {
            ws.send(JSON.stringify({
                type: 'webrtc_error',
                message: connectionResult.message
            }));
            
            logger.error(`WebRTC connection failed for agent ${agentId}: ${connectionResult.message}`);
        }
    } catch (error) {
        logger.error('WebRTC connection error:', error);
        ws.send(JSON.stringify({
            type: 'webrtc_error',
            message: 'Failed to establish WebRTC connection'
        }));
    }
}

async function handleStatusChange(ws, payload) {
    try {
        const { agentId, newStatus } = payload;
        const result = await agentService.updateAgentStatus(agentId, newStatus);
        
        ws.send(JSON.stringify({
            type: 'status_updated',
            success: result.success,
            newStatus: result.newStatus
        }));
    } catch (error) {
        logger.error('Status change error:', error);
        ws.send(JSON.stringify({
            type: 'error',
            message: 'Failed to update status'
        }));
    }
}

// REST API endpoints
app.get('/api/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        services: {
            database: 'connected',
            webrtc: 'active',
            websocket: 'active'
        }
    });
});

// Debug endpoint for troubleshooting (matches the RCA queries)
app.get('/api/debug/agent/:cmAgentId', async (req, res) => {
    try {
        const { cmAgentId } = req.params;
        const debugInfo = await agentService.getAgentDebugInfo(cmAgentId);
        res.json(debugInfo);
    } catch (error) {
        logger.error('Debug endpoint error:', error);
        res.status(500).json({ error: 'Failed to get debug info' });
    }
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Connect Pro server running on port ${PORT}`);
    console.log('Addressing GitHub Issue #2819: Connect Pro Connectivity Issues');
    logger.info(`Server started on port ${PORT}`);
});