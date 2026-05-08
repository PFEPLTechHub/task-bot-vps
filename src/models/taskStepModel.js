// src/models/taskStepModel.js
const { query } = require("../database/db");
const logger = require("../utils/logger");

class TaskStepModel {
  // Add a step to a task
  static async addStep(taskId, description, stepOrder = null) {
    try {
      logger.info(`TaskStepModel.addStep called with taskId: ${taskId}, description: "${description}", stepOrder: ${stepOrder}`);
      
      // If no order specified, get the next available order
      if (stepOrder === null) {
        const maxOrder = await query(
          "SELECT MAX(step_order) as max_order FROM task_steps WHERE task_id = ?",
          [taskId]
        );
        stepOrder = (maxOrder[0]?.max_order || 0) + 1;
        logger.info(`Calculated stepOrder: ${stepOrder}`);
      }

      logger.info(`Inserting step with values: taskId=${taskId}, stepOrder=${stepOrder}, description="${description}"`);
      
      const result = await query(
        `INSERT INTO task_steps (task_id, step_order, description, is_completed) 
         VALUES (?, ?, ?, FALSE)`,
        [taskId, stepOrder, description]
      );

      const createdStep = {
        id: result.insertId,
        task_id: taskId,
        step_order: stepOrder,
        description,
        is_completed: false,
        completed_at: null
      };
      
      logger.info(`Created step object:`, JSON.stringify(createdStep));
      return createdStep;
    } catch (error) {
      logger.error("Error adding task step:", error);
      throw error;
    }
  }

  // Get all steps for a task
  static async getStepsByTaskId(taskId) {
    try {
      logger.info(`Getting steps for task ${taskId}`);
      const steps = await query(
        `SELECT * FROM task_steps 
         WHERE task_id = ? 
         ORDER BY step_order ASC`,
        [taskId]
      );
      
      // Convert is_completed from 0/1 to boolean
      const stepsWithBoolean = steps.map(step => ({
        ...step,
        is_completed: Boolean(step.is_completed)
      }));
      
      logger.info(`Retrieved ${steps.length} steps from database:`, JSON.stringify(stepsWithBoolean, null, 2));
      return stepsWithBoolean;
    } catch (error) {
      logger.error("Error getting task steps:", error);
      throw error;
    }
  }

  // Get a single step by ID
  static async getStepById(stepId) {
    try {
      const steps = await query(
        "SELECT * FROM task_steps WHERE id = ? LIMIT 1",
        [stepId]
      );
      if (steps.length > 0) {
        return {
          ...steps[0],
          is_completed: Boolean(steps[0].is_completed)
        };
      }
      return null;
    } catch (error) {
      logger.error("Error getting task step by ID:", error);
      throw error;
    }
  }

  // Toggle step completion status
  static async toggleStep(stepId) {
    try {
      const step = await this.getStepById(stepId);
      if (!step) {
        throw new Error("Step not found");
      }

      const newStatus = !step.is_completed;
      const completedAt = newStatus ? new Date() : null;

      await query(
        `UPDATE task_steps 
         SET is_completed = ?, completed_at = ?, updated_at = NOW() 
         WHERE id = ?`,
        [newStatus, completedAt, stepId]
      );

      return {
        ...step,
        is_completed: Boolean(newStatus),
        completed_at: completedAt
      };
    } catch (error) {
      logger.error("Error toggling task step:", error);
      throw error;
    }
  }

  // Update step description
  static async updateStep(stepId, description) {
    try {
      await query(
        `UPDATE task_steps 
         SET description = ?, updated_at = NOW() 
         WHERE id = ?`,
        [description, stepId]
      );
      return true;
    } catch (error) {
      logger.error("Error updating task step:", error);
      throw error;
    }
  }

  // Delete a step
  static async deleteStep(stepId) {
    try {
      const step = await this.getStepById(stepId);
      if (!step) {
        throw new Error("Step not found");
      }

      await query("DELETE FROM task_steps WHERE id = ?", [stepId]);

      // Reorder remaining steps
      await query(
        `UPDATE task_steps 
         SET step_order = step_order - 1 
         WHERE task_id = ? AND step_order > ?`,
        [step.task_id, step.step_order]
      );

      return true;
    } catch (error) {
      logger.error("Error deleting task step:", error);
      throw error;
    }
  }

  // Reorder steps
  static async reorderSteps(taskId, stepIds) {
    try {
      // stepIds is an array of step IDs in the new order
      // Validate that all stepIds belong to the task
      const placeholders = stepIds.map(() => '?').join(',');
      const validationQuery = `
        SELECT id FROM task_steps 
        WHERE task_id = ? AND id IN (${placeholders})
      `;
      const validSteps = await query(validationQuery, [taskId, ...stepIds]);
      
      if (validSteps.length !== stepIds.length) {
        throw new Error('Some steps do not belong to this task');
      }

      // Update step_order for each step
      for (let i = 0; i < stepIds.length; i++) {
        const stepId = stepIds[i];
        const order = i + 1;
        
        await query(
          'UPDATE task_steps SET step_order = ?, updated_at = NOW() WHERE id = ? AND task_id = ?',
          [order, stepId, taskId]
        );
      }

      logger.info(`Reordered ${stepIds.length} steps for task ${taskId}`);
      return true;
    } catch (error) {
      logger.error("Error reordering task steps:", error);
      throw error;
    }
  }

  // Get completion statistics for a task
  static async getTaskStepStats(taskId) {
    try {
      const stats = await query(
        `SELECT 
           COUNT(*) as total_steps,
           SUM(CASE WHEN is_completed = TRUE THEN 1 ELSE 0 END) as completed_steps
         FROM task_steps 
         WHERE task_id = ?`,
        [taskId]
      );

      const result = stats[0] || { total_steps: 0, completed_steps: 0 };
      return {
        total: parseInt(result.total_steps) || 0,
        completed: parseInt(result.completed_steps) || 0,
        percentage: result.total_steps > 0 
          ? Math.round((result.completed_steps / result.total_steps) * 100) 
          : 0
      };
    } catch (error) {
      logger.error("Error getting task step stats:", error);
      throw error;
    }
  }

  // Delete all steps for a task
  static async deleteAllSteps(taskId) {
    try {
      await query("DELETE FROM task_steps WHERE task_id = ?", [taskId]);
      return true;
    } catch (error) {
      logger.error("Error deleting all task steps:", error);
      throw error;
    }
  }
}

module.exports = TaskStepModel;

