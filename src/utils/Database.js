const mysql = require('mysql2/promise');
require('dotenv').config();

class Database {
    constructor() {
        this.pool = mysql.createPool({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'connect_pro',
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0,
            acquireTimeout: 60000,
            timeout: 60000,
            enableKeepAlive: true,
            keepAliveInitialDelay: 0,
            reconnect: true
        });
        
        this.pool.on('connection', function (connection) {
            console.log('Database connected as id ' + connection.threadId);
        });
        
        this.pool.on('error', function(err) {
            console.error('Database pool error:', err);
            if (err.code === 'PROTOCOL_CONNECTION_LOST') {
                console.log('Database connection lost, will reconnect');
            } else {
                throw err;
            }
        });
    }

    async getConnection() {
        try {
            return await this.pool.getConnection();
        } catch (error) {
            console.error('Failed to get database connection:', error);
            throw error;
        }
    }

    async testConnection() {
        const connection = await this.getConnection();
        try {
            const [rows] = await connection.execute('SELECT 1 as test');
            console.log('Database connection test successful');
            return true;
        } catch (error) {
            console.error('Database connection test failed:', error);
            return false;
        } finally {
            connection.release();
        }
    }

    async initializeDatabase() {
        const connection = await this.getConnection();
        
        try {
            // Create database if it doesn't exist
            await connection.execute(`CREATE DATABASE IF NOT EXISTS \`${process.env.DB_NAME || 'connect_pro'}\``);
            await connection.execute(`USE \`${process.env.DB_NAME || 'connect_pro'}\``);
            
            console.log('Database initialized successfully');
            return true;
        } catch (error) {
            console.error('Database initialization failed:', error);
            return false;
        } finally {
            connection.release();
        }
    }

    async executeSchema(schemaSQL) {
        const connection = await this.getConnection();
        
        try {
            // Split schema into individual statements
            const statements = schemaSQL
                .split(';')
                .map(stmt => stmt.trim())
                .filter(stmt => stmt.length > 0);

            for (const statement of statements) {
                try {
                    await connection.execute(statement);
                } catch (error) {
                    // Log error but continue with other statements
                    console.error('Schema execution error for statement:', statement.substring(0, 100) + '...');
                    console.error('Error:', error.message);
                }
            }
            
            console.log('Schema executed successfully');
            return true;
        } catch (error) {
            console.error('Schema execution failed:', error);
            return false;
        } finally {
            connection.release();
        }
    }

    async closePool() {
        try {
            await this.pool.end();
            console.log('Database pool closed');
        } catch (error) {
            console.error('Error closing database pool:', error);
        }
    }
}

module.exports = Database;