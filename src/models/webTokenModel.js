// src/models/webTokenModel.js
const { query } = require('../database/db');
const crypto = require('crypto');

class WebTokenModel {
  // Generate a secure random token
  static generateToken() {
    return crypto.randomBytes(32).toString('hex');
  }

  // Create a new web access token for a user
  // Default: 30 days of inactivity timeout
  static async createToken(userId, telegramId, expiresInDays = 30) {
    const token = this.generateToken();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + expiresInDays);

    const sql = `
      INSERT INTO web_tokens (token, user_id, telegram_id, expires_at, is_active, last_used_at)
      VALUES (?, ?, ?, ?, TRUE, NOW())
    `;
    
    await query(sql, [token, userId, telegramId, expiresAt]);
    return token;
  }

  // Validate a token and get the associated user info
  // Uses inactivity-based expiration: token is valid if used within last 30 days
  static async validateToken(token) {
    const sql = `
      SELECT wt.*, u.telegram_id, u.first_name, u.last_name, u.username, u.role
      FROM web_tokens wt
      JOIN users u ON wt.user_id = u.id
      WHERE wt.token = ? 
        AND wt.is_active = TRUE 
        AND (wt.last_used_at IS NULL OR wt.last_used_at > DATE_SUB(NOW(), INTERVAL 30 DAY))
    `;
    
    const results = await query(sql, [token]);
    
    if (results.length === 0) {
      // Log why token validation failed for debugging
      const debugSql = `
        SELECT 
          CASE 
            WHEN COUNT(*) = 0 THEN 'TOKEN_NOT_FOUND'
            WHEN SUM(is_active) = 0 THEN 'TOKEN_INACTIVE'
            WHEN SUM(CASE WHEN last_used_at IS NULL THEN 1 ELSE 0 END) > 0 THEN 'LAST_USED_NULL'
            WHEN SUM(CASE WHEN last_used_at <= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) > 0 THEN 'TOKEN_EXPIRED'
            ELSE 'UNKNOWN'
          END as reason
        FROM web_tokens 
        WHERE token = ?
      `;
      
      try {
        const debugResults = await query(debugSql, [token]);
        const reason = debugResults[0]?.reason || 'UNKNOWN';
        const logger = require('../utils/logger');
        logger.warn(`Token validation failed: ${reason} for token: ${token.substring(0, 10)}...`);
      } catch (err) {
        // Ignore debug logging errors
      }
      
      return null;
    }

    // Update last_used_at and extend expires_at by 30 days (sliding window)
    const newExpiresAt = new Date();
    newExpiresAt.setDate(newExpiresAt.getDate() + 30);
    
    await query(
      'UPDATE web_tokens SET last_used_at = NOW(), expires_at = ? WHERE token = ?', 
      [newExpiresAt, token]
    );
    
    return results[0];
  }

  // Revoke a token
  static async revokeToken(token) {
    const sql = 'UPDATE web_tokens SET is_active = FALSE WHERE token = ?';
    await query(sql, [token]);
  }

  // Revoke all tokens for a user
  static async revokeAllUserTokens(userId) {
    const sql = 'UPDATE web_tokens SET is_active = FALSE WHERE user_id = ?';
    await query(sql, [userId]);
  }

  // Clean up expired tokens (can be called periodically)
  // Remove tokens that haven't been used in 30+ days
  static async cleanupExpiredTokens() {
    const sql = 'DELETE FROM web_tokens WHERE last_used_at < DATE_SUB(NOW(), INTERVAL 30 DAY) OR expires_at < NOW()';
    const result = await query(sql);
    return result.affectedRows || 0;
  }

  // Get active token for a user (if exists and not expired due to inactivity)
  static async getActiveToken(telegramId) {
    const sql = `
      SELECT token, expires_at, last_used_at
      FROM web_tokens
      WHERE telegram_id = ? 
        AND is_active = TRUE 
        AND last_used_at > DATE_SUB(NOW(), INTERVAL 30 DAY)
      ORDER BY created_at DESC
      LIMIT 1
    `;
    
    const results = await query(sql, [telegramId]);
    return results.length > 0 ? results[0] : null;
  }
}

module.exports = WebTokenModel;

