-- Sample data based on the AchieversBpo Connect Pro issue
-- GitHub issue: agents assigned to campaigns but not showing Connect Pro option

-- Insert sample campaigns from the GitHub issue
INSERT INTO campaigns (campaign_id, campaign_name, campaign_type, lot_name, schedule_time, connect_pro_enabled, connect_pro_required, assigned_agents) VALUES
('17399935', 'Tamil Norm Lot8 (1:15pm)', 'Tamil', 'Tamil Norm Lot8', '1:15pm', TRUE, TRUE, '["vaniroy8207@gmail.com", "mosesdraj@gmail.com"]'),
('17399893', 'Hindi Retain & Flow Lot6 (1:15pm)', 'Hindi', 'Hindi Retain & Flow Lot6', '1:15pm', TRUE, TRUE, '["rangriznargis7@gmail.com", "kajaljaiswal08092005@gmail.com"]'),
('17399885', 'Hindi DPD 4 On Lot1 (1:15pm)', 'Hindi', 'Hindi DPD 4 On Lot1', '1:15pm', TRUE, TRUE, '["hemlata4353@gmail.com", "dp3253243@gmail.com"]'),
('17399897', 'Hindi Non Delinquent Lot1 (1:15pm)', 'Hindi', 'Hindi Non Delinquent Lot1', '1:15pm', TRUE, TRUE, '["sonikumari16804@gmail.com", "neha11ali00@gmail.com"]');

-- Insert sample agents from the GitHub issue (AchieversBpo agents)
INSERT INTO agents (cm_agent_id, email, username, phone, supervisor, login_status, agent_status, is_active, dial_mode) VALUES
-- Tamil Norm Lot8 agents
('vaniroy8207@gmail.com', 'vaniroy8207@gmail.com', 'vani_roy', '+919876543210', FALSE, 'offline', 'active', TRUE, 'manual'),
('mosesdraj@gmail.com', 'mosesdraj@gmail.com', 'moses_raj', '+919876543211', FALSE, 'offline', 'active', TRUE, 'manual'),

-- Hindi Retain & Flow Lot6 agents  
('rangriznargis7@gmail.com', 'rangriznargis7@gmail.com', 'nargis_rangriz', '+919876543212', FALSE, 'offline', 'active', TRUE, 'manual'),
('kajaljaiswal08092005@gmail.com', 'kajaljaiswal08092005@gmail.com', 'kajal_jaiswal', '+919876543213', FALSE, 'offline', 'active', TRUE, 'manual'),

-- Hindi DPD 4 On Lot1 agents
('hemlata4353@gmail.com', 'hemlata4353@gmail.com', 'hemlata_agent', '+919876543214', FALSE, 'offline', 'active', TRUE, 'manual'),
('dp3253243@gmail.com', 'dp3253243@gmail.com', 'dp_agent', '+919876543215', FALSE, 'offline', 'active', TRUE, 'manual'),

-- Hindi Non Delinquent Lot1 agents
('sonikumari16804@gmail.com', 'sonikumari16804@gmail.com', 'soni_kumar', '+919876543216', FALSE, 'offline', 'active', TRUE, 'manual'),
('neha11ali00@gmail.com', 'neha11ali00@gmail.com', 'neha_ali', '+919876543217', FALSE, 'offline', 'active', TRUE, 'manual'),

-- Additional test agents
('test_supervisor@achieversbpo.com', 'test_supervisor@achieversbpo.com', 'test_supervisor', '+919876543218', TRUE, 'offline', 'active', TRUE, 'auto');

-- Insert WebRTC details for agents
INSERT INTO agent_webrtc_details (agent_id, agent_webrtc_id, agent_webrtc_server) 
SELECT 
    agent_id,
    'webrtc_' || agent_id,
    'webrtc.paytm.com'
FROM agents;

-- Insert some CTI login logs to simulate activity
INSERT INTO cti_login_logs (agent_id, event_type, status_from, status_to, ip_address, session_id, response_code, response_message, created_at) 
SELECT 
    agent_id,
    'login_attempt',
    'offline',
    'online',
    '203.192.XXX.XXX'::inet,  -- Placeholder AchieversBpo IP
    'session_' || agent_id,
    403,  -- Forbidden - indicating IP whitelist issue
    'Access denied - IP not whitelisted',
    CURRENT_TIMESTAMP - INTERVAL '2 hours'
