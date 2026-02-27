#!/usr/bin/env node

const fs = require('fs').promises;
const path = require('path');
const Database = require('../src/utils/Database');
const Logger = require('../src/utils/Logger');

class SetupScript {
    constructor() {
        this.logger = new Logger();
        this.db = new Database();
    }

    async run() {
        console.log('🚀 Connect Pro Setup Script');
        console.log('Addressing GitHub Issue #2819: Connect Pro Connectivity Issues\n');

        try {
            await this.createDirectories();
            await this.initializeDatabase();
            await this.setupSampleData();
            await this.verifySetup();
            
            console.log('\n✅ Setup completed successfully!');
            console.log('\nNext steps:');
            console.log('1. Copy .env.example to .env and configure your settings');
            console.log('2. Run: npm start');
            console.log('3. Open: http://localhost:3000');
            console.log('4. Login with any of the affected agent emails from GitHub issue #2819');
            
        } catch (error) {
            console.error('\n❌ Setup failed:', error.message);
            process.exit(1);
        } finally {
            await this.db.closePool();
        }
    }

    async createDirectories() {
        console.log('📁 Creating directories...');
        
        const dirs = ['logs', 'database/backups', 'public/assets'];
        
        for (const dir of dirs) {
            try {
                await fs.mkdir(path.join(process.cwd(), dir), { recursive: true });
                console.log(`   ✓ Created: ${dir}`);
            } catch (error) {
                if (error.code !== 'EEXIST') {
                    throw error;
                }
            }
        }
    }

    async initializeDatabase() {
        console.log('\n🗄️  Initializing database...');
        
        try {
            // Test connection
            const connected = await this.db.testConnection();
            if (!connected) {
                throw new Error('Cannot connect to database. Please check your configuration.');
            }
            console.log('   ✓ Database connection established');

            // Initialize database
            await this.db.initializeDatabase();
            console.log('   ✓ Database initialized');

            // Load and execute schema
            const schemaPath = path.join(process.cwd(), 'database', 'schema.sql');
            const schema = await fs.readFile(schemaPath, 'utf8');
            await this.db.executeSchema(schema);
            console.log('   ✓ Schema executed');

        } catch (error) {
            console.error('   ❌ Database initialization failed:', error.message);
            throw error;
        }
    }

    async setupSampleData() {
        console.log('\n📊 Setting up sample data...');
        
        const connection = await this.db.getConnection();
        
        try {
            // Verify sample data exists
            const [agents] = await connection.execute('SELECT COUNT(*) as count FROM agents');
            const [campaigns] = await connection.execute('SELECT COUNT(*) as count FROM campaigns');
            const [ips] = await connection.execute('SELECT COUNT(*) as count FROM ip_whitelist');
            
            console.log(`   ✓ Agents: ${agents[0].count}`);
            console.log(`   ✓ Campaigns: ${campaigns[0].count}`);
            console.log(`   ✓ Whitelisted IPs: ${ips[0].count}`);

            // Create campaign assignments for the agents mentioned in the issue
            const agentCampaignMappings = [
                { agents: ['vaniroy8207', 'mosesdraj'], campaign: 17399935 },
                { agents: ['rangriznargis7', 'kajaljaiswal08092005'], campaign: 17399893 },
                { agents: ['hemlata4353', 'dp3253243'], campaign: 17399885 },
                { agents: ['sonikumari16804', 'neha11ali00'], campaign: 17399897 }
            ];

            for (const mapping of agentCampaignMappings) {
                for (const agentCmId of mapping.agents) {
                    // Get agent ID
                    const [agentRows] = await connection.execute(
                        'SELECT agent_id FROM agents WHERE cm_agent_id = ?',
                        [agentCmId]
                    );
                    
                    if (agentRows.length > 0) {
                        // Check if assignment exists
                        const [existing] = await connection.execute(
                            'SELECT id FROM campaign_agents WHERE campaign_id = ? AND agent_id = ?',
                            [mapping.campaign, agentRows[0].agent_id]
                        );
                        
                        if (existing.length === 0) {
                            await connection.execute(
                                'INSERT INTO campaign_agents (campaign_id, agent_id, assigned_at, is_active) VALUES (?, ?, NOW(), 1)',
                                [mapping.campaign, agentRows[0].agent_id]
                            );
                        }
                    }
                }
            }
            
            console.log('   ✓ Campaign assignments created');

        } catch (error) {
            console.error('   ❌ Sample data setup failed:', error.message);
            throw error;
        } finally {
            connection.release();
        }
    }

    async verifySetup() {
        console.log('\n🔍 Verifying setup...');
        
        const connection = await this.db.getConnection();
        
        try {
            // Test RCA query that was mentioned in the GitHub issue
            const [rcaResult] = await connection.execute(`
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
                    a.vendor_comments
                FROM agents a 
                WHERE a.cm_agent_id = 'vaniroy8207'
            `);
            
            if (rcaResult.length > 0) {
                console.log('   ✓ RCA query working');
            } else {
                console.log('   ⚠️ RCA query returned no results');
            }

            // Verify campaign assignments
            const [assignments] = await connection.execute(`
                SELECT COUNT(*) as count 
                FROM campaign_agents ca 
                JOIN campaigns c ON ca.campaign_id = c.campaign_id 
                WHERE c.connect_pro_enabled = 1 AND ca.is_active = 1
            `);
            
            console.log(`   ✓ Active Connect Pro assignments: ${assignments[0].count}`);

            // Verify IP whitelist
            const [ipCount] = await connection.execute(
                'SELECT COUNT(*) as count FROM ip_whitelist WHERE is_active = 1'
            );
            
            console.log(`   ✓ Active IP whitelist entries: ${ipCount[0].count}`);

        } catch (error) {
            console.error('   ❌ Verification failed:', error.message);
            throw error;
        } finally {
            connection.release();
        }
    }
}

// Run setup if called directly
if (require.main === module) {
    const setup = new SetupScript();
    setup.run();
}

module.exports = SetupScript;