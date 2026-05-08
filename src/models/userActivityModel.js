// src/models/userActivityModel.js
const { query } = require("../database/db");
const logger = require("../utils/logger");

class UserActivityModel {
  /**
   * Track user activity - inserts or updates activity for today
   * @param {number} userId - Internal user ID
   * @param {number} telegramId - Telegram user ID
   * @param {string} actionType - Type of action (e.g., 'interaction', 'command', 'message')
   */
  static async trackActivity(userId, telegramId, actionType = 'interaction') {
    try {
      const today = new Date().toISOString().split('T')[0]; // Get YYYY-MM-DD format
      
      const sql = `
        INSERT INTO user_activity (user_id, telegram_id, action_type, activity_date)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE 
          action_type = VALUES(action_type),
          created_at = CURRENT_TIMESTAMP
      `;
      
      await query(sql, [userId, telegramId, actionType, today]);
    } catch (error) {
      logger.error("Error tracking user activity:", error);
      // Don't throw - activity tracking shouldn't break the app
    }
  }

  /**
   * Get unique users count for today
   */
  static async getTodayUniqueUsers() {
    try {
      const today = new Date().toISOString().split('T')[0];
      
      const sql = `
        SELECT COUNT(DISTINCT telegram_id) as count
        FROM user_activity
        WHERE activity_date = ?
      `;
      
      const result = await query(sql, [today]);
      return result[0]?.count || 0;
    } catch (error) {
      logger.error("Error getting today's unique users:", error);
      return 0;
    }
  }

  /**
   * Get unique users count for this week
   */
  static async getWeekUniqueUsers() {
    try {
      const sql = `
        SELECT COUNT(DISTINCT telegram_id) as count
        FROM user_activity
        WHERE activity_date >= DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)
          AND activity_date <= CURDATE()
      `;
      
      const result = await query(sql);
      return result[0]?.count || 0;
    } catch (error) {
      logger.error("Error getting this week's unique users:", error);
      return 0;
    }
  }

  /**
   * Get unique users count for this month
   */
  static async getMonthUniqueUsers() {
    try {
      const sql = `
        SELECT COUNT(DISTINCT telegram_id) as count
        FROM user_activity
        WHERE YEAR(activity_date) = YEAR(CURDATE())
          AND MONTH(activity_date) = MONTH(CURDATE())
      `;
      
      const result = await query(sql);
      return result[0]?.count || 0;
    } catch (error) {
      logger.error("Error getting this month's unique users:", error);
      return 0;
    }
  }

  /**
   * Get daily user counts for the last N days (for graph)
   * @param {number} days - Number of days to look back
   */
  static async getDailyUserCounts(days = 30) {
    try {
      const sql = `
        SELECT 
          activity_date,
          COUNT(DISTINCT telegram_id) as unique_users
        FROM user_activity
        WHERE activity_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
        GROUP BY activity_date
        ORDER BY activity_date ASC
      `;
      
      const result = await query(sql, [days]);
      return result;
    } catch (error) {
      logger.error("Error getting daily user counts:", error);
      return [];
    }
  }

  /**
   * Get weekly user counts for the last N weeks (for graph)
   * @param {number} weeks - Number of weeks to look back
   */
  static async getWeeklyUserCounts(weeks = 12) {
    try {
      const sql = `
        SELECT 
          YEARWEEK(activity_date, 1) as year_week,
          MIN(activity_date) as week_start,
          COUNT(DISTINCT telegram_id) as unique_users
        FROM user_activity
        WHERE activity_date >= DATE_SUB(CURDATE(), INTERVAL ? WEEK)
        GROUP BY year_week
        ORDER BY year_week ASC
      `;
      
      const result = await query(sql, [weeks]);
      return result;
    } catch (error) {
      logger.error("Error getting weekly user counts:", error);
      return [];
    }
  }

  /**
   * Get total unique users ever
   */
  static async getTotalUniqueUsers() {
    try {
      const sql = `
        SELECT COUNT(DISTINCT telegram_id) as count
        FROM user_activity
      `;
      
      const result = await query(sql);
      return result[0]?.count || 0;
    } catch (error) {
      logger.error("Error getting total unique users:", error);
      return 0;
    }
  }
}

module.exports = UserActivityModel;

