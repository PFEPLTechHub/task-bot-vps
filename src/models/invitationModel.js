// src/models/invitationModel.js
const { query } = require('../database/db');
const crypto = require('crypto');

async function ensureTable() {
  await query(`
    CREATE TABLE IF NOT EXISTS invitations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      invite_code VARCHAR(64) NOT NULL UNIQUE,
      inviter_id INT NULL,
      role INT NOT NULL,
      expires_at DATETIME NULL,
      is_used TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_invite_code (invite_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
}

class InvitationModel {
  static generateUniqueCode() {
    return crypto.randomBytes(8).toString('hex');
  }

  static async createInvitation(inviterId, role, expiresAt = null) {
    await ensureTable();
    const code = this.generateUniqueCode();
    await query(
      `INSERT INTO invitations (invite_code, inviter_id, role, expires_at, is_used, created_at)
       VALUES (?, ?, ?, ?, 0, NOW())`,
      [code, inviterId, role, expiresAt]
    );
    return code;
  }
}

module.exports = InvitationModel;

