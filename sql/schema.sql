-- Connect Pro Diagnostic System Database Schema
-- Based on the RCA queries and GitHub issue requirements

-- Agents table (from RCA queries)
CREATE TABLE agents (
    agent_id SERIAL PRIMARY KEY,
    cm_agent_id VARCHAR(255) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    username VARCHAR(255),
    phone VARCHAR(50),
    supervisor BOOLEAN DEFAULT FALSE,
    access_token TEXT,
    login_status VARCHAR(50) DEFAULT 'offline',
    agent_status VARCHAR(50) DEFAULT 'inactive',
    is_active BOOLEAN DEFAULT TRUE,
    dial_mode VARCHAR(50) DEFAULT 'manual',
    vendor_comments TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Agent WebRTC details (from RCA queries)
CREATE TABLE agent_webrtc_details (
    id SERIAL PRIMARY KEY,
    agent_id INTEGER UNIQUE NOT NULL REFERENCES agents(agent_id),
    agent_webrtc_id VARCHAR(255),
    agent_webrtc_server VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- CTI login logs (from RCA queries)
CREATE TABLE cti_login_logs (
    id SERIAL PRIMARY KEY,
    agent_id INTEGER NOT NULL REFERENCES agents(agent_id),
    event_type VARCHAR(50) NOT NULL,
    status_from VARCHAR(50),
    status_to VARCHAR(50),
    ip_address INET,
    user_agent TEXT,
    session_id VARCHAR(255),
    response_code INTEGER,
    response_message TEXT,
    error_details JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- CTI non-login logs (from RCA queries)
CREATE TABLE cti_non_login_logs (
    id SERIAL PRIMARY KEY,
    agent_id INTEGER NOT NULL REFERENCES agents(agent_id),
    event_type VARCHAR(50) NOT NULL,
    campaign_id VARCHAR(50),
    call_id VARCHAR(255),
    customer_number VARCHAR(50),
    event_data JSONB,
    ip_address INET,
    response_code INTEGER,
    response_message TEXT,
    error_details JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- CTI save agent errors (from RCA queries)
CREATE TABLE cti_save_agent_errs (
    id SERIAL PRIMARY KEY,
    agent_id INTEGER NOT NULL REFERENCES agents(agent_id),
    operation_type VARCHAR(50) NOT NULL,
    error_code VARCHAR(50),
    error_message TEXT,
    error_details JSONB,
    request_data JSONB,
    retry_count INTEGER DEFAULT 0,
    resolved VARCHAR(10) DEFAULT 'false',
    ip_address INET,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Campaigns table (based on GitHub issue)
CREATE TABLE campaigns (
    id SERIAL PRIMARY KEY,
    campaign_id VARCHAR(50) UNIQUE NOT NULL,
    campaign_name VARCHAR(255) NOT NULL,
    campaign_type VARCHAR(100),
    lot_name VARCHAR(255),
    schedule_time VARCHAR(50),
    connect_pro_enabled BOOLEAN DEFAULT TRUE,
    connect_pro_required BOOLEAN DEFAULT FALSE,
    status VARCHAR(50) DEFAULT 'active',
    assigned_agents JSONB,
    known_issues TEXT,
    last_connectivity_check TIMESTAMP,
    connectivity_status VARCHAR(50) DEFAULT 'unknown',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- IP Whitelist table (for managing agency IPs)
CREATE TABLE ip_whitelist (
    id SERIAL PRIMARY KEY,
    ip_address INET NOT NULL,
    subnet_mask VARCHAR(18),
    agency_name VARCHAR(255) NOT NULL,
    contact_email VARCHAR(255),
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    added_by VARCHAR(255),
    approved_by VARCHAR(255),
    approval_status VARCHAR(50) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    approved_at TIMESTAMP,
    last_used TIMESTAMP,
    access_count INTEGER DEFAULT 0,
    last_access_attempt TIMESTAMP
);

-- Indexes for performance
CREATE INDEX idx_agents_cm_agent_id ON agents(cm_agent_id);
CREATE INDEX idx_agents_email ON agents(email);
CREATE INDEX idx_agents_status ON agents(agent_status, is_active);

CREATE INDEX idx_webrtc_agent_id ON agent_webrtc_details(agent_id);

CREATE INDEX idx_cti_login_logs_agent_id ON cti_login_logs(agent_id);
CREATE INDEX idx_cti_login_logs_created_at ON cti_login_logs(created_at DESC);

CREATE INDEX idx_cti_non_login_logs_agent_id ON cti_non_login_logs(agent_id);
CREATE INDEX idx_cti_non_login_logs_created_at ON cti_non_login_logs(created_at DESC);
CREATE INDEX idx_cti_non_login_logs_campaign_id ON cti_non_login_logs(campaign_id);

CREATE INDEX idx_cti_save_agent_errs_agent_id ON cti_save_agent_errs(agent_id);
CREATE INDEX idx_cti_save_agent_errs_created_at ON cti_save_agent_errs(created_at DESC);

CREATE INDEX idx_campaigns_campaign_id ON campaigns(campaign_id);
CREATE INDEX idx_campaigns_status ON campaigns(status);

CREATE INDEX idx_ip_whitelist_ip ON ip_whitelist(ip_address);
CREATE INDEX idx_ip_whitelist_agency ON ip_whitelist(agency_name);
CREATE INDEX idx_ip_whitelist_status ON ip_whitelist(approval_status, is_active);

-- Comments for documentation
COMMENT ON TABLE agents IS 'Agent information matching RCA diagnostic queries';
COMMENT ON TABLE agent_webrtc_details IS 'WebRTC details for Connect Pro connectivity';
COMMENT ON TABLE cti_login_logs IS 'CTI login/logout activity logs for troubleshooting';
COMMENT ON TABLE cti_non_login_logs IS 'CTI non-login activity logs for troubleshooting';
COMMENT ON TABLE cti_save_agent_errs IS 'CTI agent registration errors for troubleshooting';
COMMENT ON TABLE campaigns IS 'Campaign information with Connect Pro settings';
COMMENT ON TABLE ip_whitelist IS 'IP addresses whitelisted for agency access';