const { query: dbQuery } = require('../database/db');
const crypto = require('crypto');
const logger = require('../utils/logger');

class SharePermissionsModel {
  /**
   * Generate a secure share token
   */
  static generateShareToken() {
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Create a new share permission
   */
  static async createSharePermission(ownerId, permissionType = 'view', shareType = 'public', projectId = null, expiresAt = null) {
    try {
      const shareToken = this.generateShareToken();
      
      // Try with project_id first, fallback to without if column doesn't exist
      try {
        logger.info(`Creating share permission with project_id: ${projectId}`);
        
        // Force the migration by trying to insert with project_id
        logger.info(`Inserting with values: shareToken=${shareToken}, ownerId=${ownerId}, permissionType=${permissionType}, shareType=${shareType}, projectId=${projectId}, expiresAt=${expiresAt}`);
        const result = await dbQuery(
          `INSERT INTO share_permissions (share_token, owner_id, permission_type, share_type, project_id, expires_at) 
           VALUES (?, ?, ?, ?, ?, ?)`,
          [shareToken, ownerId, permissionType, shareType, projectId, expiresAt]
        );
        logger.info(`Insert result: ${JSON.stringify(result)}`);
        logger.info(`Share permission created successfully with project_id: ${projectId}`);

        return {
          id: result.insertId,
          share_token: shareToken,
          owner_id: ownerId,
          permission_type: permissionType,
          share_type: shareType,
          project_id: projectId,
          expires_at: expiresAt,
          created_at: new Date().toISOString()
        };
      } catch (error) {
        if (error.message.includes('Unknown column \'project_id\'')) {
          // Column doesn't exist yet, create it
          logger.info('Adding project_id column to share_permissions table...');
          await dbQuery('ALTER TABLE share_permissions ADD COLUMN project_id INT NULL');
          
          // Create index (MySQL doesn't support IF NOT EXISTS for CREATE INDEX)
          try {
            await dbQuery('CREATE INDEX idx_share_permissions_project ON share_permissions(project_id)');
          } catch (indexError) {
            if (!indexError.message.includes('Duplicate key name')) {
              throw indexError;
            }
            // Index already exists, that's fine
          }
          
          logger.info('Column project_id added successfully');
          
          // Retry the insert
          const result = await dbQuery(
            `INSERT INTO share_permissions (share_token, owner_id, permission_type, share_type, project_id, expires_at) 
             VALUES (?, ?, ?, ?, ?, ?)`,
            [shareToken, ownerId, permissionType, shareType, projectId, expiresAt]
          );

          return {
            id: result.insertId,
            share_token: shareToken,
            owner_id: ownerId,
            permission_type: permissionType,
            share_type: shareType,
            project_id: projectId,
            expires_at: expiresAt,
            created_at: new Date().toISOString()
          };
        } else {
          throw error;
        }
      }
    } catch (error) {
      logger.error('Error creating share permission:', error);
      throw error;
    }
  }

  /**
   * Get share permission by token
   */
  static async getSharePermissionByToken(shareToken) {
    try {
      const rows = await dbQuery(
        `SELECT sp.*, u.first_name, u.last_name, u.username 
         FROM share_permissions sp
         JOIN users u ON sp.owner_id = u.id
         WHERE sp.share_token = ? AND sp.is_active = 1`,
        [shareToken]
      );

      if (rows.length === 0) {
        return null;
      }

      const permission = rows[0];
      logger.info(`Retrieved permission from DB: project_id = ${permission.project_id}, owner_id = ${permission.owner_id}`);
      
      // Check if permission has expired
      if (permission.expires_at) {
        const now = new Date();
        const expiresAt = new Date(permission.expires_at);
        if (now > expiresAt) {
          // Mark as inactive
          await this.deactivateSharePermission(shareToken);
          return null;
        }
      }

      const ownerName = `${permission.first_name || ''} ${permission.last_name || ''}`.trim() || permission.username || `User ${permission.owner_id}`;
      logger.info(`Owner name constructed: first_name=${permission.first_name}, last_name=${permission.last_name}, username=${permission.username}, owner_name=${ownerName}`);
      
      return {
        id: permission.id,
        share_token: permission.share_token,
        owner_id: permission.owner_id,
        permission_type: permission.permission_type,
        share_type: permission.share_type,
        project_id: permission.project_id,
        expires_at: permission.expires_at,
        created_at: permission.created_at,
        is_active: permission.is_active,
        owner_name: ownerName
      };
    } catch (error) {
      logger.error('Error getting share permission:', error);
      throw error;
    }
  }

  /**
   * Get all share permissions for an owner
   */
  static async getSharePermissionsByOwner(ownerId) {
    try {
      const rows = await dbQuery(
        `SELECT * FROM share_permissions 
         WHERE owner_id = ? AND is_active = 1
         ORDER BY created_at DESC`,
        [ownerId]
      );

      return rows;
    } catch (error) {
      logger.error('Error getting share permissions by owner:', error);
      throw error;
    }
  }

  /**
   * Update share permission
   */
  static async updateSharePermission(shareToken, updates) {
    try {
      const allowedFields = ['permission_type', 'share_type', 'expires_at', 'is_active'];
      const updateFields = [];
      const values = [];

      logger.info(`Updating share permission: ${shareToken}, updates:`, updates);

      for (const [key, value] of Object.entries(updates)) {
        if (allowedFields.includes(key)) {
          updateFields.push(`${key} = ?`);
          values.push(value);
        }
      }

      if (updateFields.length === 0) {
        throw new Error('No valid fields to update');
      }

      updateFields.push('updated_at = CURRENT_TIMESTAMP');
      values.push(shareToken);

      logger.info(`SQL: UPDATE share_permissions SET ${updateFields.join(', ')} WHERE share_token = ?`);
      logger.info(`Values:`, values);

      await dbQuery(
        `UPDATE share_permissions 
         SET ${updateFields.join(', ')} 
         WHERE share_token = ?`,
        values
      );

      logger.info(`Share permission updated successfully: ${shareToken}`);
      return true;
    } catch (error) {
      logger.error('Error updating share permission:', error);
      throw error;
    }
  }

  /**
   * Deactivate a share permission
   */
  static async deactivateSharePermission(shareToken) {
    try {
      await dbQuery(
        `UPDATE share_permissions 
         SET is_active = 0, updated_at = CURRENT_TIMESTAMP 
         WHERE share_token = ?`,
        [shareToken]
      );

      return true;
    } catch (error) {
      logger.error('Error deactivating share permission:', error);
      throw error;
    }
  }

  /**
   * Log access to a shared resource
   */
  static async logAccess(shareToken, ipAddress = null, userAgent = null) {
    try {
      await dbQuery(
        `INSERT INTO share_access_logs (share_token, ip_address, user_agent) 
         VALUES (?, ?, ?)`,
        [shareToken, ipAddress, userAgent]
      );

      return true;
    } catch (error) {
      logger.error('Error logging share access:', error);
      // Don't throw error for logging failures
    }
  }

  /**
   * Get access logs for a share permission
   */
  static async getAccessLogs(shareToken, limit = 50) {
    try {
      const rows = await dbQuery(
        `SELECT * FROM share_access_logs 
         WHERE share_token = ? 
         ORDER BY accessed_at DESC 
         LIMIT ?`,
        [shareToken, limit]
      );

      return rows;
    } catch (error) {
      logger.error('Error getting access logs:', error);
      throw error;
    }
  }

  /**
   * Validate share token and return permission info
   */
  static async validateShareToken(shareToken) {
    try {
      const permission = await this.getSharePermissionByToken(shareToken);
      
      if (!permission) {
        return { valid: false, error: 'Invalid or expired share token' };
      }

      logger.info(`Validating share token: owner_name=${permission.owner_name}, share_type=${permission.share_type}`);
      
      return {
        valid: true,
        permission: {
          id: permission.id,
          owner_id: permission.owner_id,
          permission_type: permission.permission_type,
          share_type: permission.share_type,
          project_id: permission.project_id,
          owner_name: permission.owner_name || 'Unknown',
          created_at: permission.created_at
        }
      };
    } catch (error) {
      logger.error('Error validating share token:', error);
      return { valid: false, error: 'Failed to validate share token' };
    }
  }

  /**
   * Get share statistics for an owner
   */
  static async getShareStats(ownerId) {
    try {
      const [permissions, totalAccess] = await Promise.all([
        dbQuery(
          `SELECT COUNT(*) as total_permissions FROM share_permissions 
           WHERE owner_id = ? AND is_active = 1`,
          [ownerId]
        ),
        dbQuery(
          `SELECT COUNT(*) as total_access FROM share_access_logs sal
           JOIN share_permissions sp ON sal.share_token = sp.share_token
           WHERE sp.owner_id = ? AND sp.is_active = 1`,
          [ownerId]
        )
      ]);

      return {
        total_permissions: permissions[0]?.total_permissions || 0,
        total_access: totalAccess[0]?.total_access || 0
      };
    } catch (error) {
      logger.error('Error getting share stats:', error);
      throw error;
    }
  }

  /**
   * Add user to share access
   */
  static async addUserToShare(shareToken, userId, permissionType, invitedBy) {
    try {
      const result = await dbQuery(
        `INSERT INTO share_user_access (share_token, user_id, permission_type, invited_by) 
         VALUES (?, ?, ?, ?)`,
        [shareToken, userId, permissionType, invitedBy]
      );

      return {
        id: result.insertId,
        share_token: shareToken,
        user_id: userId,
        permission_type: permissionType,
        invited_by: invitedBy,
        invited_at: new Date().toISOString()
      };
    } catch (error) {
      logger.error('Error adding user to share:', error);
      throw error;
    }
  }

  /**
   * Remove user from share access
   */
  static async removeUserFromShare(shareToken, userId) {
    try {
      await dbQuery(
        `UPDATE share_user_access 
         SET is_active = 0 
         WHERE share_token = ? AND user_id = ?`,
        [shareToken, userId]
      );

      return true;
    } catch (error) {
      logger.error('Error removing user from share:', error);
      throw error;
    }
  }

  /**
   * Get users with access to a share
   */
  static async getShareUsers(shareToken) {
    try {
      const rows = await dbQuery(
        `SELECT sua.*, u.first_name, u.last_name, u.username, u.telegram_id
         FROM share_user_access sua
         JOIN users u ON sua.user_id = u.id
         WHERE sua.share_token = ? AND sua.is_active = 1
         ORDER BY sua.invited_at DESC`,
        [shareToken]
      );

      return rows;
    } catch (error) {
      logger.error('Error getting share users:', error);
      throw error;
    }
  }

  /**
   * Search users for sharing
   */
  static async searchUsersForSharing(query, excludeUserId) {
    try {
      const searchTerm = `%${query}%`;
      const rows = await dbQuery(
        `SELECT id, first_name, last_name, username, telegram_id, role
         FROM users 
         WHERE (first_name LIKE ? OR last_name LIKE ? OR username LIKE ?)
         AND id != ? AND status = 'active'
         ORDER BY first_name, last_name
         LIMIT 10`,
        [searchTerm, searchTerm, searchTerm, excludeUserId]
      );

      return rows;
    } catch (error) {
      logger.error('Error searching users for sharing:', error);
      throw error;
    }
  }

  /**
   * Check if user has access to share
   */
  static async checkUserShareAccess(shareToken, userId) {
    try {
      const rows = await dbQuery(
        `SELECT sua.*, sp.share_type, sp.permission_type as default_permission
         FROM share_user_access sua
         JOIN share_permissions sp ON sua.share_token = sp.share_token
         WHERE sua.share_token = ? AND sua.user_id = ? AND sua.is_active = 1 AND sp.is_active = 1`,
        [shareToken, userId]
      );

      if (rows.length > 0) {
        return {
          hasAccess: true,
          permission: rows[0].permission_type,
          shareType: rows[0].share_type
        };
      }

      // Check if it's a public share
      const publicRows = await dbQuery(
        `SELECT share_type, permission_type 
         FROM share_permissions 
         WHERE share_token = ? AND share_type = 'public' AND is_active = 1`,
        [shareToken]
      );

      if (publicRows.length > 0) {
        return {
          hasAccess: true,
          permission: publicRows[0].permission_type,
          shareType: publicRows[0].share_type
        };
      }

      return { hasAccess: false };
    } catch (error) {
      logger.error('Error checking user share access:', error);
      throw error;
    }
  }
}

module.exports = SharePermissionsModel;
