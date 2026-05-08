// src/models/recentActivityModel.js
const { query } = require("../database/db");
const logger = require("../utils/logger");

class RecentActivityModel {
  /**
   * Log a recent activity
   * @param {number} userId - Internal user ID
   * @param {string} userName - User's name
   * @param {string} activityType - Type of activity (e.g., 'task_created', 'task_updated', 'priority_changed')
   * @param {string} activityDescription - Description of the activity
   */
  static async logActivity(userId, userName, activityType, activityDescription) {
    try {
      logger.info(`Logging activity: userId=${userId}, userName=${userName}, type=${activityType}, desc=${activityDescription}`);
      const sql = `
        INSERT INTO recent_activities (user_id, user_name, activity_type, activity_description)
        VALUES (?, ?, ?, ?)
      `;
      
      await query(sql, [userId, userName, activityType, activityDescription]);
      logger.info(`Successfully logged activity for user ${userName}`);
    } catch (error) {
      logger.error("Error logging recent activity:", error);
      // Don't throw - activity logging shouldn't break the app
    }
  }

  /**
   * Get recent activities
   * @param {number} limit - Number of activities to fetch (default: 50)
   * @param {string} startDate - Start date for filtering (optional, format: YYYY-MM-DD)
   * @param {string} endDate - End date for filtering (optional, format: YYYY-MM-DD)
   * @param {Array<number>} userIds - Array of user IDs to filter by (optional)
   */
  static async getRecentActivities(limit = 50, startDate = null, endDate = null, userIds = null) {
    try {
      // LIMIT cannot use prepared statement placeholders in MySQL,
      // so we need to validate and interpolate the limit value directly
      const safeLimit = parseInt(limit, 10);
      if (isNaN(safeLimit) || safeLimit < 1 || safeLimit > 1000) {
        limit = 50;
      } else {
        limit = safeLimit;
      }
      
      let sql = `
        SELECT 
          id,
          user_id,
          user_name,
          activity_type,
          activity_description,
          created_at
        FROM recent_activities
        WHERE 1=1
      `;
      
      const params = [];
      
      // Add user ID filtering for managers (show only their own and their employees' activities)
      if (userIds && Array.isArray(userIds) && userIds.length > 0) {
        const placeholders = userIds.map(() => '?').join(',');
        sql += ` AND user_id IN (${placeholders})`;
        params.push(...userIds);
      }
      
      // Add date range filtering
      if (startDate) {
        sql += ` AND DATE(created_at) >= DATE(?)`;
        params.push(startDate);
      }
      
      if (endDate) {
        sql += ` AND DATE(created_at) <= DATE(?)`;
        params.push(endDate);
      }
      
      sql += ` ORDER BY created_at DESC LIMIT ${limit}`;
      
      const result = await query(sql, params);
      return result;
    } catch (error) {
      logger.error("Error getting recent activities:", error);
      return [];
    }
  }
}

module.exports = RecentActivityModel;
