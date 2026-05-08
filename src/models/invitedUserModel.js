// src/models/invitedUserModel.js
const { query } = require("../database/db");
const logger = require("../utils/logger");

async function ensureTable() {
  await query(`
    CREATE TABLE IF NOT EXISTS invited_users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      first_name VARCHAR(100) NOT NULL,
      last_name VARCHAR(100) NULL,
      email VARCHAR(255) NOT NULL,
      phone VARCHAR(50) NULL,
      invite_code VARCHAR(64) NULL,
      manager_id INT NULL,
      status ENUM('invited','joined','cancelled') NOT NULL DEFAULT 'invited',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_invited_users_invite_code (invite_code),
      INDEX idx_invited_users_manager (manager_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
  // Ensure invite_code can be NULL for save-without-invite flow
  try {
    await query(`ALTER TABLE invited_users MODIFY COLUMN invite_code VARCHAR(64) NULL`);
  } catch (e) {
    // ignore if already nullable or lacks permission
  }
}

class InvitedUserModel {
  static async createInvite({ first_name, last_name, email, phone, invite_code, manager_id = null }) {
    try {
      await ensureTable();
      const sql = `
        INSERT INTO invited_users (first_name, last_name, email, phone, invite_code, manager_id, status)
        VALUES (?, ?, ?, ?, ?, ?, 'invited')
      `;
      const res = await query(sql, [first_name, last_name, email, phone, invite_code, manager_id]);
      return { id: res.insertId, first_name, last_name, email, phone, invite_code, manager_id, status: 'invited' };
    } catch (error) {
      logger.error('Error creating invited user:', error);
      throw error;
    }
  }

  static async createBare({ first_name = '', last_name = null, email, phone = null }) {
    try {
      await ensureTable();
      const sql = `
        INSERT INTO invited_users (first_name, last_name, email, phone, invite_code, manager_id, status)
        VALUES (?, ?, ?, ?, NULL, NULL, 'invited')
      `;
      const res = await query(sql, [first_name, last_name, email, phone]);
      return { id: res.insertId, first_name, last_name, email, phone, invite_code: null, manager_id: null, status: 'invited' };
    } catch (error) {
      logger.error('Error creating bare invited user:', error);
      throw error;
    }
  }

  static async updateInviteAndManager(invitedId, managerId, inviteCode) {
    await ensureTable();
    await query(`UPDATE invited_users SET manager_id = ?, invite_code = ? WHERE id = ?`, [managerId, inviteCode, invitedId]);
    return true;
  }

  static async listInvited() {
    await ensureTable();
    const rows = await query(
      `SELECT * FROM invited_users 
       WHERE status = 'invited' 
       AND first_name IS NOT NULL 
       AND first_name != '' 
       AND LOWER(first_name) != 'no person' 
       AND LOWER(first_name) != 'no_person'
       AND LOWER(email) NOT LIKE '%no%person%'
       ORDER BY created_at DESC`
    );
    return rows;
  }

  static async getByCode(invite_code) {
    await ensureTable();
    const rows = await query(`SELECT * FROM invited_users WHERE invite_code = ? LIMIT 1`, [invite_code]);
    return rows && rows[0] ? rows[0] : null;
  }

  static async assignToManager(invitedId, managerId) {
    await ensureTable();
    await query(`UPDATE invited_users SET manager_id = ? WHERE id = ?`, [managerId, invitedId]);
    return true;
  }

  static async markJoinedByCode(invite_code) {
    await ensureTable();
    await query(`UPDATE invited_users SET status = 'joined' WHERE invite_code = ?`, [invite_code]);
    return true;
  }
}

module.exports = InvitedUserModel;

