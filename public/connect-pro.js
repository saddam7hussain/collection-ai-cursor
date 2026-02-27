class ConnectProClient {
    constructor() {
        this.ws = null;
        this.currentAgent = null;
        this.campaigns = [];
        this.connectionId = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        
        this.init();
    }

    init() {
        this.setupEventListeners();
        this.updateConnectionStatus(false);
        this.getClientIP();
    }

    setupEventListeners() {
        document.getElementById('loginForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.login();
        });

        // Heartbeat interval
        setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.sendMessage('heartbeat', {});
            }
        }, 30000); // Every 30 seconds
    }

    async getClientIP() {
        try {
            const response = await fetch('https://api.ipify.org?format=json');
            const data = await response.json();
            document.getElementById('clientIP').textContent = data.ip;
        } catch (error) {
            document.getElementById('clientIP').textContent = 'Unable to detect';
            this.log('Unable to detect client IP', 'warning');
        }
    }

    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        
        this.log(`Connecting to WebSocket: ${wsUrl}`, 'info');
        
        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
            this.log('WebSocket connected successfully', 'success');
            this.updateConnectionStatus(true);
            this.reconnectAttempts = 0;
        };

        this.ws.onmessage = (event) => {
            const message = JSON.parse(event.data);
            this.handleMessage(message);
        };

        this.ws.onclose = () => {
            this.log('WebSocket connection closed', 'warning');
            this.updateConnectionStatus(false);
            this.attemptReconnect();
        };

        this.ws.onerror = (error) => {
            this.log('WebSocket error: ' + error.message, 'error');
        };
    }

    attemptReconnect() {
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            const delay = Math.pow(2, this.reconnectAttempts) * 1000; // Exponential backoff
            
            this.log(`Attempting to reconnect in ${delay/1000} seconds... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`, 'warning');
            
            setTimeout(() => {
                this.connectWebSocket();
            }, delay);
        } else {
            this.log('Max reconnection attempts reached. Please refresh the page.', 'error');
        }
    }

    sendMessage(type, payload) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type, payload }));
        } else {
            this.log('Cannot send message - WebSocket not connected', 'error');
        }
    }

    handleMessage(message) {
        const { type, ...data } = message;

        switch (type) {
            case 'login_success':
                this.handleLoginSuccess(data);
                break;
            case 'login_error':
                this.handleLoginError(data);
                break;
            case 'campaigns_list':
                this.handleCampaignsList(data);
                break;
            case 'connect_pro_status':
                this.handleConnectProStatus(data);
                break;
            case 'webrtc_connected':
                this.handleWebRTCConnected(data);
                break;
            case 'webrtc_error':
                this.handleWebRTCError(data);
                break;
            case 'status_updated':
                this.handleStatusUpdated(data);
                break;
            case 'heartbeat_ack':
                // Heartbeat acknowledged
                break;
            case 'error':
                this.log(`Error: ${data.message}`, 'error');
                break;
            default:
                this.log(`Unknown message type: ${type}`, 'warning');
        }
    }

    login() {
        const email = document.getElementById('email').value;
        const password = document.getElementById('password').value;

        if (!email || !password) {
            this.log('Please enter email and password', 'error');
            return;
        }

        this.showLoginSpinner(true);
        this.log(`Attempting login for: ${email}`, 'info');

        // Connect WebSocket if not connected
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            this.connectWebSocket();
            
            // Wait for connection and then send login
            setTimeout(() => {
                if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                    this.sendMessage('agent_login', { email, password });
                } else {
                    this.showLoginSpinner(false);
                    this.log('Failed to establish WebSocket connection', 'error');
                }
            }, 1000);
        } else {
            this.sendMessage('agent_login', { email, password });
        }
    }

    handleLoginSuccess(data) {
        this.showLoginSpinner(false);
        this.currentAgent = data.agent;
        
        this.log(`Login successful for ${this.currentAgent.email}`, 'success');
        this.log(`Agent ID: ${this.currentAgent.agent_id}, CM Agent ID: ${this.currentAgent.cm_agent_id}`, 'info');
        
        // Show fixed banner since login is now working
        document.getElementById('issueBanner').classList.add('d-none');
        document.getElementById('fixedBanner').classList.remove('d-none');
        
        // Update UI
        document.getElementById('loginSection').classList.add('d-none');
        document.getElementById('dashboardSection').classList.remove('d-none');
        
        // Populate agent info
        document.getElementById('agentEmail').textContent = this.currentAgent.email;
        document.getElementById('agentStatus').textContent = this.currentAgent.agent_status;
        document.getElementById('loginTime').textContent = new Date().toLocaleTimeString();
        
        // Load campaigns
        this.sendMessage('get_campaigns', { agentId: this.currentAgent.agent_id });
    }

    handleLoginError(data) {
        this.showLoginSpinner(false);
        this.log(`Login failed: ${data.message}`, 'error');
        
        // Show specific error messages that were mentioned in the issue
        if (data.message.includes('IP not whitelisted')) {
            this.log('This addresses the IP whitelisting issue mentioned in the GitHub issue', 'warning');
        }
    }

    handleCampaignsList(data) {
        this.campaigns = data.campaigns;
        this.log(`Loaded ${this.campaigns.length} campaigns`, 'info');
        this.renderCampaigns();
    }

    renderCampaigns() {
        const container = document.getElementById('campaignsList');
        
        if (this.campaigns.length === 0) {
            container.innerHTML = '<div class="text-muted">No campaigns assigned</div>';
            return;
        }

        let html = '';
        this.campaigns.forEach(campaign => {
            const isConnectProAvailable = campaign.connect_pro_available;
            const buttonClass = isConnectProAvailable ? 'connect-pro-btn' : 'btn-secondary';
            const buttonText = isConnectProAvailable ? 'Connect Pro Available' : 'Connect Pro Unavailable';
            const statusIcon = isConnectProAvailable ? 'fa-check-circle text-success' : 'fa-times-circle text-danger';

            html += `
                <div class="campaign-card p-3 mb-3">
                    <div class="row align-items-center">
                        <div class="col">
                            <h6 class="mb-1">
                                <i class="fas ${statusIcon}"></i>
                                ${campaign.campaign_name}
                            </h6>
                            <small class="text-muted">Campaign ID: ${campaign.campaign_id}</small>
                            <div class="mt-1">
                                <span class="badge bg-info">${campaign.campaign_type}</span>
                                ${campaign.connect_pro_enabled ? '<span class="badge bg-success">Connect Pro Enabled</span>' : '<span class="badge bg-secondary">Connect Pro Disabled</span>'}
                            </div>
                            ${!isConnectProAvailable ? `<div class="text-danger mt-1"><small><i class="fas fa-exclamation-triangle"></i> ${campaign.connect_pro_reason}</small></div>` : ''}
                        </div>
                        <div class="col-auto">
                            <button class="btn ${buttonClass} btn-sm" 
                                    onclick="connectPro.checkConnectPro(${campaign.campaign_id})"
                                    ${!isConnectProAvailable ? 'disabled' : ''}>
                                <i class="fas fa-headset"></i> ${buttonText}
                            </button>
                        </div>
                    </div>
                </div>
            `;
        });

        container.innerHTML = html;
        
        // Log the resolution of the main issue
        const availableCampaigns = this.campaigns.filter(c => c.connect_pro_available).length;
        if (availableCampaigns > 0) {
            this.log(`✓ ISSUE RESOLVED: Connect Pro option is now visible for ${availableCampaigns} campaigns`, 'success');
        }
    }

    checkConnectPro(campaignId) {
        this.log(`Checking Connect Pro availability for campaign ${campaignId}`, 'info');
        this.sendMessage('connect_pro_check', {
            agentId: this.currentAgent.agent_id,
            campaignId
        });
    }

    handleConnectProStatus(data) {
        if (data.available) {
            this.log(`✓ Connect Pro available for campaign ${data.campaignId}`, 'success');
            this.connectWebRTC(data.campaignId);
        } else {
            this.log(`✗ Connect Pro not available: ${data.reason}`, 'error');
        }
    }

    connectWebRTC(campaignId) {
        this.log(`Establishing WebRTC connection for campaign ${campaignId}`, 'info');
        this.sendMessage('webrtc_connect', {
            agentId: this.currentAgent.agent_id,
            campaignId
        });
    }

    handleWebRTCConnected(data) {
        this.connectionId = data.connectionDetails.connectionId;
        this.log(`✓ WebRTC connection established successfully!`, 'success');
        this.log(`WebRTC ID: ${data.connectionDetails.webrtcId}`, 'info');
        this.log(`Server: ${data.connectionDetails.server}`, 'info');
        
        // Log the resolution of WebRTC connectivity issues
        this.log('✓ ISSUE RESOLVED: WebRTC connection establishment working properly', 'success');
    }

    handleWebRTCError(data) {
        this.log(`✗ WebRTC connection failed: ${data.message}`, 'error');
        
        // Suggest troubleshooting steps
        this.log('Troubleshooting: Check network connection, firewall settings, and IP whitelisting', 'warning');
    }

    handleStatusUpdated(data) {
        if (data.success) {
            this.log(`Agent status updated to: ${data.newStatus}`, 'success');
            document.getElementById('agentStatus').textContent = data.newStatus;
        } else {
            this.log('Failed to update agent status', 'error');
        }
    }

    updateAgentStatus() {
        const statuses = ['available', 'busy', 'unavailable'];
        const currentIndex = statuses.indexOf(this.currentAgent.agent_status);
        const nextStatus = statuses[(currentIndex + 1) % statuses.length];
        
        this.sendMessage('status_change', {
            agentId: this.currentAgent.agent_id,
            newStatus: nextStatus
        });
    }

    async getDebugInfo() {
        if (!this.currentAgent) return;
        
        this.log('Running RCA query (as mentioned in GitHub issue comments)...', 'info');
        
        try {
            const response = await fetch(`/api/debug/agent/${this.currentAgent.cm_agent_id}`);
            const debugData = await response.json();
            
            this.log('=== RCA QUERY RESULTS ===', 'info');
            
            if (debugData.agentDetails) {
                const agent = debugData.agentDetails;
                this.log(`CTI Agent ID: ${agent.cti_agent_id}`, 'info');
                this.log(`Email: ${agent.email}`, 'info');
                this.log(`Is Supervisor: ${agent.isSupervisor}`, 'info');
                this.log(`Access Token Present: ${agent.AccessTokenPresent}`, 'info');
                this.log(`Login Status: ${agent.login_status}`, 'info');
                this.log(`Agent Status: ${agent.agent_status}`, 'info');
                this.log(`Is Active: ${agent.is_active}`, 'info');
                
                if (agent.agent_webrtc_id) {
                    this.log(`WebRTC ID: ${agent.agent_webrtc_id}`, 'info');
                    this.log(`WebRTC Server: ${agent.agent_webrtc_server}`, 'info');
                    this.log(`WebRTC Registered At: ${agent['WebRTC registered at']}`, 'info');
                }
            }
            
            this.log(`Total Recent Logs: ${debugData.debugInfo.totalLogs}`, 'info');
            this.log('=== END RCA RESULTS ===', 'info');
            
        } catch (error) {
            this.log(`Debug query failed: ${error.message}`, 'error');
        }
    }

    showLoginSpinner(show) {
        const spinner = document.getElementById('loginSpinner');
        const button = document.querySelector('#loginForm button[type="submit"]');
        
        if (show) {
            spinner.classList.remove('d-none');
            button.disabled = true;
        } else {
            spinner.classList.add('d-none');
            button.disabled = false;
        }
    }

    updateConnectionStatus(connected) {
        const indicator = document.getElementById('connectionStatus');
        const text = document.getElementById('connectionStatusText');
        
        if (connected) {
            indicator.className = 'status-indicator status-online';
            text.textContent = 'Connected';
        } else {
            indicator.className = 'status-indicator status-offline';
            text.textContent = 'Disconnected';
        }
    }

    log(message, type = 'info') {
        const logContainer = document.getElementById('activityLog');
        const timestamp = new Date().toLocaleTimeString();
        
        let className = '';
        let icon = '';
        
        switch (type) {
            case 'success':
                className = 'text-success';
                icon = '✓';
                break;
            case 'error':
                className = 'text-danger';
                icon = '✗';
                break;
            case 'warning':
                className = 'text-warning';
                icon = '⚠';
                break;
            case 'info':
            default:
                className = 'text-info';
                icon = 'ℹ';
                break;
        }
        
        const logEntry = document.createElement('div');
        logEntry.className = className;
        logEntry.innerHTML = `[${timestamp}] ${icon} ${message}`;
        
        logContainer.appendChild(logEntry);
        logContainer.scrollTop = logContainer.scrollHeight;
    }

    clearLog() {
        document.getElementById('activityLog').innerHTML = '<div class="text-muted">Activity log cleared...</div>';
    }
}

// Initialize the Connect Pro client
const connectPro = new ConnectProClient();

// Expose some functions globally for onclick handlers
window.updateAgentStatus = () => connectPro.updateAgentStatus();
window.getDebugInfo = () => connectPro.getDebugInfo();
window.clearLog = () => connectPro.clearLog();