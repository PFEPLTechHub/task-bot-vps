// src/models/taskImageModel.js
const { query } = require("../database/db");
const logger = require("../utils/logger");

class TaskImageModel {
  /**
   * Create a new task image
   * @param {number} taskId - Task ID
   * @param {string} imagePath - Path to full image
   * @param {string} thumbnailPath - Path to thumbnail
   * @param {Object} metadata - Image metadata
   * @param {number} uploadedBy - User ID who uploaded
   * @returns {Promise<Object>} Created image record
   */
  static async create(taskId, imagePath, thumbnailPath, metadata = {}, uploadedBy = null, imageType = 'task') {
    try {
      // Get the next display order for this task and image type
      const maxOrderResult = await query(
        `SELECT COALESCE(MAX(display_order), -1) + 1 AS next_order 
         FROM task_images WHERE task_id = ? AND image_type = ?`,
        [taskId, imageType]
      );
      const displayOrder = maxOrderResult[0]?.next_order || 0;

      const result = await query(
        `INSERT INTO task_images 
         (task_id, image_path, thumbnail_path, original_filename, file_size, width, height, format, display_order, image_type, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          taskId,
          imagePath,
          thumbnailPath,
          metadata.originalFilename || null,
          metadata.size || null,
          metadata.width || null,
          metadata.height || null,
          metadata.format || 'webp',
          displayOrder,
          imageType,
          uploadedBy
        ]
      );

      return {
        id: result.insertId,
        task_id: taskId,
        image_path: imagePath,
        thumbnail_path: thumbnailPath,
        display_order: displayOrder,
        ...metadata
      };
    } catch (error) {
      logger.error("Error creating task image:", error);
      throw error;
    }
  }

  /**
   * Create multiple images for a task
   * @param {number} taskId - Task ID
   * @param {Array} images - Array of {imagePath, thumbnailPath, metadata}
   * @param {number} uploadedBy - User ID who uploaded
   * @returns {Promise<Array>} Created image records
   */
  static async createMultiple(taskId, images, uploadedBy = null, imageType = 'task') {
    try {
      const results = [];
      for (const image of images) {
        const result = await this.create(
          taskId,
          image.imagePath,
          image.thumbnailPath,
          image.metadata || {},
          uploadedBy,
          imageType
        );
        results.push(result);
      }
      return results;
    } catch (error) {
      logger.error("Error creating multiple task images:", error);
      throw error;
    }
  }

  /**
   * Get all images for a task
   * @param {number} taskId - Task ID
   * @returns {Promise<Array>} Array of image records
   */
  static async getByTaskId(taskId, imageType = null) {
    try {
      let sql = `SELECT * FROM task_images WHERE task_id = ?`;
      const params = [taskId];
      
      if (imageType) {
        sql += ` AND image_type = ?`;
        params.push(imageType);
      }
      
      sql += ` ORDER BY display_order ASC, uploaded_at ASC`;
      
      const images = await query(sql, params);
      return images;
    } catch (error) {
      logger.error("Error getting task images:", error);
      throw error;
    }
  }

  /**
   * Get images for multiple tasks (batch query)
   * @param {Array<number>} taskIds - Array of task IDs
   * @returns {Promise<Object>} Object mapping task_id to images array
   */
  static async getByTaskIds(taskIds, imageType = null) {
    try {
      if (!taskIds || taskIds.length === 0) {
        return {};
      }

      const placeholders = taskIds.map(() => '?').join(',');
      let sql = `SELECT * FROM task_images WHERE task_id IN (${placeholders})`;
      const params = [...taskIds];
      
      if (imageType) {
        // Include NULL image_type as 'task' for backward compatibility
        if (imageType === 'task') {
          sql += ` AND (image_type = ? OR image_type IS NULL)`;
        } else {
          sql += ` AND image_type = ?`;
        }
        params.push(imageType);
      }
      
      sql += ` ORDER BY task_id, display_order ASC, uploaded_at ASC`;
      
      const images = await query(sql, params);

      // Group by task_id
      const imagesByTask = {};
      images.forEach(image => {
        if (!imagesByTask[image.task_id]) {
          imagesByTask[image.task_id] = [];
        }
        imagesByTask[image.task_id].push(image);
      });

      return imagesByTask;
    } catch (error) {
      logger.error("Error getting images for multiple tasks:", error);
      throw error;
    }
  }

  /**
   * Delete an image
   * @param {number} imageId - Image ID
   * @returns {Promise<boolean>} Success status
   */
  static async delete(imageId) {
    try {
      await query(
        `DELETE FROM task_images WHERE id = ?`,
        [imageId]
      );
      return true;
    } catch (error) {
      logger.error("Error deleting task image:", error);
      throw error;
    }
  }

  /**
   * Delete all images for a task
   * @param {number} taskId - Task ID
   * @returns {Promise<boolean>} Success status
   */
  static async deleteByTaskId(taskId) {
    try {
      await query(
        `DELETE FROM task_images WHERE task_id = ?`,
        [taskId]
      );
      return true;
    } catch (error) {
      logger.error("Error deleting task images:", error);
      throw error;
    }
  }

  /**
   * Update display order of images
   * @param {number} taskId - Task ID
   * @param {Array<number>} imageIds - Array of image IDs in desired order
   * @returns {Promise<boolean>} Success status
   */
  static async updateDisplayOrder(taskId, imageIds) {
    try {
      // Update each image's display order
      for (let i = 0; i < imageIds.length; i++) {
        await query(
          `UPDATE task_images 
           SET display_order = ? 
           WHERE id = ? AND task_id = ?`,
          [i, imageIds[i], taskId]
        );
      }
      return true;
    } catch (error) {
      logger.error("Error updating image display order:", error);
      throw error;
    }
  }

  /**
   * Get image by ID
   * @param {number} imageId - Image ID
   * @returns {Promise<Object|null>} Image record or null
   */
  static async getById(imageId) {
    try {
      const results = await query(
        `SELECT * FROM task_images WHERE id = ?`,
        [imageId]
      );
      return results.length > 0 ? results[0] : null;
    } catch (error) {
      logger.error("Error getting task image by ID:", error);
      throw error;
    }
  }
}

module.exports = TaskImageModel;

