// maintenanceModeModel.js - Model for managing maintenance mode status
const { query } = require('../database/db');
const logger = require('../utils/logger');

class MaintenanceModeModel {
  /**
   * Initialize the maintenance_mode table
   */
  static async initialize() {
    try {
      await query(`
        CREATE TABLE IF NOT EXISTS maintenance_mode (
          id INTEGER PRIMARY KEY AUTO_INCREMENT,
          is_enabled TINYINT(1) DEFAULT 0,
          is_warning TINYINT(1) DEFAULT 0,
          is_emergency TINYINT(1) DEFAULT 0,
          scheduled_start DATETIME NULL,
          enabled_at DATETIME NULL,
          enabled_by INTEGER NULL,
          message TEXT,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY unique_id (id)
        )
      `);
      
      // Check if default row exists, if not insert it
      const existing = await query('SELECT * FROM maintenance_mode WHERE id = 1');
      if (existing.length === 0) {
        await query(`
          INSERT INTO maintenance_mode (id, is_enabled, is_warning, is_emergency, message)
          VALUES (1, 0, 0, 0, 'We are currently performing maintenance. Please check back soon.')
        `);
      } else {
        // Add new columns if they don't exist (for existing installations)
        // Check each column individually and add if missing
        try {
          // Check if is_warning column exists
          const columnsCheck = await query("SHOW COLUMNS FROM maintenance_mode LIKE 'is_warning'");
          if (columnsCheck.length === 0) {
            await query('ALTER TABLE maintenance_mode ADD COLUMN is_warning TINYINT(1) DEFAULT 0');
            logger.info('Added is_warning column');
          }
        } catch (e) {
          logger.warn('is_warning column might already exist');
        }
        
        try {
          const columnsCheck = await query("SHOW COLUMNS FROM maintenance_mode LIKE 'is_emergency'");
          if (columnsCheck.length === 0) {
            await query('ALTER TABLE maintenance_mode ADD COLUMN is_emergency TINYINT(1) DEFAULT 0');
            logger.info('Added is_emergency column');
          }
        } catch (e) {
          logger.warn('is_emergency column might already exist');
        }
        
        try {
          const columnsCheck = await query("SHOW COLUMNS FROM maintenance_mode LIKE 'scheduled_start'");
          if (columnsCheck.length === 0) {
            await query('ALTER TABLE maintenance_mode ADD COLUMN scheduled_start DATETIME NULL');
            logger.info('Added scheduled_start column');
          }
        } catch (e) {
          logger.warn('scheduled_start column might already exist');
        }
      }
      
      logger.info('✅ Maintenance mode table initialized');
    } catch (error) {
      logger.error('❌ Error initializing maintenance mode table:', error);
      throw error;
    }
  }

  /**
   * Get current maintenance mode status
   */
  static async getStatus() {
    try {
      const result = await query(
        'SELECT * FROM maintenance_mode WHERE id = 1'
      );
      
      if (result.length === 0) {
        return {
          is_enabled: false,
          is_warning: false,
          is_emergency: false,
          scheduled_start: null,
          message: 'We are currently performing maintenance. Please check back soon.',
          enabled_at: null,
          enabled_by: null
        };
      }
      
      return {
        is_enabled: result[0].is_enabled === 1,
        is_warning: result[0].is_warning === 1,
        is_emergency: result[0].is_emergency === 1,
        scheduled_start: result[0].scheduled_start,
        message: result[0].message,
        enabled_at: result[0].enabled_at,
        enabled_by: result[0].enabled_by
      };
    } catch (error) {
      logger.error('Error getting maintenance mode status:', error);
      throw error;
    }
  }

  /**
   * Enable maintenance mode
   */
  static async enable(telegram_id, message = null) {
    try {
      const customMessage = message || 'We are currently performing maintenance. Please check back soon.';
      
      await query(
        `UPDATE maintenance_mode 
         SET is_enabled = 1, 
             enabled_at = NOW(), 
             enabled_by = ?,
             message = ?
         WHERE id = 1`,
        [telegram_id, customMessage]
      );
      
      logger.info(`🔧 Maintenance mode ENABLED by user ${telegram_id}`);
      return true;
    } catch (error) {
      logger.error('Error enabling maintenance mode:', error);
      throw error;
    }
  }

