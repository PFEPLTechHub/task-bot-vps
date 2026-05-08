// src/models/taskModel.js
const { query } = require("../database/db");
const logger = require("../utils/logger");
const UserModel = require("./userModel");
const TaskImageModel = require("./taskImageModel");

/**
 * Convert a date value to MySQL DATETIME format (YYYY-MM-DD HH:MM:SS)
 * @param {string|Date|null|undefined} dateValue - The date to convert
 * @returns {string|null} - MySQL formatted datetime string or null
 */
function convertToMySQLDatetime(dateValue) {
  if (!dateValue || dateValue === '' || dateValue === null || dateValue === undefined) {
    return null;
  }
  
  try {
    const date = new Date(dateValue);
    if (isNaN(date.getTime())) {
      return null;
    }
    
    // Format: YYYY-MM-DD HH:MM:SS
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  } catch (error) {
    logger.warn(`Failed to convert date to MySQL format: ${dateValue}`, error.message);
    return null;
  }
}

function computeIsExternalAssignee(creator, assignee) {
  if (!creator || !assignee) {
    return 0;
  }

  const creatorId = creator.id ?? null;
  const assigneeId = assignee.id ?? assignee.employee_id ?? null;

  if (creatorId === null || assigneeId === null || assigneeId === undefined) {
    return 0;
  }

  // Placeholder "No Person" user is never considered external
  // Check both by ID (0) and by username ('no_person')
  const assigneeUsername = (assignee.username ?? '').toLowerCase();
  if (assigneeId === 0 || assigneeUsername === 'no_person') {
    return 0;
  }

  // Self-assignment is not external
  if (assigneeId === creatorId) {
    return 0;
  }

  const assigneeManagerId = assignee.manager_id ?? null;
  const creatorManagerId = creator.manager_id ?? null;

  // If creator is assigning to their own manager, it's not external (team member)
  if (creatorManagerId && assigneeId === creatorManagerId) {
    return 0;
  }

  // If assignee's manager is the creator, it's not external (team member)
  if (assigneeManagerId === creatorId) {
    return 0;
  }

  // Otherwise, treat as external (non-team member)
  return 1;
}

