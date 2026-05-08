// src/database/db.js
const mysql = require('mysql2/promise');
const mysqlFormat = require('mysql2'); // For format() function
const config = require('../../config');
const logger = require('../utils/logger');

let pool;

// Initialize database connection pool
async function initializeDatabase() {
  try {
    pool = mysql.createPool({
      ...config.databaseConfig,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    });
    
    // Test the connection
    const connection = await pool.getConnection();
    connection.release();
    logger.info('Database connection pool initialized successfully');
    return true;
  } catch (error) {
    logger.error('Failed to initialize database connection:', error);
    throw error;
  }
}

// Get database connection from pool
async function getConnection() {
  if (!pool) {
    await initializeDatabase();
  }
  return pool.getConnection();
}

// Execute SQL query with params
async function query(sql, params = []) {
  try {
    if (!pool) {
      await initializeDatabase();
    }
    // For complex queries with many parameters, use format() to avoid prepared statement issues
    // This helps with "Incorrect arguments" errors that can occur with complex queries
    if (params.length > 10) {
      // Use mysql.format() to properly escape and format the query
      // This avoids prepared statement parsing issues with complex queries
      const formattedSql = mysqlFormat.format(sql, params);
      const [results] = await pool.query(formattedSql);
      return results;
    } else {
      // Use execute() for simpler queries (prepared statements - more secure)
      const [results] = await pool.execute(sql, params);
      return results;
    }
  } catch (error) {
    logger.error(`Query error: ${sql.substring(0, 200)}...`, error);
    logger.error(`Params count: ${params.length}, Placeholders in SQL: ${(sql.match(/\?/g) || []).length}`);
    throw error;
  }
}

// Transaction helper
async function transaction(callback) {
  const connection = await getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  initializeDatabase,
  getConnection,
  query,
  transaction
};