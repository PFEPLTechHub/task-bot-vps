// src/models/projectStepModel.js
const { query } = require("../database/db");
const logger = require("../utils/logger");

class ProjectStepModel {
  // Add a step to a project
  static async addStep(projectId, description, stepOrder = null) {
    try {
      // If no order specified, get the next available order
      if (stepOrder === null) {
        const maxOrder = await query(
          "SELECT MAX(step_order) as max_order FROM project_steps WHERE project_id = ?",
          [projectId]
        );
        stepOrder = (maxOrder[0]?.max_order || 0) + 1;
      }

      const result = await query(
        `INSERT INTO project_steps (project_id, step_order, description, is_completed) 
         VALUES (?, ?, ?, FALSE)`,
        [projectId, stepOrder, description]
      );

      return {
        id: result.insertId,
        project_id: projectId,
        step_order: stepOrder,
        description,
        is_completed: false,
        completed_at: null
      };
    } catch (error) {
      logger.error("Error adding project step:", error);
      throw error;
    }
  }

  // Get all steps for a project
  static async getStepsByProjectId(projectId) {
    try {
      const steps = await query(
        `SELECT * FROM project_steps 
         WHERE project_id = ? 
         ORDER BY step_order ASC`,
        [projectId]
      );
      
      // Convert is_completed from 0/1 to boolean
      const stepsWithBoolean = steps.map(step => ({
        ...step,
        is_completed: Boolean(step.is_completed)
      }));
      
      return stepsWithBoolean;
    } catch (error) {
      logger.error("Error getting project steps:", error);
      throw error;
    }
  }

  // Get a single step by ID
  static async getStepById(stepId) {
    try {
      const steps = await query(
        "SELECT * FROM project_steps WHERE id = ? LIMIT 1",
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
      logger.error("Error getting project step by ID:", error);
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
        `UPDATE project_steps 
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
      logger.error("Error toggling project step:", error);
      throw error;
    }
  }

  // Update step description
  static async updateStep(stepId, description) {
    try {
      await query(
        `UPDATE project_steps 
         SET description = ?, updated_at = NOW() 
         WHERE id = ?`,
        [description, stepId]
      );
      return true;
    } catch (error) {
      logger.error("Error updating project step:", error);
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

      await query("DELETE FROM project_steps WHERE id = ?", [stepId]);

      // Reorder remaining steps
      await query(
        `UPDATE project_steps 
         SET step_order = step_order - 1 
         WHERE project_id = ? AND step_order > ?`,
        [step.project_id, step.step_order]
      );

      return true;
    } catch (error) {
      logger.error("Error deleting project step:", error);
      throw error;
    }
  }

  // Reorder steps
  static async reorderSteps(projectId, stepIds) {
    try {
      // stepIds is an array of step IDs in the new order
      // Validate that all stepIds belong to the project
      const placeholders = stepIds.map(() => '?').join(',');
      const validationQuery = `
        SELECT id FROM project_steps 
        WHERE project_id = ? AND id IN (${placeholders})
      `;
      const validSteps = await query(validationQuery, [projectId, ...stepIds]);
      
      if (validSteps.length !== stepIds.length) {
        throw new Error('Some steps do not belong to this project');
      }

      // Update step_order for each step
      for (let i = 0; i < stepIds.length; i++) {
        const stepId = stepIds[i];
        const order = i + 1;
        
        await query(
          'UPDATE project_steps SET step_order = ?, updated_at = NOW() WHERE id = ? AND project_id = ?',
          [order, stepId, projectId]
        );
      }

      logger.info(`Reordered ${stepIds.length} steps for project ${projectId}`);
      return true;
    } catch (error) {
      logger.error("Error reordering project steps:", error);
      throw error;
    }
  }

  // Get completion statistics for a project
  static async getProjectStepStats(projectId) {
    try {
      const stats = await query(
        `SELECT 
           COUNT(*) as total_steps,
           SUM(CASE WHEN is_completed = TRUE THEN 1 ELSE 0 END) as completed_steps
         FROM project_steps 
         WHERE project_id = ?`,
        [projectId]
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
      logger.error("Error getting project step stats:", error);
      throw error;
    }
  }

  // Delete all steps for a project
  static async deleteAllSteps(projectId) {
    try {
      await query("DELETE FROM project_steps WHERE project_id = ?", [projectId]);
      return true;
    } catch (error) {
      logger.error("Error deleting all project steps:", error);
      throw error;
    }
  }
}

module.exports = ProjectStepModel;