  /**
   * Disable maintenance mode
   */
  static async disable() {
    try {
      await query(
        `UPDATE maintenance_mode 
         SET is_enabled = 0, 
             enabled_at = NULL, 
             enabled_by = NULL
         WHERE id = 1`
      );
      
      logger.info('✅ Maintenance mode DISABLED');
      return true;
    } catch (error) {
      logger.error('Error disabling maintenance mode:', error);
      throw error;
    }
  }

  /**
   * Update maintenance message
   */
  static async updateMessage(message) {
    try {
      await query(
        `UPDATE maintenance_mode 
         SET message = ?
         WHERE id = 1`,
        [message]
      );
      
      logger.info('📝 Maintenance message updated');
      return true;
    } catch (error) {
      logger.error('Error updating maintenance message:', error);
      throw error;
    }
  }

  /**
   * Schedule graceful maintenance (with countdown warning)
   * @param {number} telegram_id - User who scheduled it
   * @param {number} minutes - Minutes until maintenance starts (5/10/15)
   * @param {string} message - Optional message to display
   */
  static async scheduleGraceful(telegram_id, minutes = 5, message = null) {
    try {
      const customMessage = message || 'We are currently performing maintenance. Please check back soon.';
      const scheduledStart = new Date(Date.now() + minutes * 60 * 1000);
      
      await query(
        `UPDATE maintenance_mode 
         SET is_warning = 1,
             is_emergency = 0,
             is_enabled = 0,
             scheduled_start = ?,
             enabled_by = ?,
             message = ?
         WHERE id = 1`,
        [scheduledStart, telegram_id, customMessage]
      );
      
      logger.info(`⏰ Graceful maintenance scheduled by user ${telegram_id} for ${minutes} minutes`);
      return { scheduled_start: scheduledStart };
    } catch (error) {
      logger.error('Error scheduling graceful maintenance:', error);
      throw error;
    }
  }

  /**
   * Enable emergency maintenance (immediate)
   * @param {number} telegram_id - User who triggered it
   * @param {string} message - Optional message to display
   */
  static async enableEmergency(telegram_id, message = null) {
    try {
      const customMessage = message || 'We are currently performing emergency maintenance. Please check back soon.';
      
      await query(
        `UPDATE maintenance_mode 
         SET is_enabled = 1,
             is_warning = 0,
             is_emergency = 1,
             scheduled_start = NULL,
             enabled_at = NOW(),
             enabled_by = ?,
             message = ?
         WHERE id = 1`,
        [telegram_id, customMessage]
      );
      
      logger.info(`🚨 EMERGENCY maintenance enabled by user ${telegram_id}`);
      return true;
    } catch (error) {
      logger.error('Error enabling emergency maintenance:', error);
      throw error;
    }
  }

  /**
   * Check if scheduled maintenance time has arrived and activate it
   */
  static async checkAndActivateScheduled() {
    try {
      const status = await this.getStatus();
      
      // If warning is active and scheduled time has passed
      if (status.is_warning && status.scheduled_start) {
        const now = new Date();
        const scheduledTime = new Date(status.scheduled_start);
        
        if (now >= scheduledTime) {
          // Time's up! Activate maintenance mode
          await query(
            `UPDATE maintenance_mode 
             SET is_enabled = 1,
                 is_warning = 0,
                 enabled_at = NOW()
             WHERE id = 1`
          );
          
          logger.info('✅ Scheduled maintenance activated automatically');
          return { activated: true };
        }
      }
      
      return { activated: false };
    } catch (error) {
      logger.error('Error checking scheduled maintenance:', error);
      throw error;
    }
  }

  /**
   * Cancel scheduled maintenance (before it starts)
   */
  static async cancelScheduled() {
    try {
      await query(
        `UPDATE maintenance_mode 
         SET is_warning = 0,
             is_emergency = 0,
             scheduled_start = NULL,
             enabled_by = NULL
         WHERE id = 1`
      );
      
      logger.info('❌ Scheduled maintenance cancelled');
      return true;
    } catch (error) {
      logger.error('Error cancelling scheduled maintenance:', error);
      throw error;
    }
  }
}

module.exports = MaintenanceModeModel;

