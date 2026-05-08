const { query } = require("../database/db");
const logger = require("../utils/logger");

class DayUpdateModel {
  static async create(userId, managerId, { taskSummary, reason, window }) {
    try {
      // Ensure manager exists or set to NULL to satisfy FK
      let managerIdToUse = managerId || null;
      if (managerIdToUse) {
        const existing = await query(`SELECT id FROM users WHERE id = ? LIMIT 1`, [managerIdToUse]);
        if (!existing || existing.length === 0) {
          managerIdToUse = null;
        }
      }
      const result = await query(
        `INSERT INTO day_updates (user_id, manager_id, task_summary, reason, \`window\`)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, managerIdToUse, taskSummary, reason, window]
      );
      return { id: result.insertId };
    } catch (error) {
      logger.error("Error creating day update:", error);
      throw error;
    }
  }

  static async getById(id) {
    const rows = await query(
      `SELECT du.id, du.user_id, du.manager_id, du.task_summary, du.reason, du.submitted_at, du.\`window\`,
              u.first_name AS employee_first_name, u.last_name AS employee_last_name,
              m.first_name AS manager_first_name, m.last_name AS manager_last_name
       FROM day_updates du
       LEFT JOIN users u ON u.id = du.user_id
       LEFT JOIN users m ON m.id = du.manager_id
       WHERE du.id = ?`,
      [id]
    );
    return rows[0] || null;
  }

  static async listForManager(managerId, limit = 100) {
    return await query(
      `SELECT du.id, du.user_id, du.manager_id, du.task_summary, du.reason, du.submitted_at, du.\`window\`,
              u.first_name AS employee_first_name, u.last_name AS employee_last_name
       FROM day_updates du
       JOIN users u ON u.id = du.user_id
       WHERE du.manager_id = ?
       ORDER BY du.submitted_at DESC
       LIMIT ?`,
      [managerId, Number(limit) || 100]
    );
  }
}

module.exports = DayUpdateModel;