FROM agents 
WHERE email LIKE '%@gmail.com'
LIMIT 4;

-- Insert successful login for supervisor (to show contrast)
INSERT INTO cti_login_logs (agent_id, event_type, status_from, status_to, ip_address, session_id, response_code, response_message, created_at)
SELECT 
    agent_id,
    'login',
    'offline', 
    'online',
    '10.0.0.100'::inet,  -- Internal IP that's whitelisted
    'session_supervisor',
    200,
    'Login successful',
    CURRENT_TIMESTAMP - INTERVAL '1 hour'
FROM agents 
WHERE supervisor = TRUE
LIMIT 1;

-- Insert CTI save agent errors (simulating registration issues)
INSERT INTO cti_save_agent_errs (agent_id, operation_type, error_code, error_message, error_details, request_data, resolved, ip_address, created_at)
SELECT 
    agent_id,
    'create',
    'IP_NOT_WHITELISTED',
    'Agent registration failed - IP address not in whitelist',
    '{"error_type": "network", "details": "Source IP not allowed"}'::jsonb,
    '{"agent_email": "' || email || '", "campaign_id": "17399935"}'::jsonb,
    'false',
    '203.192.XXX.XXX'::inet,
    CURRENT_TIMESTAMP - INTERVAL '3 hours'
FROM agents 
WHERE email IN ('vaniroy8207@gmail.com', 'mosesdraj@gmail.com');

-- Insert sample IP whitelist entries (but not for AchieversBpo, showing the issue)
INSERT INTO ip_whitelist (ip_address, agency_name, contact_email, description, is_active, approved_by, approval_status, approved_at, access_count) VALUES
-- Example whitelisted IPs for other agencies (working ones)
('10.0.0.0/24', 'Paytm Internal', 'admin@paytm.com', 'Internal Paytm network', TRUE, 'system', 'approved', CURRENT_TIMESTAMP - INTERVAL '1 month', 1000),
('115.118.100.0/24', 'Other Agency', 'contact@otheragency.com', 'Other working agency', TRUE, 'admin', 'approved', CURRENT_TIMESTAMP - INTERVAL '2 weeks', 150),

-- AchieversBpo IPs - but in pending status (showing the issue)
('203.192.0.0/24', 'AchieversBpo', 'sangeeta.shokeen@achieversbpo.com', 'AchieversBpo office network - URGENT: needed for Connect Pro', TRUE, NULL, 'pending', NULL, 0);

-- Insert some non-login logs showing failed Connect Pro connection attempts
INSERT INTO cti_non_login_logs (agent_id, event_type, campaign_id, event_data, ip_address, response_code, response_message, error_details, created_at)
SELECT 
    agent_id,
    'connect_pro_attempt',
    '17399935',
    '{"action": "connect_pro_init", "user_agent": "Mozilla/5.0"}'::jsonb,
    '203.192.XXX.XXX'::inet,
    403,
    'Connect Pro connection denied',
    '{"reason": "IP_NOT_WHITELISTED", "suggested_action": "Add IP to whitelist"}'::jsonb,
    CURRENT_TIMESTAMP - INTERVAL '1 hour'
FROM agents 
WHERE email IN ('vaniroy8207@gmail.com', 'mosesdraj@gmail.com');

-- Update campaign connectivity status to reflect the issues
UPDATE campaigns 
SET 
    connectivity_status = 'failed',
    last_connectivity_check = CURRENT_TIMESTAMP - INTERVAL '30 minutes',
    known_issues = 'Agents assigned but Connect Pro option not visible. IP whitelisting issue suspected.'
WHERE campaign_id IN ('17399935', '17399893', '17399885', '17399897');

-- Add some access token issues (another potential cause)
UPDATE agents 
SET access_token = NULL 
WHERE email IN ('hemlata4353@gmail.com', 'dp3253243@gmail.com');

-- Comments for clarity
-- This sample data represents the exact scenario from the GitHub issue:
-- 1. Campaigns are configured with Connect Pro enabled
-- 2. Agents are assigned to campaigns 
-- 3. Agents are active in the system
-- 4. But Connect Pro connections fail due to IP not being whitelisted
-- 5. AchieversBpo IP is in pending approval status
-- 6. Login attempts return 403 (forbidden) for agents from AchieversBpo IP
-- 7. CTI save agent errors show IP whitelist issues
-- 8. Some agents also have missing access tokens (another potential issue)