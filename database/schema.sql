-- Connect Pro Database Schema
-- Addresses connectivity issues mentioned in GitHub issue #2819

-- Agents table - stores agent information and connection status
CREATE TABLE IF NOT EXISTS agents (
    agent_id INT PRIMARY KEY AUTO_INCREMENT,
    cm_agent_id VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    username VARCHAR(100) NOT NULL,
    phone VARCHAR(20),
    supervisor TINYINT(1) DEFAULT 0,
    dial_mode ENUM('manual', 'auto', 'preview') DEFAULT 'manual',
    access_token TEXT,
    login_status ENUM('logged_in', 'logged_out', 'break', 'ready') DEFAULT 'logged_out',
    agent_status ENUM('available', 'busy', 'unavailable', 'offline') DEFAULT 'offline',
    is_active TINYINT(1) DEFAULT 1,
    vendor_comments TEXT,
    ip_address VARCHAR(45),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_cm_agent_id (cm_agent_id),
    INDEX idx_email (email),
    INDEX idx_is_active (is_active)
);

-- WebRTC connection details for agents
CREATE TABLE IF NOT EXISTS agent_webrtc_details (
    id INT PRIMARY KEY AUTO_INCREMENT,
    agent_id INT NOT NULL,
    agent_webrtc_id VARCHAR(100) NOT NULL,
    agent_webrtc_server VARCHAR(255) NOT NULL,
    connection_status ENUM('connected', 'disconnected', 'connecting', 'failed') DEFAULT 'disconnected',
    last_ping TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (agent_id) REFERENCES agents(agent_id) ON DELETE CASCADE,
    INDEX idx_agent_id (agent_id),
    INDEX idx_connection_status (connection_status)
);

-- Campaigns table
CREATE TABLE IF NOT EXISTS campaigns (
    campaign_id INT PRIMARY KEY AUTO_INCREMENT,
    campaign_name VARCHAR(255) NOT NULL,
    campaign_type ENUM('outbound', 'inbound', 'blended') DEFAULT 'outbound',
    is_active TINYINT(1) DEFAULT 1,
    connect_pro_enabled TINYINT(1) DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_is_active (is_active),
    INDEX idx_connect_pro_enabled (connect_pro_enabled)
);

-- Campaign agent assignments
CREATE TABLE IF NOT EXISTS campaign_agents (
    id INT PRIMARY KEY AUTO_INCREMENT,
    campaign_id INT NOT NULL,
    agent_id INT NOT NULL,
    assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    is_active TINYINT(1) DEFAULT 1,
    FOREIGN KEY (campaign_id) REFERENCES campaigns(campaign_id) ON DELETE CASCADE,
    FOREIGN KEY (agent_id) REFERENCES agents(agent_id) ON DELETE CASCADE,
    UNIQUE KEY unique_campaign_agent (campaign_id, agent_id),
    INDEX idx_campaign_id (campaign_id),
    INDEX idx_agent_id (agent_id)
);

-- IP whitelist for security
CREATE TABLE IF NOT EXISTS ip_whitelist (
    id INT PRIMARY KEY AUTO_INCREMENT,
    ip_address VARCHAR(45) NOT NULL,
    ip_range VARCHAR(45),
    agency_name VARCHAR(255),
    is_active TINYINT(1) DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_ip_address (ip_address),
    INDEX idx_is_active (is_active)
);

-- Logging tables for troubleshooting
CREATE TABLE IF NOT EXISTS cti_login_logs (
    id INT PRIMARY KEY AUTO_INCREMENT,
    agent_id INT NOT NULL,
    action ENUM('login', 'logout', 'status_change') NOT NULL,
    status VARCHAR(50),
    ip_address VARCHAR(45),
    user_agent TEXT,
    success TINYINT(1) DEFAULT 1,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (agent_id) REFERENCES agents(agent_id) ON DELETE CASCADE,
    INDEX idx_agent_id (agent_id),
    INDEX idx_created_at (created_at)
);

CREATE TABLE IF NOT EXISTS cti_non_login_logs (
    id INT PRIMARY KEY AUTO_INCREMENT,
    agent_id INT NOT NULL,
    action VARCHAR(100) NOT NULL,
    details TEXT,
    ip_address VARCHAR(45),
    success TINYINT(1) DEFAULT 1,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (agent_id) REFERENCES agents(agent_id) ON DELETE CASCADE,
    INDEX idx_agent_id (agent_id),
    INDEX idx_created_at (created_at)
);

CREATE TABLE IF NOT EXISTS cti_save_agent_errs (
    id INT PRIMARY KEY AUTO_INCREMENT,
    agent_id INT NOT NULL,
    error_type VARCHAR(100) NOT NULL,
    error_message TEXT,
    stack_trace TEXT,
    request_data JSON,
    ip_address VARCHAR(45),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (agent_id) REFERENCES agents(agent_id) ON DELETE CASCADE,
    INDEX idx_agent_id (agent_id),
    INDEX idx_error_type (error_type),
    INDEX idx_created_at (created_at)
);

-- Insert sample data for the issue mentioned in GitHub issue
INSERT INTO campaigns (campaign_id, campaign_name, campaign_type, connect_pro_enabled) VALUES
(17399935, 'Tamil Norm Lot8 (1:15pm)', 'outbound', 1),
(17399893, 'Hindi Retain & Flow Lot6 (1:15pm)', 'outbound', 1),
(17399885, 'Hindi DPD 4 On Lot1 (1:15pm)', 'outbound', 1),
(17399897, 'Hindi Non Delinquent Lot1 (1:15pm)', 'outbound', 1);

-- Insert sample agents from the issue
INSERT INTO agents (cm_agent_id, email, username, is_active) VALUES
('vaniroy8207', 'vaniroy8207@gmail.com', 'vaniroy8207', 1),
('mosesdraj', 'mosesdraj@gmail.com', 'mosesdraj', 1),
('rangriznargis7', 'rangriznargis7@gmail.com', 'rangriznargis7', 1),
('kajaljaiswal08092005', 'kajaljaiswal08092005@gmail.com', 'kajaljaiswal08092005', 1),
('hemlata4353', 'hemlata4353@gmail.com', 'hemlata4353', 1),
('dp3253243', 'dp3253243@gmail.com', 'dp3253243', 1),
('sonikumari16804', 'sonikumari16804@gmail.com', 'sonikumari16804', 1),
('neha11ali00', 'neha11ali00@gmail.com', 'neha11ali00', 1);

-- Insert IP whitelist for AchieversBPO agency
INSERT INTO ip_whitelist (ip_address, agency_name, is_active) VALUES
('192.168.1.0/24', 'AchieversBPO', 1),
('10.0.0.0/16', 'AchieversBPO', 1),
('203.0.113.0/24', 'AchieversBPO', 1);