class TaskModel {
  // Create a new task
  static async createTask(
    employeeName,
    taskDescription,
    dueDate,
    assignedBy,
    priority = null,
    projectId = null,
    ccUserIds = [],
    imagePath = null,
    thumbnailPath = null,
    assigneeUserId = null,
    creatorUserId = null,
    images = null // New: Array of {imagePath, thumbnailPath, metadata} objects
  ) {
    try {
      let employeeRows = null;

      // Handle "No Person" case (assigneeUserId = 0 or employeeName = 'No Person')
      if (assigneeUserId === 0 || employeeName === 'No Person') {
        const existing = await query("SELECT id FROM users WHERE id = 0 LIMIT 1");
        if (!existing || existing.length === 0) {
          try {
            await query("INSERT IGNORE INTO users (id, telegram_id, username, first_name, last_name, role, status) VALUES (0, NULL, 'no_person', 'No', 'Person', 3, 'active')");
          } catch (e) {
            const res = await query(
              "INSERT INTO users (telegram_id, username, first_name, last_name, role, status) VALUES (NULL, 'no_person', 'No', 'Person', 3, 'active')"
            );
            employeeRows = [{ id: res.insertId, role: 3, manager_id: null, username: 'no_person' }];
          }
        }
        if (!employeeRows) {
          const noPersonRows = await query("SELECT id, role, manager_id, username FROM users WHERE username = 'no_person' LIMIT 1");
          if (noPersonRows && noPersonRows.length > 0) {
            employeeRows = noPersonRows;
          }
        }
        if (!employeeRows || employeeRows.length === 0) {
          employeeRows = [{ id: 0, role: 3, manager_id: null, username: 'no_person' }];
        }
      } else if (assigneeUserId !== null && assigneeUserId !== undefined) {
        // Look up user by ID (for normal users with valid IDs)
        employeeRows = await query(
          "SELECT id, role, manager_id, first_name, username FROM users WHERE id = ? LIMIT 1",
          [assigneeUserId]
        );

        if (!employeeRows || employeeRows.length === 0) {
          throw new Error(`Employee with id "${assigneeUserId}" not found`);
        }
      } else {
        employeeRows = await query(
          "SELECT id, role, manager_id, first_name, username FROM users WHERE first_name = ? OR username = ? LIMIT 1",
          [employeeName, employeeName]
        );

        if (!employeeRows || employeeRows.length === 0) {
          throw new Error(`Employee "${employeeName}" not found`);
        }
      }

      const employeeRecord = Array.isArray(employeeRows) ? employeeRows[0] : employeeRows;

      const assigner = await query(
        "SELECT id, role, manager_id FROM users WHERE id = ?",
        [assignedBy]
      );

      if (!assigner || assigner.length === 0) {
        throw new Error("Assigner not found");
      }

      const assignerRecord = Array.isArray(assigner) ? assigner[0] : assigner;

      let initialStatus = 'pending';

      if (
        assignerRecord.role === UserModel.ROLES.ADMIN ||
        (assignerRecord.role === UserModel.ROLES.MANAGER && employeeRecord.role === UserModel.ROLES.EMPLOYEE) ||
        (assignerRecord.role === UserModel.ROLES.MANAGER && employeeRecord.role === UserModel.ROLES.MANAGER) ||
        (assignerRecord.role === UserModel.ROLES.MANAGER && assignerRecord.id === employeeRecord.id) ||
        (assignerRecord.role === UserModel.ROLES.MANAGER && (employeeRecord.id === 0 || employeeRecord.username === 'no_person' || employeeName === 'No Person')) ||
        (assignerRecord.role === UserModel.ROLES.EMPLOYEE && assignerRecord.id === employeeRecord.id)
      ) {
        initialStatus = 'pending';
      }

      const resolvedEmployeeId = employeeRecord ? employeeRecord.id : null;
      const creatorId = creatorUserId || assignedBy;
      const isExternalAssignee = computeIsExternalAssignee(assignerRecord, employeeRecord);

      const normalizedRequestedCc = Array.isArray(ccUserIds)
        ? ccUserIds
            .map(id => {
              const parsed = parseInt(id, 10);
              return Number.isNaN(parsed) ? null : parsed;
            })
            .filter(id => id !== null && id !== undefined && id > 0)
        : [];

      const finalCcSet = new Set(normalizedRequestedCc);

      if (isExternalAssignee) {
        const assigneeManagerId = employeeRecord?.manager_id;
        const assignerManagerId = assignerRecord?.manager_id;

        if (
          assigneeManagerId &&
          assigneeManagerId > 0 &&
          assigneeManagerId !== resolvedEmployeeId &&
          assigneeManagerId !== assignedBy
        ) {
          finalCcSet.add(assigneeManagerId);
        }

        if (
          assignerManagerId &&
          assignerManagerId > 0 &&
          assignerManagerId !== resolvedEmployeeId &&
          assignerManagerId !== assignedBy
        ) {
          finalCcSet.add(assignerManagerId);
        }
      }

      const finalCcUserIds = Array.from(finalCcSet);

      const result = await query(
        `INSERT INTO tasks (description, employee_id, assigned_by, due_date, status, priority, project_id, image_path, image_thumbnail_path, image_uploaded_at, creator_user_id, assignee_user_id, is_external_assignee)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          taskDescription,
          resolvedEmployeeId,
          assignedBy,
          convertToMySQLDatetime(dueDate),
          initialStatus,
          priority,
          projectId,
          imagePath,
          thumbnailPath,
          imagePath ? new Date() : null,
          creatorId,
          resolvedEmployeeId,
          isExternalAssignee
        ]
      );

      const taskId = result.insertId;
      if (dueDate) {
        await this.createReminders(taskId);
      }

      if (finalCcUserIds.length > 0) {
        await this.addCcUsers(taskId, finalCcUserIds, assignedBy);
      }

      // Handle multiple images (new approach)
      let createdImages = [];
      if (images && Array.isArray(images) && images.length > 0) {
        try {
          createdImages = await TaskImageModel.createMultiple(taskId, images, creatorId);
        } catch (imageError) {
          logger.error("Error creating task images:", imageError);
          // Don't fail the task creation if images fail
        }
      } 
      // Backward compatibility: handle single imagePath/thumbnailPath
      else if (imagePath && thumbnailPath) {
        try {
          const singleImage = await TaskImageModel.create(
            taskId,
            imagePath,
            thumbnailPath,
            {},
            creatorId
          );
          createdImages = [singleImage];
        } catch (imageError) {
          logger.error("Error creating task image (backward compat):", imageError);
        }
      }

      return {
        id: taskId,
        description: taskDescription,
        employeeId: resolvedEmployeeId,
        employeeName,
        dueDate,
        status: initialStatus,
        employeeRole: employeeRecord?.role,
        assignerRole: assignerRecord.role,
        isSelfAssigned: assignerRecord.id === resolvedEmployeeId,
        priority,
        ccUserIds: finalCcUserIds,
        autoCcUserIds: finalCcUserIds.filter(id => !normalizedRequestedCc.includes(id)),
        imagePath, // Keep for backward compatibility
        thumbnailPath, // Keep for backward compatibility
        images: createdImages, // New: array of images
        creatorUserId: creatorId,
        assigneeUserId: resolvedEmployeeId,
        isExternalAssignee: Boolean(isExternalAssignee)
      };
    } catch (error) {
      logger.error("Error creating task:", error);
      throw error;
    }
  }

  static async getTasksByMultipleEmployeeIds(employeeIds) {
    try {
      if (!employeeIds || !Array.isArray(employeeIds) || employeeIds.length === 0) {
        return [];
      }

      // Get the user IDs from telegram_ids (only active users)
      const placeholders = employeeIds.map(() => '?').join(',');
      const userQuery = `
        SELECT id FROM users 
        WHERE telegram_id IN (${placeholders}) AND status = 'active'
      `;
      
      const userResults = await query(userQuery, employeeIds);
      
      if (!userResults || userResults.length === 0) {
        return [];
      }
      
      // Extract user IDs
      const userIds = userResults.map(user => user.id);
      
      // Now get tasks for these user IDs (only from active users)
      const taskPlaceholders = userIds.map(() => '?').join(',');
      const taskQuery = `
        SELECT tasks.*, 
               u1.first_name AS employee_name,
               u1.last_name AS employee_last_name,
               u1.profile_image AS employee_profile_image,
               u2.first_name AS assigned_by_name,
               u2.last_name AS assigned_by_last_name,
               u2.profile_image AS assigned_by_profile_image
        FROM tasks
        LEFT JOIN users u1 ON tasks.employee_id = u1.id
        LEFT JOIN users u2 ON tasks.assigned_by = u2.id
        WHERE tasks.employee_id IN (${taskPlaceholders}) AND (u1.status = 'active' OR u1.status IS NULL)
        ORDER BY tasks.created_at DESC
      `;
      
      const tasks = await query(taskQuery, userIds);
      
      return tasks.map(task => ({
        ...task,
        employee_name: `${task.employee_name || ''} ${task.employee_last_name || ''}`.trim(),
        assigned_by_name: `${task.assigned_by_name || ''} ${task.assigned_by_last_name || ''}`.trim()
      }));
    } catch (error) {
      logger.error("Error in getTasksByMultipleEmployeeIds:", error);
      throw error;
    }
  }
static async getTasksByDateRange(dateFrom, dateTo, options = {}) {
  try {
    const { employeeId, status, dateField = 'created_at' } = options;
    
    // Build the base query with JOINs to get employee information
    let sql = `
      SELECT 
        t.id,
        t.description,
        t.employee_id,
        t.assigned_by,
        t.due_date,
        t.status,
        t.created_at,
        t.updated_at,
        COALESCE(u.first_name, u.username, 'Unknown') as employee_name,
        COALESCE(assigner.first_name, assigner.username, 'System') as assigned_by_name
      FROM tasks t
      LEFT JOIN users u ON t.employee_id = u.id
      LEFT JOIN users assigner ON t.assigned_by = assigner.telegram_id
      WHERE 1=1
    `;
    
    const params = [];
    
    // Add date range filtering
    if (dateFrom) {
      sql += ` AND DATE(t.${dateField}) >= DATE(?)`;
      params.push(dateFrom);
    }
    
    if (dateTo) {
      sql += ` AND DATE(t.${dateField}) <= DATE(?)`;
      params.push(dateTo);
    }
    
    // Add employee filtering
    if (employeeId) {
      sql += ` AND t.employee_id = ?`;
      params.push(employeeId);
    }
    
    // Add status filtering
    if (status && status !== 'all') {
      if (status === 'overdue') {
        // Special handling for overdue tasks
        sql += ` AND t.status = 'pending' AND t.due_date < NOW()`;
      } else {
        sql += ` AND t.status = ?`;
        params.push(status);
      }
    }
    
    // Order by creation date (newest first) by default
    sql += ` ORDER BY t.created_at DESC`;
    
    logger.info(`Executing getTasksByDateRange query: ${sql}`, { params });
    
    const tasks = await query(sql, params);
    
    logger.info(`Found ${tasks.length} tasks in date range`, {
      dateFrom,
      dateTo,
      dateField,
      employeeId,
      status
    });
    
    return tasks;
    
  } catch (error) {
    logger.error("Error getting tasks by date range:", error);
    throw error;
  }
}
  static async getEmployeesByManagerId(managerId) {
    try {
      const employees = await query(
        `SELECT * FROM users WHERE manager_id = ?`,
        [managerId]
      );
      return employees;
    } catch (error) {
      logger.error("Error in getEmployeesByManagerId:", error);
      throw error;
    }
  }

static async getTasksByEmployeeId(employeeId) {
  try {
    const tasks = await query(
      `SELECT 
         t.id, 
         t.description, 
         t.employee_id, 
         t.assigned_by, 
         t.due_date, 
         t.status, 
         t.completed_at, 
         t.created_at, 
         t.updated_at, 
         t.approved_by 
       FROM tasks t
       LEFT JOIN users u ON t.employee_id = u.id
       WHERE t.employee_id = ? AND (u.status = 'active' OR u.status IS NULL OR t.employee_id = 0)
       ORDER BY t.id DESC`,
      [employeeId]
    );

    return tasks;
  } catch (error) {
    logger.error("Error fetching tasks by employee ID:", error);
    throw error;
  }
}
  // Create reminders for a task
  static async createReminders(taskId) {
    const reminderTypes = [
      "0",
      "1",
      "2",
      "3",
      "4",
    ];

    const values = reminderTypes.map((type) => [taskId, type]);

    const placeholders = values.map(() => "(?, ?)").join(", ");
    const flattened = values.flat();

    const sql = `INSERT INTO reminders (task_id, reminder_type) VALUES ${placeholders}`;
    await query(sql, flattened);

    return true;
  }
  static async getTasksByStatus(status) {
    try {
      const rows = await query(
        `SELECT 
  t.*, 
  u.first_name AS employee_first_name, 
  u.last_name AS employee_last_name, 
  u.username AS employee_username,
  u.profile_image AS employee_profile_image
FROM tasks t
JOIN users u ON t.employee_id = u.id
WHERE t.status = 'pending_approval'
ORDER BY t.id DESC;
`,
        [status]
      );
      return rows;
    } catch (error) {
      logger.error("Error in getTasksByStatus:", error);
      throw error;
    }
  }
  // Get all tasks (for managers)
  static async getAllTasks(filter = {}) {
    let sql = `
      SELECT t.id, t.description, t.due_date, t.status, t.completed_at, t.task_order,
             t.employee_id, t.assigned_by, t.priority, t.project_id,
             t.image_path, t.image_thumbnail_path, t.image_uploaded_at,
             t.created_at, t.updated_at, t.creator_user_id,
             u.first_name AS employee_name, u.username AS employee_username,
             u.profile_image AS employee_profile_image,
             a.first_name AS assigned_by_name,
             a.profile_image AS assigned_by_profile_image
      FROM tasks t
      JOIN users u ON t.employee_id = u.id
      JOIN users a ON t.assigned_by = a.id
    `;

    const conditions = [];
    const params = [];

    if (filter.status) {
      // When filtering by 'pending', explicitly exclude 'pending_approval' tasks
      if (filter.status === 'pending') {
        conditions.push("t.status = ? AND t.status <> 'pending_approval'");
        params.push(filter.status);
      } else {
        conditions.push("t.status = ?");
        params.push(filter.status);
      }
    }

    if (filter.employeeId) {
      conditions.push("t.employee_id = ?");
      params.push(filter.employeeId);
    }

    if (conditions.length > 0) {
      sql += " WHERE " + conditions.join(" AND ");
    }

    sql += " ORDER BY t.id DESC";

    const tasks = await query(sql, params);
    
    // Batch fetch images for all tasks
    if (tasks && tasks.length > 0) {
      try {
        const taskIds = tasks.map(t => t.id);
        const imagesByTask = await TaskImageModel.getByTaskIds(taskIds, 'task');
        const completionImagesByTask = await TaskImageModel.getByTaskIds(taskIds, 'completion');
        
        // Attach images to each task (only task images, not completion images)
        tasks.forEach(task => {
          task.images = imagesByTask[task.id] || [];
          task.completion_images = completionImagesByTask[task.id] || [];
          // For backward compatibility, set imagePath/thumbnailPath from first image if exists
          if (task.images.length > 0 && !task.image_path) {
            task.image_path = task.images[0].image_path;
            task.image_thumbnail_path = task.images[0].thumbnail_path;
          }
        });
      } catch (imageError) {
        logger.error("Error fetching images for tasks:", imageError);
        // Don't fail, just set empty arrays
        tasks.forEach(task => {
          task.images = [];
          task.completion_images = [];
        });
      }
    }
    
    return tasks;
  }


  
  // Get tasks by employee
  static async getTasksByEmployee(employeeId) {
    return await query(
      `SELECT t.id, t.description, t.due_date, t.status
       FROM tasks t
       WHERE t.employee_id = ?
       ORDER BY t.id DESC`,
      [employeeId]
    );
  }
  
  // Mark task as complete
  static async completeTask(employeeName, taskName) {
  try {
    // First get employee ID by name
    const employee = await query(
      "SELECT id FROM users WHERE first_name = ? OR username = ? LIMIT 1",
      [employeeName, employeeName]
    );

    if (!employee || employee.length === 0) {
      throw new Error(`Employee "${employeeName}" not found`);
    }

    // Find the task
    const tasks = await query(
      'SELECT id, is_active FROM tasks WHERE description = ? AND employee_id = ? AND status != "completed" LIMIT 1',
      [taskName, employee[0].id]
    );

    if (!tasks || tasks.length === 0) {
      throw new Error(
        `Task "${taskName}" not found for employee "${employeeName}" or already completed`
      );
    }

    // Update the task status to "completed" and set is_active to 0
    await query(
      'UPDATE tasks SET status = "completed", completed_at = NOW(), is_active = 0 WHERE id = ?',
      [tasks[0].id]
    );

    return true;
  } catch (error) {
    logger.error("Error completing task:", error);
    throw error;
  }
}

// Get tasks for reminders
static async getTasksForReminder(reminderType) {
  let sql,
    params = [];
  const now = new Date();

  switch (reminderType) {
    case 0: // tomorrow
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowStart = new Date(tomorrow.setHours(0, 0, 0, 0));
      const tomorrowEnd = new Date(tomorrow.setHours(23, 59, 59, 999));

      sql = `
        SELECT t.id, t.description, t.due_date, u.telegram_id, 
               u.first_name AS employee_name, r.id AS reminder_id
        FROM tasks t
        JOIN users u ON t.employee_id = u.id
        JOIN reminders r ON r.task_id = t.id
        WHERE t.status = 'pending'
        AND t.due_date BETWEEN ? AND ?
        AND r.reminder_type = ?
        AND r.is_sent = FALSE
      `;
      params = [tomorrowStart, tomorrowEnd, reminderType];
      break;

    case 1: // today1h
    case 2: // today4h
      const todayStart = new Date(now.setHours(0, 0, 0, 0));
      const todayEnd = new Date(now.setHours(23, 59, 59, 999));

      sql = `
        SELECT t.id, t.description, t.due_date, u.telegram_id, 
               u.first_name AS employee_name, r.id AS reminder_id
        FROM tasks t
        JOIN users u ON t.employee_id = u.id
        JOIN reminders r ON r.task_id = t.id
        WHERE t.status = 'pending'
        AND t.due_date BETWEEN ? AND ?
        AND r.reminder_type = ?
        AND r.is_sent = FALSE
      `;
      params = [todayStart, todayEnd, reminderType];
      break;

    case 3: // overdue1
    case 4: // overdue2
      sql = `
        SELECT t.id, t.description, t.due_date, u.telegram_id, 
               u.first_name AS employee_name, r.id AS reminder_id
        FROM tasks t
        JOIN users u ON t.employee_id = u.id
        JOIN reminders r ON r.task_id = t.id
        WHERE (t.status = 'pending' OR t.status = 'in_progress' OR t.status = 'overdue')
        AND t.due_date < NOW()
        AND r.reminder_type = ?
        AND r.is_sent = FALSE
      `;
      params = [reminderType];
      break;

    default:
      throw new Error(`Unknown reminder type: ${reminderType}`);
  }

  return await query(sql, params);
}

// Mark reminder as sent
static async markReminderSent(reminderId) {
  await query(
    "UPDATE reminders SET is_sent = TRUE, sent_at = NOW() WHERE id = ?",
    [reminderId]
  );
  return true;
}

// Update overdue tasks status
static async updateOverdueTasks() {
  await query(
    `UPDATE tasks 
     SET status = 'overdue' 
     WHERE due_date < NOW() 
     AND status = 'pending'`
  );
  return true;
}

// Update task status
  static async updateTaskStatus(taskId, status) {
    try {
  let sql, params;

      switch (status) {
        case "completed":
          // When task is completed, set completed_at and make inactive
          sql = "UPDATE tasks SET status = ?, completed_at = NOW(), is_active = 0, updated_at = NOW() WHERE id = ?";
          params = [status, taskId];
          break;

        case "pending":
          // When task is approved, set to pending and keep active
          sql = "UPDATE tasks SET status = ?, is_active = 1, updated_at = NOW() WHERE id = ?";
          params = [status, taskId];
          break;

        case "rejected":
          // When task is rejected, set to rejected and make inactive
          sql = "UPDATE tasks SET status = ?, is_active = 0, updated_at = NOW() WHERE id = ?";
          params = [status, taskId];
          break;

        default:
          // For any other status updates
          sql = "UPDATE tasks SET status = ?, updated_at = NOW() WHERE id = ?";
    params = [status, taskId];
  }

  await query(sql, params);
      logger.info(`Updated task ${taskId} status to ${status}`);
  return true;
    } catch (error) {
      logger.error(`Error updating task status: ${error.message}`);
      throw error;
    }
}

  static async updateTaskAssignee(taskId, newEmployeeId, assignedByUserId) {
    try {
      // Support assigning to "No Person" (id 0). Ensure the placeholder user exists
      let targetEmployeeId = newEmployeeId;
      let assigneeRecord = null;
      if (newEmployeeId === 0) {
        try {
          const rows = await query("SELECT id FROM users WHERE id = 0 OR username = 'no_person' LIMIT 1");
          if (rows && rows.length > 0) {
            targetEmployeeId = rows[0].id; // might be 0 or another id for no_person
          } else {
            // Create a placeholder if not present
            try {
              await query("INSERT IGNORE INTO users (id, telegram_id, username, first_name, last_name, role, status) VALUES (0, NULL, 'no_person', 'No', 'Person', 3, 'active')");
              targetEmployeeId = 0;
            } catch (_) {
              const res = await query("INSERT INTO users (telegram_id, username, first_name, last_name, role, status) VALUES (NULL, 'no_person', 'No', 'Person', 3, 'active')");
              targetEmployeeId = res.insertId;
            }
          }
        } catch (e) {
          // Fallback to 0; DB will enforce if invalid
          targetEmployeeId = 0;
        }
        assigneeRecord = { id: targetEmployeeId, manager_id: null };
      } else {
        assigneeRecord = await UserModel.getUserById(targetEmployeeId);
      }

      const taskRows = await query(
        "SELECT creator_user_id FROM tasks WHERE id = ? LIMIT 1",
        [taskId]
      );

      const creatorId = taskRows && taskRows.length > 0 && taskRows[0].creator_user_id
        ? taskRows[0].creator_user_id
        : assignedByUserId;

      // Fetch the assigner record (person doing the reassignment) for proper external assignee computation
      // When a task is reassigned, we check if it's external based on the ASSIGNER, not the original creator
      let assignerRecord = null;
      if (assignedByUserId) {
        try {
          assignerRecord = await UserModel.getUserById(assignedByUserId);
        } catch (err) {
          logger.warn(`Failed to fetch assigner (${assignedByUserId}) for external assignee check: ${err.message}`);
          assignerRecord = { id: assignedByUserId, manager_id: null };
        }
      } else {
        assignerRecord = { id: assignedByUserId, manager_id: null };
      }

      // Use assigner (not creator) to determine if reassignment is external
      // This ensures that when a manager reassigns a task within their team, it's not marked as external
      const isExternalAssignee = computeIsExternalAssignee(assignerRecord, assigneeRecord || { id: targetEmployeeId, manager_id: null });

      await query(
        `UPDATE tasks 
         SET employee_id = ?,
             assigned_by = ?,
             assignee_user_id = ?,
             is_external_assignee = ?,
             creator_user_id = COALESCE(creator_user_id, ?),
             status = 'pending',
             updated_at = NOW()
         WHERE id = ?`,
        [
          targetEmployeeId,
          assignedByUserId,
          targetEmployeeId,
          isExternalAssignee,
          assignedByUserId,
          taskId
        ]
      );

      if (isExternalAssignee) {
        // assignerRecord is already fetched above, reuse it for CC logic

        let existingCcIds = [];
        try {
          const existingCcRows = await query(
            "SELECT user_id FROM task_cc WHERE task_id = ?",
            [taskId]
          );
          existingCcIds = Array.isArray(existingCcRows)
            ? existingCcRows
                .map(row => parseInt(row.user_id, 10))
                .filter(id => !Number.isNaN(id) && id > 0)
            : [];
        } catch (err) {
          logger.warn(`Failed to load existing CCs for task ${taskId}: ${err.message}`);
        }

        const ccSet = new Set(existingCcIds);

        const assigneeManagerId = assigneeRecord?.manager_id;
        if (
          assigneeManagerId &&
          assigneeManagerId > 0 &&
          assigneeManagerId !== targetEmployeeId &&
          assigneeManagerId !== assignedByUserId
        ) {
          ccSet.add(assigneeManagerId);
        }

        const assignerManagerId = assignerRecord?.manager_id;
        if (
          assignerManagerId &&
          assignerManagerId > 0 &&
          assignerManagerId !== targetEmployeeId &&
          assignerManagerId !== assignedByUserId
        ) {
          ccSet.add(assignerManagerId);
        }

        const ccIdsToInsert = Array.from(ccSet).filter(
          id => !existingCcIds.includes(id)
        );

        if (ccIdsToInsert.length > 0) {
          try {
            await this.addCcUsers(
              taskId,
              ccIdsToInsert,
              assignedByUserId || creatorId || null
            );
          } catch (err) {
            logger.warn(`Failed to add auto CCs on reassignment for task ${taskId}: ${err.message}`);
          }
        }
      }
      return true;
    } catch (error) {
      logger.error(`Error updating task assignee: ${error.message}`);
      throw error;
    }
  }

  static async updateTaskFields(taskId, fields) {
    try {
      const allowed = [
        'description',
        'status',
        'due_date',
        'priority',
        'project_id',
        'image_path',
        'image_thumbnail_path',
        'task_order',
        // completion fields (saved when employee submits completion for approval)
        'completion_reply',
        'completion_image_path',
        'completion_image_thumbnail_path'
      ];
      const sets = [];
      const params = [];

      // Normalize incoming values to avoid MySQL errors (e.g., due_date='')
      const normalized = { ...fields };

      if (Object.prototype.hasOwnProperty.call(normalized, 'due_date')) {
        // Convert to MySQL DATETIME format or NULL
        normalized.due_date = convertToMySQLDatetime(normalized.due_date);
      }
      if (Object.prototype.hasOwnProperty.call(normalized, 'project_id')) {
        const v = normalized.project_id;
        normalized.project_id = (v === '' || v === undefined) ? null : v;
      }
      if (Object.prototype.hasOwnProperty.call(normalized, 'priority')) {
        const v = normalized.priority;
        normalized.priority = (v === '' || v === undefined) ? null : v;
      }

      for (const key of allowed) {
        if (Object.prototype.hasOwnProperty.call(normalized, key)) {
          sets.push(`${key} = ?`);
          params.push(normalized[key]);
        }
      }
      if (sets.length === 0) return false;
      const sql = `UPDATE tasks SET ${sets.join(', ')}, updated_at = NOW() WHERE id = ?`;
      params.push(taskId);
      const result = await query(sql, params);
      return result && (result.affectedRows > 0 || result.changedRows > 0);
    } catch (error) {
      logger.error(`Error updating task fields: ${error.message}`);
      throw error;
    }
  }

  static async clearTaskImage(taskId) {
    try {
      await query(
        `UPDATE tasks 
         SET image_path = NULL, image_thumbnail_path = NULL, image_uploaded_at = NULL, updated_at = NOW()
         WHERE id = ?`,
        [taskId]
      );
      return true;
    } catch (error) {
      logger.error(`Error clearing task image: ${error.message}`);
      throw error;
    }
  }

  static async getTaskWithManagerInfo(taskId) {
    try {
      const queryStr = `
        SELECT 
          t.*,
          e.telegram_id AS employee_telegram_id,
          e.first_name AS employee_first_name,
          e.last_name AS employee_last_name,
          e.username AS employee_username,
          e.profile_image AS employee_profile_image,
          m.telegram_id AS manager_telegram_id,
          m.first_name AS manager_first_name,
          m.last_name AS manager_last_name,
          m.profile_image AS manager_profile_image
        FROM tasks t
        JOIN users e ON t.employee_id = e.id
        LEFT JOIN users m ON e.manager_id = m.id
        WHERE t.id = ?
      `;

      const tasks = await query(queryStr, [taskId]);
      
      if (tasks.length === 0) {
        logger.warn(`No task found with ID: ${taskId}`);
        return null;
      }

      // Format the result
      const task = tasks[0];
      task.employee_name = `${task.employee_first_name || ''} ${task.employee_last_name || ''}`.trim() || task.employee_username;
      task.manager_name = `${task.manager_first_name || ''} ${task.manager_last_name || ''}`.trim();

      // Log for debugging
      logger.debug(`Task data retrieved: ${JSON.stringify(task, null, 2)}`);
      
      return task;
    } catch (error) {
      logger.error(`Error in getTaskWithManagerInfo: ${error.message}`);
      throw error;
    }
  }
// Get pending approval tasks
  static async getTasksAwaitingApproval() {
    return await query(
        `SELECT t.id, t.description, t.due_date, t.status, t.employee_id, t.creator_user_id,
            CASE 
              WHEN u.first_name IS NOT NULL AND u.last_name IS NOT NULL THEN CONCAT(u.first_name, ' ', u.last_name)
              WHEN u.first_name IS NOT NULL THEN u.first_name
              WHEN u.last_name IS NOT NULL THEN u.last_name
              WHEN u.username IS NOT NULL THEN u.username
              ELSE CONCAT('Employee ', t.employee_id)
            END AS employee_name, 
            u.telegram_id AS employee_telegram_id,
            u.profile_image AS employee_profile_image
     FROM tasks t
     JOIN users u ON t.employee_id = u.id
     WHERE t.status = 'pending_approval'
     ORDER BY t.id DESC`
    );
  }

  // Update getTaskWithManagerInfo to include project information
  static async getTaskWithManagerInfo(taskId) {
    logger.debug(`Getting task with manager info for task ID: ${taskId}`);
    
    try {
      const tasks = await query(
        `SELECT t.id, t.description, t.due_date, t.status, t.employee_id, t.project_id,
            t.creator_user_id, t.is_external_assignee,
            t.completion_reply, t.completion_image_path, t.completion_image_thumbnail_path,
            u.first_name AS employee_name, u.telegram_id AS employee_telegram_id,
            u.profile_image AS employee_profile_image,
            a.first_name AS assigned_by_name, a.telegram_id AS manager_telegram_id,
            a.profile_image AS assigned_by_profile_image,
            p.name AS project_name
        FROM tasks t
        JOIN users u ON t.employee_id = u.id
        JOIN users a ON t.assigned_by = a.id
        LEFT JOIN projects p ON t.project_id = p.id
        WHERE t.id = ?
        LIMIT 1`,
        [taskId]
      );
  
      if (tasks.length === 0) {
        logger.warn(`No task found with ID: ${taskId}`);
        return null;
      }
      
      // Log the result for debugging
      logger.debug(`Task data retrieved: ${JSON.stringify(tasks[0], null, 2)}`);
      
      // Specific check for employee telegram ID
      if (!tasks[0].employee_telegram_id) {
        logger.warn(`Task ${taskId} has no employee_telegram_id despite having employee_id: ${tasks[0].employee_id}`);
      }
      
      return tasks[0];
    } catch (error) {
      logger.error(`Error in getTaskWithManagerInfo: ${error.message}`);
      throw error;
    }
  }

  static async getAllTasks(filter = {}) {
    try {
      let queryStr = `
      SELECT 
        t.*,
        u.username AS employee_username,
        u.first_name AS employee_first_name,
        u.last_name AS employee_last_name,
        u.manager_id AS employee_manager_id,
        u.profile_image AS employee_profile_image,
        CASE 
          WHEN u.first_name IS NOT NULL AND u.last_name IS NOT NULL THEN CONCAT(u.first_name, ' ', u.last_name)
          WHEN u.first_name IS NOT NULL AND (u.last_name IS NULL OR u.last_name = '') THEN u.first_name
          WHEN u.username IS NOT NULL THEN u.username
          ELSE CONCAT('Employee ', t.employee_id)
        END AS employee_name,
        p.name AS project_name,
        creator.username AS creator_username,
        creator.first_name AS creator_first_name,
        creator.last_name AS creator_last_name,
        creator.profile_image AS creator_profile_image,
        CASE 
          WHEN creator.first_name IS NOT NULL AND creator.last_name IS NOT NULL THEN CONCAT(creator.first_name, ' ', creator.last_name)
          WHEN creator.first_name IS NOT NULL AND (creator.last_name IS NULL OR creator.last_name = '') THEN creator.first_name
          WHEN creator.username IS NOT NULL THEN creator.username
          ELSE NULL
        END AS creator_name
      FROM tasks t
      LEFT JOIN users u ON t.employee_id = u.id
      LEFT JOIN projects p ON t.project_id = p.id
      LEFT JOIN users creator ON t.assigned_by = creator.id
      WHERE 1=1 AND (u.status = 'active' OR u.status IS NULL OR t.employee_id = 0)
    `;

      const params = [];

      if (filter.status) {
        // When filtering by 'pending', explicitly exclude 'pending_approval' tasks
        if (filter.status === 'pending') {
          queryStr += " AND t.status = ? AND t.status <> 'pending_approval'";
          params.push(filter.status);
        } else {
          queryStr += " AND t.status = ?";
          params.push(filter.status);
        }
      }

      if (filter.employeeId) {
        // Show tasks assigned TO the employee OR tasks created BY the employee
        // This allows employees to see tasks they assigned to their manager in the team member tab
        // When excludeOthers = false (unified scope), this includes both team and non-team tasks
        queryStr += " AND (t.employee_id = ? OR t.assigned_by = ?)";
        params.push(filter.employeeId, filter.employeeId);
      }

      if (filter.managerId) {
        // When viewing team scope (excludeOthers = true), only show:
        // 1. Tasks for employees under this manager (u.manager_id = ? AND is_external_assignee = 0)
        // 2. Tasks assigned TO the manager (t.employee_id = ?)
        // 3. Tasks created BY the manager (t.assigned_by = ? AND is_external_assignee = 0)
        // When viewing unified scope (excludeOthers = false), show:
        // 1. Tasks for employees under this manager (u.manager_id = ?) - both internal and external
        // 2. Tasks assigned TO the manager (t.employee_id = ?) - both internal and external
        // 3. Tasks created BY the manager (t.assigned_by = ?) - both internal and external
        if (filter.excludeOthers) {
          queryStr += ` AND (
            (u.manager_id = ? AND t.is_external_assignee = 0) OR 
            t.employee_id = ? OR 
            (t.assigned_by = ? AND t.is_external_assignee = 0)
          )`;
          params.push(filter.managerId, filter.managerId, filter.managerId);
        } else {
          // Unified scope: include all tasks where manager is involved
          queryStr += ` AND (
            u.manager_id = ? OR 
            t.employee_id = ? OR 
            t.assigned_by = ?
          )`;
          params.push(filter.managerId, filter.managerId, filter.managerId);
        }
        
        // Debug log for SQL query (only for specific user)
        if (filter.managerId === 1) { // User 1344633224 has id 1
          logger.info(`SQL Query for managerId ${filter.managerId}: ${queryStr}`);
          logger.info(`SQL Params: ${JSON.stringify(params)}`);
        }
      }

      if (filter.excludeOthers && filter.managerId) {
        // Additional safety filter: ensure assignees are team members
        // This provides double-protection against showing non-team member tasks
        queryStr += " AND (t.is_external_assignee = 0 OR t.employee_id = ?)";
        params.push(filter.managerId);
      }

      // Exclude external tasks for employees when viewing team scope
      if (filter.excludeOthers && filter.employeeId && !filter.managerId) {
        queryStr += " AND t.is_external_assignee = 0";
      }

      // Handle includeExternalForUser filter for unified scope
      // This ensures we include external tasks where the user is assignee or creator
      if (filter.includeExternalForUser) {
        // Already handled by the managerId/employeeId filters above when excludeOthers = false
        // This filter is mainly for documentation/clarity
      }

      if (filter.ccUserId) {
        // Show only tasks where the user is CC'd AND assignee is internal (team member)
        // External CC'd tasks should appear in Non-Team Member tab instead
        queryStr += ` AND EXISTS (
          SELECT 1 FROM task_cc tc 
          WHERE tc.task_id = t.id AND tc.user_id = ?
        ) AND t.is_external_assignee = 0`;
        params.push(filter.ccUserId);
      }

      if (filter.nonTeamUserId) {
        queryStr += ` AND (
          (t.creator_user_id = ? AND t.is_external_assignee = 1) OR
          (t.assignee_user_id = ? AND t.is_external_assignee = 1) OR
          (EXISTS (
            SELECT 1 FROM task_cc tc 
            WHERE tc.task_id = t.id AND tc.user_id = ?
          ) AND t.is_external_assignee = 1)
        )`;
        params.push(filter.nonTeamUserId, filter.nonTeamUserId, filter.nonTeamUserId);
      }

      if (filter.creatorId) {
        queryStr += " AND t.creator_user_id = ?";
        params.push(filter.creatorId);
      }

      if (filter.externalOnly) {
        queryStr += " AND t.is_external_assignee = 1";
      }

      if (filter.hasProject) {
        queryStr += " AND t.project_id IS NOT NULL";
      }

      queryStr += " ORDER BY t.employee_id, t.task_order ASC, t.id DESC";

      // OPTIMIZATION: Add pagination support for large datasets
      if (filter.limit) {
        queryStr += " LIMIT ?";
        params.push(parseInt(filter.limit, 10));
      }
      
      if (filter.offset) {
        queryStr += " OFFSET ?";
        params.push(parseInt(filter.offset, 10));
      }

      const tasks = await query(queryStr, params);
      
      // Fetch images for all tasks (multiple images support) - only task images, not completion images
      if (tasks.length > 0) {
        try {
          const TaskImageModel = require('./taskImageModel');
          const taskIds = tasks.map(t => t.id);
          const imagesByTask = await TaskImageModel.getByTaskIds(taskIds, 'task');
          
          // Attach images to each task (only task images, not completion images)
          tasks.forEach(task => {
            task.images = imagesByTask[task.id] || [];
            // For backward compatibility, set imagePath/thumbnailPath from first image if exists
            if (task.images.length > 0 && !task.image_path) {
              task.image_path = task.images[0].image_path;
              task.image_thumbnail_path = task.images[0].thumbnail_path;
            }
          });
          
          // Also fetch completion images separately
          const completionImagesByTask = await TaskImageModel.getByTaskIds(taskIds, 'completion');
          tasks.forEach(task => {
            task.completion_images = completionImagesByTask[task.id] || [];
          });
        } catch (imageError) {
          logger.error("Error fetching images for tasks:", imageError);
          // Don't fail, just set empty arrays
          tasks.forEach(task => {
            task.images = [];
            task.completion_images = [];
          });
        }
      }
      
      return tasks;
    } catch (error) {
      logger.error("Error retrieving all tasks:", error);
      throw error;
    }
  }

  // OPTIMIZATION: New method to count total tasks (for pagination)
  static async getTaskCount(filter = {}) {
    try {
      let queryStr = `
        SELECT COUNT(*) as count
        FROM tasks t
        LEFT JOIN users u ON t.employee_id = u.id
        WHERE 1=1 AND (u.status = 'active' OR u.status IS NULL OR t.employee_id = 0)
      `;

      const params = [];

      if (filter.status) {
        // When filtering by 'pending', explicitly exclude 'pending_approval' tasks
        if (filter.status === 'pending') {
          queryStr += " AND t.status = ? AND t.status <> 'pending_approval'";
          params.push(filter.status);
        } else {
          queryStr += " AND t.status = ?";
          params.push(filter.status);
        }
      }

      if (filter.employeeId) {
        queryStr += " AND (t.employee_id = ? OR t.assigned_by = ?)";
        params.push(filter.employeeId, filter.employeeId);
      }

      if (filter.managerId) {
        queryStr += ` AND (
          u.manager_id = ? OR 
          t.employee_id = ? OR 
          t.assigned_by = ?
        )`;
        params.push(filter.managerId, filter.managerId, filter.managerId);
      }

      if (filter.excludeOthers && filter.managerId) {
        queryStr += " AND (t.is_external_assignee = 0 OR u.manager_id = ?)";
        params.push(filter.managerId);
      }

      // Exclude external tasks for employees when viewing team scope
      if (filter.excludeOthers && filter.employeeId && !filter.managerId) {
        queryStr += " AND t.is_external_assignee = 0";
      }

      if (filter.hasProject) {
        queryStr += " AND t.project_id IS NOT NULL";
      }

      const result = await query(queryStr, params);
      return result[0]?.count || 0;
    } catch (error) {
      logger.error("Error counting tasks:", error);
      return 0;
    }
  }

  /**
   * High-performance search for tasks
   * Optimized for 1M+ records with full-text search
   * 
   * @param {Object} searchParams - Search parameters
   * @param {string} searchParams.query - Search text (searches description, assignee, project, creator)
   * @param {string} searchParams.status - Filter by status (optional)
   * @param {number} searchParams.managerId - Filter by manager (optional)
   * @param {number} searchParams.employeeId - Filter by employee (optional)
   * @param {string} searchParams.scope - 'team', 'unified', 'cc' (optional)
   * @param {number} searchParams.limit - Max results (default: 100, max: 500)
   * @param {number} searchParams.offset - Pagination offset (default: 0)
   * @returns {Array} - Array of matching tasks
   */
  static async searchTasks(searchParams = {}) {
    try {
      const {
        query: searchQuery = '',  // Renamed to avoid shadowing the imported query function
        status = null,
        managerId = null,
        employeeId = null,
        scope = 'unified',
        limit = 100,
        offset = 0
      } = searchParams;

      // Enforce maximum limit to prevent performance issues
      const safeLimit = Math.min(parseInt(limit, 10) || 100, 500);
      const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

      let queryStr = `
        SELECT 
          t.*,
          u.username AS employee_username,
          u.first_name AS employee_first_name,
          u.last_name AS employee_last_name,
          u.manager_id AS employee_manager_id,
          u.profile_image AS employee_profile_image,
          CASE 
            WHEN u.first_name IS NOT NULL AND u.last_name IS NOT NULL THEN CONCAT(u.first_name, ' ', u.last_name)
            WHEN u.first_name IS NOT NULL AND (u.last_name IS NULL OR u.last_name = '') THEN u.first_name
            WHEN u.username IS NOT NULL THEN u.username
            ELSE CONCAT('Employee ', t.employee_id)
          END AS employee_name,
          p.name AS project_name,
          creator.username AS creator_username,
          creator.first_name AS creator_first_name,
          creator.last_name AS creator_last_name,
          creator.profile_image AS creator_profile_image,
          CASE 
            WHEN creator.first_name IS NOT NULL AND creator.last_name IS NOT NULL THEN CONCAT(creator.first_name, ' ', creator.last_name)
            WHEN creator.first_name IS NOT NULL AND (creator.last_name IS NULL OR creator.last_name = '') THEN creator.first_name
            WHEN creator.username IS NOT NULL THEN creator.username
            ELSE NULL
          END AS creator_name
        FROM tasks t
        LEFT JOIN users u ON t.employee_id = u.id
        LEFT JOIN projects p ON t.project_id = p.id
        LEFT JOIN users creator ON t.assigned_by = creator.id
        WHERE 1=1 
          AND (u.status = 'active' OR u.status IS NULL OR t.employee_id = 0)
      `;

      const params = [];
      const searchTerm = searchQuery.trim();
      
      // Check if search term is a number (task ID search)
      const isTaskIdSearch = /^\d+$/.test(searchTerm);
      const taskIdValue = isTaskIdSearch ? parseInt(searchTerm, 10) : null;

      // Full-text search on description (FAST with FULLTEXT index)
      if (searchTerm && searchTerm.length > 0) {
        // Use FULLTEXT search for 3+ character queries (indexed, very fast)
        // For shorter queries, use LIKE (slower but works)
        if (searchTerm.length >= 3) {
          // Use FULLTEXT with boolean mode for better control
          queryStr += ` AND (
            ${isTaskIdSearch ? 't.id = ? OR ' : ''}
            MATCH(t.description) AGAINST(? IN BOOLEAN MODE)
            OR t.description LIKE ?
            OR (u.first_name LIKE ? OR u.last_name LIKE ? OR u.username LIKE ?)
            OR CONCAT(u.first_name, ' ', u.last_name) LIKE ?
            OR p.name LIKE ?
            OR (creator.first_name LIKE ? OR creator.last_name LIKE ? OR creator.username LIKE ?)
            OR CONCAT(creator.first_name, ' ', creator.last_name) LIKE ?
          )`;
          // Use +term* to require term and allow partial matching
          // Count: 1 (task ID if numeric) + 1 (MATCH) + 1 (description LIKE) + 3 (first_name, last_name, username) + 1 (CONCAT) + 1 (p.name) + 3 (creator first_name, last_name, username) + 1 (creator CONCAT) = 12 placeholders if task ID, 11 otherwise
          const ftQuery = `+${searchTerm}*`;
          const likePattern = `%${searchTerm}%`;
          if (isTaskIdSearch) {
            params.push(taskIdValue, ftQuery, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern);
          } else {
            params.push(ftQuery, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern);
          }
        } else {
          // For short queries (< 3 chars), use LIKE (slower but works)
          queryStr += ` AND (
            ${isTaskIdSearch ? 't.id = ? OR ' : ''}
            t.description LIKE ?
            OR (u.first_name LIKE ? OR u.last_name LIKE ? OR u.username LIKE ?)
            OR CONCAT(u.first_name, ' ', u.last_name) LIKE ?
            OR p.name LIKE ?
            OR (creator.first_name LIKE ? OR creator.last_name LIKE ? OR creator.username LIKE ?)
            OR CONCAT(creator.first_name, ' ', creator.last_name) LIKE ?
          )`;
          // Count: 1 (task ID if numeric) + 1 (description) + 3 (first_name, last_name, username) + 1 (CONCAT) + 1 (p.name) + 3 (creator first_name, last_name, username) + 1 (creator CONCAT) = 11 placeholders if task ID, 10 otherwise
          const likePattern = `%${searchTerm}%`;
          if (isTaskIdSearch) {
            params.push(taskIdValue, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern);
          } else {
            params.push(likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern);
          }
        }
      }

      // Status filter (uses index: idx_tasks_status)
      if (status) {
        if (status === 'pending') {
          queryStr += " AND t.status = ? AND t.status <> 'pending_approval'";
          params.push(status);
        } else {
          queryStr += " AND t.status = ?";
          params.push(status);
        }
      }

      // Manager filter (uses index: idx_tasks_composite_main)
      if (managerId) {
        const managerIdInt = parseInt(managerId, 10);
        if (isNaN(managerIdInt)) {
          throw new Error(`Invalid managerId: ${managerId}`);
        }
        const excludeOthers = scope === 'team';
        if (excludeOthers) {
          queryStr += ` AND (
            (u.manager_id = ? AND t.is_external_assignee = 0) OR 
            t.employee_id = ? OR 
            (t.assigned_by = ? AND t.is_external_assignee = 0)
          )`;
          params.push(managerIdInt, managerIdInt, managerIdInt);
        } else {
          queryStr += ` AND (
            u.manager_id = ? OR 
            t.employee_id = ? OR 
            t.assigned_by = ?
          )`;
          params.push(managerIdInt, managerIdInt, managerIdInt);
        }
      }

      // Employee filter
      if (employeeId) {
        const employeeIdInt = parseInt(employeeId, 10);
        if (isNaN(employeeIdInt)) {
          throw new Error(`Invalid employeeId: ${employeeId}`);
        }
        queryStr += " AND (t.employee_id = ? OR t.assigned_by = ?)";
        params.push(employeeIdInt, employeeIdInt);
      }

      // Scope filters
      if (scope === 'team' && managerId) {
        const managerIdInt = parseInt(managerId, 10);
        if (isNaN(managerIdInt)) {
          throw new Error(`Invalid managerId for scope filter: ${managerId}`);
        }
        queryStr += " AND (t.is_external_assignee = 0 OR t.employee_id = ?)";
        params.push(managerIdInt);
      }

      if (scope === 'cc' && managerId) {
        const managerIdInt = parseInt(managerId, 10);
        if (isNaN(managerIdInt)) {
          throw new Error(`Invalid managerId for CC scope: ${managerId}`);
        }
        queryStr += ` AND EXISTS (
          SELECT 1 FROM task_cc tc 
          WHERE tc.task_id = t.id AND tc.user_id = ?
        ) AND t.is_external_assignee = 0`;
        params.push(managerIdInt);
      }

      // Order by relevance (if searching) or by date
      if (searchTerm && searchTerm.length >= 3) {
        // Order by FULLTEXT relevance score (most relevant first)
        // Note: We must use the literal value here, not a parameter, because MySQL doesn't allow
        // reusing the same parameter in both WHERE and ORDER BY for MATCH
        const orderByFtQuery = `+${searchTerm}*`;
        // Escape single quotes in the search term for SQL safety
        const escapedFtQuery = orderByFtQuery.replace(/'/g, "''");
        queryStr += ` ORDER BY 
          MATCH(t.description) AGAINST('${escapedFtQuery}' IN BOOLEAN MODE) DESC,
          t.created_at DESC`;
        // Don't push a parameter here - we're using the literal value
      } else {
        // Default ordering
        queryStr += " ORDER BY t.employee_id, t.task_order ASC, t.id DESC";
      }

      // Pagination (CRITICAL for performance)
      queryStr += " LIMIT ? OFFSET ?";
      // Ensure limit and offset are integers
      const limitInt = parseInt(safeLimit, 10);
      const offsetInt = parseInt(safeOffset, 10);
      if (isNaN(limitInt) || isNaN(offsetInt)) {
        throw new Error(`Invalid limit or offset: limit=${safeLimit}, offset=${safeOffset}`);
      }
      params.push(limitInt, offsetInt);

      // Validate parameter count matches placeholders
      const placeholderCount = (queryStr.match(/\?/g) || []).length;
      if (placeholderCount !== params.length) {
        logger.error(`Parameter mismatch in searchTasks: ${placeholderCount} placeholders but ${params.length} parameters`);
        logger.error(`Query: ${queryStr.substring(0, 500)}...`);
        throw new Error(`Parameter count mismatch: ${placeholderCount} placeholders but ${params.length} parameters`);
      }

      const tasks = await query(queryStr, params);
      return tasks;
    } catch (error) {
      logger.error("Error searching tasks:", error);
      throw error;
    }
  }

  /**
   * Get total count of tasks matching search criteria (for pagination)
   * Uses the same filters as searchTasks but without LIMIT/OFFSET
   */
  static async searchTasksCount(searchParams = {}) {
    try {
      const {
        query: searchQuery = '',
        status = null,
        managerId = null,
        employeeId = null,
        scope = 'unified'
      } = searchParams;

      let queryStr = `
        SELECT COUNT(DISTINCT t.id) as total
        FROM tasks t
        LEFT JOIN users u ON t.employee_id = u.id
        LEFT JOIN projects p ON t.project_id = p.id
        LEFT JOIN users creator ON t.assigned_by = creator.id
        WHERE 1=1 
          AND (u.status = 'active' OR u.status IS NULL OR t.employee_id = 0)
      `;

      const params = [];
      const searchTerm = searchQuery.trim();
      
      // Check if search term is a number (task ID search)
      const isTaskIdSearch = /^\d+$/.test(searchTerm);
      const taskIdValue = isTaskIdSearch ? parseInt(searchTerm, 10) : null;

      // Full-text search on description (same logic as searchTasks)
      if (searchTerm && searchTerm.length > 0) {
        if (searchTerm.length >= 3) {
          queryStr += ` AND (
            ${isTaskIdSearch ? 't.id = ? OR ' : ''}
            MATCH(t.description) AGAINST(? IN BOOLEAN MODE)
            OR t.description LIKE ?
            OR (u.first_name LIKE ? OR u.last_name LIKE ? OR u.username LIKE ?)
            OR CONCAT(u.first_name, ' ', u.last_name) LIKE ?
            OR p.name LIKE ?
            OR (creator.first_name LIKE ? OR creator.last_name LIKE ? OR creator.username LIKE ?)
            OR CONCAT(creator.first_name, ' ', creator.last_name) LIKE ?
          )`;
          const ftQuery = `+${searchTerm}*`;
          const likePattern = `%${searchTerm}%`;
          if (isTaskIdSearch) {
            params.push(taskIdValue, ftQuery, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern);
          } else {
            params.push(ftQuery, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern);
          }
        } else {
          queryStr += ` AND (
            ${isTaskIdSearch ? 't.id = ? OR ' : ''}
            t.description LIKE ?
            OR (u.first_name LIKE ? OR u.last_name LIKE ? OR u.username LIKE ?)
            OR CONCAT(u.first_name, ' ', u.last_name) LIKE ?
            OR p.name LIKE ?
            OR (creator.first_name LIKE ? OR creator.last_name LIKE ? OR creator.username LIKE ?)
            OR CONCAT(creator.first_name, ' ', creator.last_name) LIKE ?
          )`;
          const likePattern = `%${searchTerm}%`;
          if (isTaskIdSearch) {
            params.push(taskIdValue, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern);
          } else {
            params.push(likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern, likePattern);
          }
        }
      }

      // Status filter
      if (status) {
        if (status === 'pending') {
          queryStr += " AND t.status = ? AND t.status <> 'pending_approval'";
          params.push(status);
        } else {
          queryStr += " AND t.status = ?";
          params.push(status);
        }
      }

      // Manager filter
      if (managerId) {
        const managerIdInt = parseInt(managerId, 10);
        if (isNaN(managerIdInt)) {
          throw new Error(`Invalid managerId: ${managerId}`);
        }
        const excludeOthers = scope === 'team';
        if (excludeOthers) {
          queryStr += ` AND (
            (u.manager_id = ? AND t.is_external_assignee = 0) OR 
            t.employee_id = ? OR 
            (t.assigned_by = ? AND t.is_external_assignee = 0)
          )`;
          params.push(managerIdInt, managerIdInt, managerIdInt);
        } else {
          queryStr += ` AND (
            u.manager_id = ? OR 
            t.employee_id = ? OR 
            t.assigned_by = ?
          )`;
          params.push(managerIdInt, managerIdInt, managerIdInt);
        }
      }

      // Employee filter
      if (employeeId) {
        const employeeIdInt = parseInt(employeeId, 10);
        if (isNaN(employeeIdInt)) {
          throw new Error(`Invalid employeeId: ${employeeId}`);
        }
        queryStr += " AND (t.employee_id = ? OR t.assigned_by = ?)";
        params.push(employeeIdInt, employeeIdInt);
      }

      // Scope filters
      if (scope === 'team' && managerId) {
        const managerIdInt = parseInt(managerId, 10);
        if (isNaN(managerIdInt)) {
          throw new Error(`Invalid managerId for scope filter: ${managerId}`);
        }
        queryStr += " AND (t.is_external_assignee = 0 OR t.employee_id = ?)";
        params.push(managerIdInt);
      }

      if (scope === 'cc' && managerId) {
        const managerIdInt = parseInt(managerId, 10);
        if (isNaN(managerIdInt)) {
          throw new Error(`Invalid managerId for CC scope: ${managerId}`);
        }
        queryStr += ` AND EXISTS (
          SELECT 1 FROM task_cc tc 
          WHERE tc.task_id = t.id AND tc.user_id = ?
        ) AND t.is_external_assignee = 0`;
        params.push(managerIdInt);
      }

      const result = await query(queryStr, params);
      return result[0]?.total || 0;
    } catch (error) {
      logger.error("Error counting search tasks:", error);
      throw error;
    }
  }

  static async getTasksUserCanApprove(user, options = {}) {
    try {
      if (!user || !user.id) {
        return [];
      }

      const statuses = Array.isArray(options.statuses) && options.statuses.length > 0
        ? options.statuses
        : ['pending_approval'];

      const statusPlaceholders = statuses.map(() => '?').join(',');
      const params = [...statuses];

      let sql = `
        SELECT 
          t.*,
          u.username AS employee_username,
          u.first_name AS employee_first_name,
          u.last_name AS employee_last_name,
          u.manager_id AS employee_manager_id,
          u.profile_image AS employee_profile_image,
          p.name AS project_name
        FROM tasks t
        LEFT JOIN users u ON t.employee_id = u.id
        LEFT JOIN projects p ON t.project_id = p.id
        WHERE t.status IN (${statusPlaceholders})
      `;

      if (options.excludeNoPerson) {
        sql += " AND (t.employee_id IS NULL OR t.employee_id <> 0)";
      }

      const conditions = [];

      const isAdmin = user.role === UserModel.ROLES.ADMIN;
      const isManager = user.role === UserModel.ROLES.MANAGER;

      if (!isAdmin) {
        conditions.push('t.creator_user_id = ?');
        params.push(user.id);

        if (isManager) {
          conditions.push('u.manager_id = ?');
          params.push(user.id);
        }
      }

      if (isAdmin) {
        // admins see everything; no additional condition needed
      } else if (conditions.length > 0) {
        sql += ` AND (${conditions.join(' OR ')})`;
      } else {
        // No valid approval criteria; return empty set quickly
        return [];
      }

      sql += ' ORDER BY t.updated_at DESC, t.id DESC';

      const tasks = await query(sql, params);

      return tasks.filter(task => {
        const isSelfAssigned = task.creator_user_id === user.id && task.employee_id === user.id;
        const hasManager = !!task.employee_manager_id;
        return !(isSelfAssigned && hasManager);
      });
    } catch (error) {
      logger.error('Error retrieving tasks for approval:', error);
      throw error;
    }
  }

  static async getTasksByProjectId(projectId) {
    try {
      const queryStr = `
        SELECT t.*
        FROM tasks t
        WHERE t.project_id = ?
        ORDER BY t.id DESC
      `;
      const tasks = await query(queryStr, [projectId]);
      return tasks || [];
    } catch (error) {
      logger.error("Error retrieving tasks by project:", error);
      throw error;
    }
  }
  static async getTaskById(taskId) {
    try {
      const queryStr = `
        SELECT 
          t.*,
          u.first_name AS employee_first_name, 
          u.last_name AS employee_last_name,
          u.username AS employee_username,
          u.telegram_id AS employee_telegram_id,
          u.profile_image AS employee_profile_image,
          CASE 
            WHEN u.first_name IS NOT NULL AND u.last_name IS NOT NULL THEN CONCAT(u.first_name, ' ', u.last_name)
            WHEN u.first_name IS NOT NULL AND (u.last_name IS NULL OR u.last_name = '') THEN u.first_name
            WHEN u.username IS NOT NULL THEN u.username
            ELSE CONCAT('Employee ', t.employee_id)
          END AS employee_name,
          a.first_name AS assigned_by_first_name,
          a.last_name AS assigned_by_last_name,
          a.username AS assigned_by_username,
          a.profile_image AS assigned_by_profile_image,
          CASE 
            WHEN a.first_name IS NOT NULL AND a.last_name IS NOT NULL THEN CONCAT(a.first_name, ' ', a.last_name)
            WHEN a.first_name IS NOT NULL AND (a.last_name IS NULL OR a.last_name = '') THEN a.first_name
            WHEN a.username IS NOT NULL THEN a.username
            ELSE NULL
          END AS assigned_by_name,
          creator.first_name AS creator_first_name,
          creator.last_name AS creator_last_name,
          creator.username AS creator_username,
          creator.profile_image AS creator_profile_image,
          CASE 
            WHEN creator.first_name IS NOT NULL AND creator.last_name IS NOT NULL THEN CONCAT(creator.first_name, ' ', creator.last_name)
            WHEN creator.first_name IS NOT NULL AND (creator.last_name IS NULL OR creator.last_name = '') THEN creator.first_name
            WHEN creator.username IS NOT NULL THEN creator.username
            ELSE NULL
          END AS creator_name,
          p.name AS project_name
        FROM tasks t
        LEFT JOIN users u ON t.employee_id = u.id
        LEFT JOIN users a ON t.assigned_by = a.id
        LEFT JOIN users creator ON t.creator_user_id = creator.id
        LEFT JOIN projects p ON t.project_id = p.id
        WHERE t.id = ?
        LIMIT 1
      `;
  
      const task = await query(queryStr, [taskId]);
      if (!task || task.length === 0) {
        return null;
      }

      const taskData = task[0];
      
      // Fetch images from task_images table (only task images, not completion images)
      try {
        const images = await TaskImageModel.getByTaskId(taskId, 'task');
        taskData.images = images;
        // For backward compatibility, set imagePath/thumbnailPath from first image if exists
        if (images.length > 0 && !taskData.image_path) {
          taskData.image_path = images[0].image_path;
          taskData.image_thumbnail_path = images[0].thumbnail_path;
        }
        
        // Also fetch completion images separately
        const completionImages = await TaskImageModel.getByTaskId(taskId, 'completion');
        taskData.completion_images = completionImages;
      } catch (imageError) {
        logger.error("Error fetching task images:", imageError);
        taskData.images = [];
        taskData.completion_images = [];
      }

      return taskData;
    } catch (error) {
      logger.error("Error getting task by ID:", error);
      throw error;
    }
  }
  static async getTaskWithManagerInfo(taskId) {
    try {
      const queryStr = `
        SELECT 
          t.*,
          e.telegram_id AS employee_telegram_id,
          e.first_name AS employee_first_name,
          e.last_name AS employee_last_name,
          e.username AS employee_username,
          e.profile_image AS employee_profile_image,
          m.telegram_id AS manager_telegram_id,
          m.first_name AS manager_first_name,
          m.last_name AS manager_last_name,
          m.profile_image AS manager_profile_image
        FROM tasks t
        JOIN users e ON t.employee_id = e.id
        LEFT JOIN users m ON e.manager_id = m.id
        WHERE t.id = ?
      `;

      const tasks = await query(queryStr, [taskId]);
      
      if (tasks.length === 0) {
        logger.warn(`No task found with ID: ${taskId}`);
        return null;
      }

      // Format the result
      const task = tasks[0];
      task.employee_name = `${task.employee_first_name || ''} ${task.employee_last_name || ''}`.trim() || task.employee_username;
      task.manager_name = `${task.manager_first_name || ''} ${task.manager_last_name || ''}`.trim();

      // Log for debugging
      logger.debug(`Task data retrieved: ${JSON.stringify(task, null, 2)}`);
      
      return task;
    } catch (error) {
      logger.error(`Error in getTaskWithManagerInfo: ${error.message}`);
      throw error;
    }
  }
  static async addTaskComment(taskId, comment, userId) {
    try {
      const queryStr = `
        INSERT INTO task_comments (task_id, comment, user_id, created_at)
        VALUES (?, ?, ?, NOW())
      `;
  
      await query(queryStr, [taskId, comment, userId]);
      return true;
    } catch (error) {
      logger.error("Error adding task comment:", error);
      throw error;
    }
  }
  static async updateTaskStatusAndApprover(taskId, status, approverId, completionReply = null, completionImagePath = null, completionImageThumbnailPath = null) {
    try {
      let dbStatus = status;
      
      // When rejecting a task, restore it to its previous state before approval
      if (status === 'rejected') {
        // Get the task to restore its status_before_approval
        const task = await this.getTaskById(taskId);
        
        if (task && task.status_before_approval) {
          // Restore to the exact status it had before submission
          dbStatus = task.status_before_approval;
        } else {
          // Fallback: If no status_before_approval is stored, determine based on due date
          if (task && task.due_date) {
            const dueDate = new Date(task.due_date);
            const now = new Date();
            dbStatus = now > dueDate ? 'overdue' : 'in_progress';
          } else {
            // No due date, default to in_progress
            dbStatus = 'in_progress';
          }
        }
      }
      
      const completedAt = status === 'completed' ? new Date() : null;
      const isActive = status === 'completed' ? 0 : 1;
      
      const queryStr = `
        UPDATE tasks 
        SET status = ?, status_before_approval = NULL, approved_by = ?, completed_at = ?, is_active = ?, completion_reply = ?, completion_image_path = ?, completion_image_thumbnail_path = ?, updated_at = NOW()
        WHERE id = ?
      `;
    
      const result = await query(queryStr, [dbStatus, approverId, completedAt, isActive, completionReply, completionImagePath, completionImageThumbnailPath, taskId]);
      return result;
    } catch (error) {
      logger.error("Error updating task status and approver:", error);
      throw error;
    }
  }

  /**
   * Update task completion submission (for employee submission)
   */
  static async updateTaskCompletionSubmission(taskId, completionReply, completionImagePath = null, completionImageThumbnailPath = null) {
    try {
      // Get current task to store its status before changing to pending_approval
      const currentTask = await this.getTaskById(taskId);
      
      const sql = `
        UPDATE tasks 
        SET status = 'pending_approval', 
            status_before_approval = ?,
            completion_reply = ?, 
            completion_image_path = ?, 
            completion_image_thumbnail_path = ?, 
            updated_at = NOW()
        WHERE id = ?
      `;
      
      await query(sql, [
        currentTask?.status || 'pending', // Store the current status
        completionReply, 
        completionImagePath, 
        completionImageThumbnailPath, 
        taskId
      ]);
      
      // Return the updated task
      return await this.getTaskById(taskId);
    } catch (error) {
      logger.error("Error updating task completion submission:", error);
      throw error;
    }
  }
static async getAllTasksLast30Days() {
  try {
    // Calculate date 30 days ago
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    // Format as YYYY-MM-DD HH:MM:SS for MySQL (or just date part is also fine)
    const formattedDate = thirtyDaysAgo.toISOString().slice(0, 19).replace('T', ' ');

    // Use CONCAT for MySQL string concatenation
    const sql = `
      SELECT 
        t.*,
        CONCAT(u.first_name, ' ', u.last_name) AS employee_name
      FROM 
        tasks t
      LEFT JOIN 
        users u ON t.employee_id = u.id
      WHERE 
        t.created_at >= ?
      ORDER BY 
        t.created_at DESC
    `;

    const rows = await query(sql, [formattedDate]);
    return rows;
  } catch (error) {
    logger.error("Error fetching tasks from last 30 days:", error);
    throw error;
  }
  }

  static async getTasksSince(date) {
    try {
      // Ensure date is formatted properly
      const formattedDate = new Date(date).toISOString().slice(0, 19).replace('T', ' ');

      const sql = `
        SELECT 
          t.*, 
          CONCAT(u.first_name, ' ', u.last_name) AS employee_name
        FROM 
          tasks t
        LEFT JOIN 
          users u ON t.employee_id = u.id
        WHERE 
          t.created_at >= ?
        ORDER BY 
          t.due_date ASC
      `;

      const rows = await query(sql, [formattedDate]);
      return rows;
    } catch (error) {
      logger.error("Error fetching tasks since date:", error);
      throw error;
    }
  }

  static async getEmployeeTasksSince(employeeId, date) {
    try {
      const formattedDate = new Date(date).toISOString().slice(0, 19).replace('T', ' ');

      const sql = `
        SELECT 
          t.*, 
          CONCAT(u.first_name, ' ', u.last_name) AS employee_name
        FROM 
          tasks t
        LEFT JOIN 
          users u ON t.employee_id = u.id
        WHERE 
          t.employee_id = ? AND t.created_at >= ?
        ORDER BY 
          t.due_date ASC
      `;

      const rows = await query(sql, [employeeId, formattedDate]);
      return rows;
    } catch (error) {
      logger.error("Error fetching employee tasks since date:", error);
      throw error;
    }
  }

  // CC (Carbon Copy) related methods
  static async addCcUsers(taskId, userIds, addedBy) {
    try {
      if (!userIds || userIds.length === 0) return;
      
      const values = userIds.map(userId => [taskId, userId, addedBy]);
      const placeholders = values.map(() => '(?, ?, ?)').join(', ');
      const flattened = values.flat();
      
      const sql = `INSERT IGNORE INTO task_cc (task_id, user_id, added_by) VALUES ${placeholders}`;
      await query(sql, flattened);
      
      return true;
    } catch (error) {
      logger.error("Error adding CC users:", error);
      throw error;
    }
  }

  static async getCcUsers(taskId) {
    try {
      const ccUsers = await query(
        `SELECT tc.user_id, u.first_name, u.last_name, u.username, u.telegram_id
         FROM task_cc tc
         JOIN users u ON tc.user_id = u.id
         WHERE tc.task_id = ?`,
        [taskId]
      );
      
      return ccUsers;
    } catch (error) {
      logger.error("Error getting CC users:", error);
      throw error;
    }
  }

  static async removeCcUser(taskId, userId) {
    try {
      const result = await query(
        `DELETE FROM task_cc WHERE task_id = ? AND user_id = ?`,
        [taskId, userId]
      );
      
      return result.affectedRows > 0;
    } catch (error) {
      logger.error("Error removing CC user:", error);
      throw error;
    }
  }

  static async updateTaskCc(taskId, ccUserIds, updatedBy) {
    try {
      // Remove existing CC users
      await query(`DELETE FROM task_cc WHERE task_id = ?`, [taskId]);
      
      // Add new CC users
      if (ccUserIds && ccUserIds.length > 0) {
        await this.addCcUsers(taskId, ccUserIds, updatedBy);
      }
      
      return true;
    } catch (error) {
      logger.error("Error updating task CC:", error);
      throw error;
    }
  }

  static async getTaskWithCcInfo(taskId) {
    try {
      const task = await this.getTaskById(taskId);
      if (!task) return null;
      
      const ccUsers = await this.getCcUsers(taskId);
      task.ccUsers = ccUsers;
      
      return task;
    } catch (error) {
      logger.error("Error getting task with CC info:", error);
      throw error;
    }
  }

  // Update task order for reordering
  static async updateTaskOrder(taskId, employeeId, order) {
    try {
      await query(
        "UPDATE tasks SET task_order = ? WHERE id = ? AND employee_id = ?",
        [order, taskId, employeeId]
      );
      return true;
    } catch (error) {
      logger.error("Error updating task order:", error);
      throw error;
    }
  }

  // Delete a task
  static async deleteTask(taskId) {
    try {
      // First delete related records (CC users, task steps, etc.)
      await query(`DELETE FROM task_cc WHERE task_id = ?`, [taskId]);
      await query(`DELETE FROM task_steps WHERE task_id = ?`, [taskId]);
      
      // Then delete the task itself
      const result = await query(`DELETE FROM tasks WHERE id = ?`, [taskId]);
      
      return result.affectedRows > 0;
    } catch (error) {
      logger.error("Error deleting task:", error);
      throw error;
    }
  }

  // Distribute task to multiple employees
  static async distributeTaskToEmployees(taskData, employeeIds, assignedBy) {
    try {
      if (!employeeIds || employeeIds.length === 0) {
        throw new Error('No employees specified for task distribution');
      }

      const createdTasks = [];
      const errors = [];

      for (const employeeId of employeeIds) {
        try {
          const employee = await query(
            "SELECT id, role, manager_id, first_name, username FROM users WHERE id = ? LIMIT 1",
            [employeeId]
          );

          if (!employee || employee.length === 0) {
            errors.push({ employeeId, error: 'Employee not found' });
            continue;
          }

          const employeeRecord = employee[0];
          const employeeName = employeeRecord.first_name || employeeRecord.username;

          // Create task for this employee
          const task = await this.createTask(
            employeeName,
            taskData.description,
            taskData.due_date,
            assignedBy,
            taskData.priority || null,
            taskData.project_id || null,
            taskData.cc_user_ids || [],
            taskData.imagePath || null,
            taskData.thumbnailPath || null,
            employeeId,
            assignedBy
          );

          createdTasks.push({
            taskId: task.id,
            employeeId: employeeId,
            employeeName: employeeName
          });
        } catch (error) {
          logger.error(`Error creating task for employee ${employeeId}:`, error);
          errors.push({ employeeId, error: error.message });
        }
      }

      return {
        success: true,
        createdTasks,
        totalCreated: createdTasks.length,
        totalRequested: employeeIds.length,
        errors: errors.length > 0 ? errors : null
      };
    } catch (error) {
      logger.error("Error distributing tasks:", error);
      throw error;
    }
  }
}

module.exports = TaskModel;
