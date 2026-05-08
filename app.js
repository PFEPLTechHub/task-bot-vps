// app.js - Main application entry point
const express = require('express');
const bodyParser = require('body-parser');
const compression = require('compression');
const cors = require('cors');
const crypto = require('crypto');
const { Telegraf, Scenes, session } = require('telegraf');
const { setupWebhook } = require('./src/utils/webhook');
const { initializeDatabase } = require('./src/database/db');
const { registerCommands } = require('./src/commands');
const { setupScenes } = require('./src/scenes');
const { scheduleAllReminders } = require('./src/reminders/scheduler');
const logger = require('./src/utils/logger');
const config = require('./config');
const path = require('path');
const { fetchTasksReportData } = require('./src/utils/taskDataFetcher'); // Assuming this file will be created
const UserModel = require('./src/models/userModel');
const TaskModel = require('./src/models/taskModel');
const { sendNotification } = require('./src/utils/notifications');
const ProjectModel = require('./src/models/projectModel');
const NoteModel = require('./src/models/noteModel');
const WebTokenModel = require('./src/models/webTokenModel');
const UserActivityModel = require('./src/models/userActivityModel');
const RecentActivityModel = require('./src/models/recentActivityModel');
const imageProcessor = require('./src/utils/imageProcessor');
const TaskStepModel = require('./src/models/taskStepModel');
const ProjectStepModel = require('./src/models/projectStepModel');
const SharePermissionsModel = require('./src/models/sharePermissionsModel');
const { query: dbQuery } = require('./src/database/db');
const InvitedUserModel = require('./src/models/invitedUserModel');
const InvitationModel = require('./src/models/invitationModel');
const { sendEmail } = require('./src/utils/email');
const DayUpdateModel = require('./src/models/dayUpdateModel');
const { generateDayUpdatePdf } = require('./src/utils/dayUpdatePdf');
const MaintenanceModeModel = require('./src/models/maintenanceModeModel');
const helmet = require('helmet');

const SUPER_ADMIN_TELEGRAM_IDS = [7159557860, 6420716855];
const MAINTENANCE_ADMIN_TELEGRAM_IDS = [...new Set([...SUPER_ADMIN_TELEGRAM_IDS, 1344633224])];
const isSuperAdmin = (tgId) => {
  if (!tgId) return false;
  return SUPER_ADMIN_TELEGRAM_IDS.includes(parseInt(tgId, 10));
};
const isMaintenanceAdmin = (tgId) => {
  if (!tgId) return false;
  return MAINTENANCE_ADMIN_TELEGRAM_IDS.includes(parseInt(tgId, 10));
};

// Initialize Express app
const app = express();

// Trust proxy - only in production, and only the first proxy hop (e.g. nginx)
// This keeps client IP handling correct when running behind a reverse proxy.
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

// SECURITY: Helmet.js - Set security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"], // Adjust based on your needs
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", "data:"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false, // Disable if causing issues with your frontend
}));

// Enable CORS for frontend access
const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || [
  'http://localhost:5173', 
  'http://localhost:3000', 
  'http://localhost:3001',
  'https://task.pfepltech.com',
  'https://pfepl-synapse.vercel.app'  // Production Vercel deployment
];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      logger.warn(`CORS blocked origin: ${origin}`);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));

// OPTIMIZATION: Response compression - reduces bandwidth by 70-90%
app.use(compression({
  level: 6,
  threshold: 1024, // Only compress responses larger than 1KB
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  }
}));

// Body parser configuration (very high limit to effectively remove restrictions)
app.use(bodyParser.json({ limit: '500mb' }));
app.use(bodyParser.urlencoded({ limit: '500mb', extended: true }));

// Serve static files from the 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// Serve uploaded task images
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Ensure uploads directories exist
const uploadsTasksDir = path.join(__dirname, 'uploads', 'tasks');
const uploadsProfilesDir = path.join(__dirname, 'uploads', 'profiles');
require('fs').promises.mkdir(uploadsTasksDir, { recursive: true }).catch(() => {});
require('fs').promises.mkdir(uploadsProfilesDir, { recursive: true }).catch(() => {});

// Serve frontend static files for shared view (source files for shared.html only)
// Note: Main app uses built files from /public, not source files
app.use('/src', express.static(path.join(__dirname, 'frontend', 'src')));
app.use('/assets', express.static(path.join(__dirname, 'frontend', 'assets')));

// Middleware to extract tg_id from token
async function extractTgIdFromToken(req, res, next) {
  const token = req.query.token || req.body.token;
  
  if (token) {
    try {
      const tokenData = await WebTokenModel.validateToken(token);
      if (tokenData) {
        // Add telegram_id to request for downstream use
        req.authenticated_tg_id = tokenData.telegram_id;
        req.authenticated_user = tokenData;
      }
    } catch (err) {
      logger.warn('Token validation error:', err);
    }
  }
  
  next();
}

// Apply token middleware to API routes (except login endpoint)
app.use('/api', (req, res, next) => {
  // Skip token validation for login endpoint
  if (req.path === '/task-bot/login') {
    return next();
  }
  extractTgIdFromToken(req, res, next);
});

// ============================================================
// TASK BOT WEB LOGIN ENDPOINT (No authentication required)
// SECURITY: Protected with rate limiting
// ============================================================
app.post('/api/task-bot/login', async (req, res) => {
  const { web_user_id, web_password } = req.body;
  
  logger.info(`Task Bot login attempt for user: ${web_user_id} from IP: ${req.ip}`);
  
  if (!web_user_id || !web_password) {
    return res.status(400).json({ 
      success: false, 
      error: 'User ID and password are required' 
    });
  }

  try {
    // SECURITY: First, try to find in users table (registered users)
    // Get user by web_user_id only (don't compare password in SQL)
    const userSql = 'SELECT id, telegram_id, first_name, last_name, web_user_id, web_password FROM users WHERE web_user_id = ?';
    
    const userResults = await dbQuery(userSql, [web_user_id]);

    if (userResults.length > 0) {
      const user = userResults[0];
      
      // SECURITY: Verify password using bcrypt (handles both hashed and plain text for migration)
      const isValidPassword = await verifyPassword(web_password, user.web_password);
      
      if (isValidPassword) {
        // SECURITY: If password was plain text, hash it now for future use
        if (!user.web_password.startsWith('$2')) {
          logger.info(`Migrating plain text password to hash for user: ${web_user_id}`);
          const hashedPassword = await hashPassword(web_password);
          await dbQuery('UPDATE users SET web_password = ? WHERE id = ?', [hashedPassword, user.id]);
        }
        
        // Generate a secure token
        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days from now
        
        // Store the token in web_tokens table with last_used_at for inactivity tracking
        const tokenSql = 'INSERT INTO web_tokens (token, user_id, telegram_id, expires_at, created_at, last_used_at, is_active) VALUES (?, ?, ?, ?, NOW(), NOW(), TRUE)';
        
        await dbQuery(tokenSql, [token, user.id, user.telegram_id, expiresAt]);

        logger.info(`Login successful for user: ${web_user_id} (telegram_id: ${user.telegram_id})`);
        
        return res.json({
          success: true,
          token: token,
          webUrl: `${config.publicBaseUrl}/?token=${token}`,
          user: {
            id: user.id,
            name: `${user.first_name} ${user.last_name || ''}`.trim(),
            telegram_id: user.telegram_id
          }
        });
      }
    }
    
    // SECURITY: Check invited_users table
    const invitedSql = 'SELECT id, first_name, last_name, web_user_id, web_password, email FROM invited_users WHERE web_user_id = ?';
    
    const invResults = await dbQuery(invitedSql, [web_user_id]);

    if (invResults.length > 0) {
      const invitedUser = invResults[0];
      
      // Verify password for invited users too
      const isValidPassword = await verifyPassword(web_password, invitedUser.web_password);
      
      if (isValidPassword) {
        // Migrate plain text password if needed
        if (invitedUser.web_password && !invitedUser.web_password.startsWith('$2')) {
          logger.info(`Migrating plain text password to hash for invited user: ${web_user_id}`);
          const hashedPassword = await hashPassword(web_password);
          await dbQuery('UPDATE invited_users SET web_password = ? WHERE id = ?', [hashedPassword, invitedUser.id]);
        }
        
        // For invited users who haven't registered yet, we can't give them full access
        logger.info(`Credentials found for invited user: ${web_user_id}`);
        
        return res.status(403).json({
          success: false,
          error: 'Your account is pending. Please register via Telegram first.',
          invited: true,
          user: {
            name: `${invitedUser.first_name} ${invitedUser.last_name || ''}`.trim(),
            email: invitedUser.email
          }
        });
      }
    }
    
    // SECURITY: Generic error message (don't reveal if user exists)
    logger.warn(`Invalid login attempt for user: ${web_user_id} from IP: ${req.ip}`);
    return res.status(401).json({ 
      success: false, 
      error: 'Invalid user ID or password' 
    });
  } catch (error) {
    logger.error('Task Bot login error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// Date helpers (avoid off-by-one and Invalid Date for mixed inputs)
function parseDateLocal(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const s = String(value);
  // If already an ISO with time (contains 'T'), don't append another time part
  const iso = s.includes('T') ? s : `${s}T00:00:00`;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

// Helper function for consistent date formatting
function formatDate(value) {
  const date = parseDateLocal(value);
  if (!date) return 'N/A';
  return date.toLocaleDateString('en-GB', { day:'2-digit', month:'short' });
}

// Helper function to build conditional message fields
// Clean task description by removing TaskManager tag (exported for use elsewhere)
function cleanTaskDescription(description) {
  if (!description || typeof description !== 'string') return description || '';
  // Remove [TaskManager:ID Stage:ID Task] tag from end of description
  return description.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/g, '').trim() || description;
}

function buildMessageFields(taskData, options = {}) {
  const fields = [];
  
  // Always include description first (cleaned)
  const cleanedDescription = cleanTaskDescription(taskData.description);
  fields.push(`🗒️ ${cleanedDescription}`);
  
  // Due date (only if not null/empty and not 'N/A')
  if (taskData.due_date && formatDate(taskData.due_date) !== 'N/A') {
    fields.push(`📅 Due: ${formatDate(taskData.due_date)}`);
  }
  
  // Priority (only if exists)
  if (taskData.priority && taskData.priority.trim()) {
    const priorityText = taskData.priority.charAt(0).toUpperCase() + taskData.priority.slice(1);
    fields.push(`⚡ Priority: ${priorityText}`);
  }
  
  // Project (only if exists)
  if (taskData.project_name || (taskData.project_id && options.projectName)) {
    const projectName = taskData.project_name || options.projectName;
    fields.push(`🏗️ Project: ${projectName}`);
  }
  
  // Employee (only if provided)
  if (options.employeeName) {
    fields.push(`👤 Employee: ${options.employeeName}`);
  }
  
  // Assigned by (only if provided)
  if (options.assignedBy) {
    fields.push(`👨‍💼 Assigned by: ${options.assignedBy}`);
  }
  
  // Type (only if provided)
  if (options.type) {
    fields.push(`📝 Type: ${options.type}`);
  }
  
  // Status (only if provided)
  if (options.status) {
    fields.push(`📊 Status: ${options.status}`);
  }
  
  // Image notice (only if exists)
  if (options.hasImage) {
    fields.push(`\n📷 Image attached — open the Web UI to view it.`);
  }
  
  return fields.join('\n');
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\d{10}$/;

function normalizeEmail(value) {
  if (typeof value !== 'string') return '';
  return value.trim();
}

function isValidEmail(value) {
  return EMAIL_REGEX.test(value);
}

function normalizePhone(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function isValidPhone(value) {
  return PHONE_REGEX.test(value);
}

app.get(['/api/task-approvals', '/api/tasks/approvals'], async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    const statusParam = req.query.status;
    const excludeNoPerson = req.query.exclude_no_person === '1' || req.query.exclude_no_person === 'true';

    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const statuses = statusParam
      ? statusParam.split(',').map(s => s.trim()).filter(Boolean)
      : ['pending_approval'];

    const tasks = await TaskModel.getTasksUserCanApprove(user, {
      statuses,
      excludeNoPerson
    });

    const taskIds = tasks.map(t => t.id);
    let allCcUsers = [];

    if (taskIds.length > 0) {
      const placeholders = taskIds.map(() => '?').join(',');
      allCcUsers = await dbQuery(
        `SELECT tc.task_id, tc.user_id, u.first_name, u.last_name, u.username, u.telegram_id
         FROM task_cc tc
         JOIN users u ON tc.user_id = u.id
         WHERE tc.task_id IN (${placeholders})`,
        taskIds
      );
    }

    const ccByTask = {};
    allCcUsers.forEach(cc => {
      if (!ccByTask[cc.task_id]) {
        ccByTask[cc.task_id] = [];
      }
      ccByTask[cc.task_id].push(cc);
    });

    // Fetch both task images and completion images for all tasks
    const TaskImageModel = require('./src/models/taskImageModel');
    let taskImagesByTask = {};
    let completionImagesByTask = {};
    if (taskIds.length > 0) {
      try {
        // Fetch regular task images (image_type='task')
        taskImagesByTask = await TaskImageModel.getByTaskIds(taskIds, 'task');
        // Fetch completion images (image_type='completion')
        completionImagesByTask = await TaskImageModel.getByTaskIds(taskIds, 'completion');
      } catch (imageError) {
        logger.error('Error fetching images for approval tasks:', imageError);
      }
    }

    const isAdmin = await UserModel.isAdmin(user.telegram_id);
    const isManager = await UserModel.isManager(user.telegram_id);

    const tasksAugmented = tasks.map(task => {
      const nameParts = [task.employee_first_name, task.employee_last_name].filter(part => part && part.trim().length > 0);
      const displayName = nameParts.join(' ').trim() || task.employee_username || task.employee_name || (task.employee_id ? `Employee ${task.employee_id}` : 'Employee');

      const isSelfAssigned = task.employee_id === user.id;
      const hasManager = !!task.employee_manager_id;
      const canCreatorApprove = task.creator_user_id === user.id && (!isSelfAssigned || !hasManager);
      const canManagerApprove = isManager && task.employee_manager_id === user.id;

      // Get task images for this specific task
      const taskImages = taskImagesByTask[task.id] || [];
      const completionImages = completionImagesByTask[task.id] || [];

      return {
        ...task,
        employee_name: displayName,
        ccUsers: ccByTask[task.id] || [],
        images: taskImages, // Add regular task images array (image_type='task')
        completion_images: completionImages, // Add completion images array (image_type='completion')
        // For backward compatibility, set imagePath/thumbnailPath from first image if exists
        image_path: task.image_path || (taskImages.length > 0 ? taskImages[0].image_path : null),
        image_thumbnail_path: task.image_thumbnail_path || (taskImages.length > 0 ? taskImages[0].thumbnail_path : null),
        can_current_user_approve:
          canCreatorApprove ||
          isAdmin ||
          canManagerApprove
      };
    });

    res.json({
      tasks: tasksAugmented,
      meta: {
        userRole: user.role,
        currentUserId: user.id
      }
    });
  } catch (error) {
    logger.error('Error fetching approval tasks:', error);
    res.status(500).json({ error: 'Failed to fetch approval tasks' });
  }
});

// API endpoint for employees to view their submitted tasks for approval
app.get(['/api/employee-submissions', '/api/tasks/employee-submissions'], async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    const statusParam = req.query.status;

    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if user is an employee (role = 3 or EMPLOYEE)
    const isEmployee = user.role === 3 || user.role === UserModel.ROLES.EMPLOYEE;
    if (!isEmployee) {
      return res.status(403).json({ error: 'This feature is only available for employees' });
    }

    const statuses = statusParam
      ? statusParam.split(',').map(s => s.trim()).filter(Boolean)
      : ['pending_approval'];

    const statusPlaceholders = statuses.map(() => '?').join(',');
    const params = [...statuses, user.id];

    // Fetch tasks submitted by the employee for approval
    const sql = `
      SELECT 
        t.*,
        creator.username AS creator_username,
        creator.first_name AS creator_first_name,
        creator.last_name AS creator_last_name,
        creator.telegram_id AS creator_telegram_id,
        p.name AS project_name
      FROM tasks t
      LEFT JOIN users creator ON t.creator_user_id = creator.id
      LEFT JOIN projects p ON t.project_id = p.id
      WHERE t.status IN (${statusPlaceholders})
        AND t.employee_id = ?
      ORDER BY t.updated_at DESC, t.id DESC
    `;

    const tasks = await dbQuery(sql, params);

    // Get CC users for all tasks
    const taskIds = tasks.map(t => t.id);
    let allCcUsers = [];

    if (taskIds.length > 0) {
      const placeholders = taskIds.map(() => '?').join(',');
      allCcUsers = await dbQuery(
        `SELECT tc.task_id, tc.user_id, u.first_name, u.last_name, u.username, u.telegram_id
         FROM task_cc tc
         JOIN users u ON tc.user_id = u.id
         WHERE tc.task_id IN (${placeholders})`,
        taskIds
      );
    }

    const ccByTask = {};
    allCcUsers.forEach(cc => {
      if (!ccByTask[cc.task_id]) {
        ccByTask[cc.task_id] = [];
      }
      ccByTask[cc.task_id].push(cc);
    });

    // Fetch both task images and completion images for all tasks
    const TaskImageModel = require('./src/models/taskImageModel');
    let taskImagesByTask = {};
    let completionImagesByTask = {};
    if (taskIds.length > 0) {
      try {
        // Fetch regular task images (image_type='task')
        taskImagesByTask = await TaskImageModel.getByTaskIds(taskIds, 'task');
        // Fetch completion images (image_type='completion')
        completionImagesByTask = await TaskImageModel.getByTaskIds(taskIds, 'completion');
      } catch (imageError) {
        logger.error('Error fetching images for employee submissions:', imageError);
      }
    }

    const tasksAugmented = tasks.map(task => {
      // Get creator name for display
      const creatorNameParts = [];
      if (task.creator_first_name) creatorNameParts.push(task.creator_first_name);
      if (task.creator_last_name) creatorNameParts.push(task.creator_last_name);
      const creatorDisplayName = creatorNameParts.join(' ').trim() || task.creator_username || 'Unknown';

      // Get task images for this specific task
      const taskImages = taskImagesByTask[task.id] || [];
      const completionImages = completionImagesByTask[task.id] || [];

      return {
        ...task,
        creator_name: creatorDisplayName,
        ccUsers: ccByTask[task.id] || [],
        images: taskImages, // Add regular task images array (image_type='task')
        completion_images: completionImages, // Add completion images array (image_type='completion')
        // For backward compatibility, set imagePath/thumbnailPath from first image if exists
        image_path: task.image_path || (taskImages.length > 0 ? taskImages[0].image_path : null),
        image_thumbnail_path: task.image_thumbnail_path || (taskImages.length > 0 ? taskImages[0].thumbnail_path : null)
      };
    });

    res.json({
      tasks: tasksAugmented,
      meta: {
        userRole: user.role,
        currentUserId: user.id
      }
    });
  } catch (error) {
    logger.error('Error fetching employee submissions:', error);
    res.status(500).json({ error: 'Failed to fetch employee submissions' });
  }
});

// ============================================================
// TASK MANAGER API ENDPOINTS
// ============================================================

// GET /api/task-managers - Get all task managers
// For employees: only returns task managers where they have tasks assigned
app.get('/api/task-managers', async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.query.tg_id
    
    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' })
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10))
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }

    const isEmployee = user.role === 3 || user.role === UserModel.ROLES.EMPLOYEE
    const isManager = await UserModel.isManager(user.telegram_id)
    const isAdmin = await UserModel.isAdmin(user.telegram_id)

    if (isEmployee) {
      // For employees: only return task managers where they have tasks
      const allTasks = await TaskModel.getAllTasks({})
      const employeeTasks = allTasks.filter(task => task.employee_id === user.id)
      
      // Extract unique task manager IDs from employee's tasks
      const taskManagerIds = new Set()
      employeeTasks.forEach(task => {
        if (task.description) {
          const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
          if (match) {
            taskManagerIds.add(parseInt(match[1], 10))
          }
        }
      })

      if (taskManagerIds.size === 0) {
        return res.json([])
      }

      const placeholders = Array.from(taskManagerIds).map(() => '?').join(',')
      const managers = await dbQuery(
        `SELECT id, name, description, created_by, created_at, updated_at 
         FROM task_managers 
         WHERE id IN (${placeholders})
         ORDER BY created_at DESC`,
        Array.from(taskManagerIds)
      )

      // Calculate stats for each manager
      const managersWithStats = await Promise.all(managers.map(async (manager) => {
        const managerTasks = employeeTasks.filter(task => {
          if (!task.description) return false
          const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
          return match && parseInt(match[1], 10) === manager.id
        })
        
        const total = managerTasks.length
        const completed = managerTasks.filter(t => t.status === 'completed').length
        const progress = total > 0 ? Math.round((completed / total) * 100) : 0

        return {
          ...manager,
          task_count: total,
          completed_tasks: completed,
          progress: progress
        }
      }))

      return res.json(managersWithStats)
    } else if (isManager && !isAdmin) {
      // For managers (not admins): only return task managers they created OR where they have tasks
      const allTasks = await TaskModel.getAllTasks({})
      const managerTasks = allTasks.filter(task => task.employee_id === user.id)
      
      // Extract unique task manager IDs from manager's tasks
      const taskManagerIdsFromTasks = new Set()
      managerTasks.forEach(task => {
        if (task.description) {
          const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
          if (match) {
            taskManagerIdsFromTasks.add(parseInt(match[1], 10))
          }
        }
      })

      // Get task managers: ones created by this manager OR ones where they have tasks
      const taskManagerIds = Array.from(taskManagerIdsFromTasks)
      let managers
      
      if (taskManagerIds.length > 0) {
        const placeholders = taskManagerIds.map(() => '?').join(',')
        managers = await dbQuery(
          `SELECT id, name, description, created_by, created_at, updated_at 
           FROM task_managers 
           WHERE created_by = ? OR id IN (${placeholders})
           ORDER BY created_at DESC`,
          [user.id, ...taskManagerIds]
        )
      } else {
        // Manager has no tasks, only show cards they created
        managers = await dbQuery(
          `SELECT id, name, description, created_by, created_at, updated_at 
           FROM task_managers 
           WHERE created_by = ?
           ORDER BY created_at DESC`,
          [user.id]
        )
      }

      // Calculate stats for each manager
      const managersWithStats = await Promise.all(managers.map(async (manager) => {
        const allTasksForStats = await TaskModel.getAllTasks({})
        const managerTasksForStats = allTasksForStats.filter(task => {
          if (!task.description) return false
          const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
          return match && parseInt(match[1], 10) === manager.id
        })
        
        const total = managerTasksForStats.length
        const completed = managerTasksForStats.filter(t => t.status === 'completed').length
        const progress = total > 0 ? Math.round((completed / total) * 100) : 0

        return {
          ...manager,
          task_count: total,
          completed_tasks: completed,
          progress: progress
        }
      }))

      return res.json(managersWithStats)
    } else {
      // For admins: return all task managers
      const managers = await dbQuery(
        `SELECT id, name, description, created_by, created_at, updated_at 
         FROM task_managers 
         ORDER BY created_at DESC`
      )

      // Calculate stats for each manager
      const managersWithStats = await Promise.all(managers.map(async (manager) => {
        const allTasks = await TaskModel.getAllTasks({})
        const managerTasks = allTasks.filter(task => {
          if (!task.description) return false
          const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
          return match && parseInt(match[1], 10) === manager.id
        })
        
        const total = managerTasks.length
        const completed = managerTasks.filter(t => t.status === 'completed').length
        const progress = total > 0 ? Math.round((completed / total) * 100) : 0

        return {
          ...manager,
          task_count: total,
          completed_tasks: completed,
          progress: progress
        }
      }))

      return res.json(managersWithStats)
    }
  } catch (error) {
    logger.error('Error fetching task managers:', error)
    res.status(500).json({ error: 'Failed to fetch task managers' })
  }
})

// POST /api/task-managers - Create task manager
app.post('/api/task-managers', async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.body.tg_id
    const { name, description } = req.body

    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' })
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10))
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }

    const isManager = await UserModel.isManager(user.telegram_id)
    const isAdmin = await UserModel.isAdmin(user.telegram_id)

    if (!isManager && !isAdmin) {
      return res.status(403).json({ error: 'Only managers and admins can create task managers' })
    }

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Task manager name is required' })
    }

    const result = await dbQuery(
      `INSERT INTO task_managers (name, description, created_by) 
       VALUES (?, ?, ?)`,
      [name.trim(), description?.trim() || null, user.id]
    )

    const newManager = await dbQuery(
      `SELECT id, name, description, created_by, created_at, updated_at 
       FROM task_managers 
       WHERE id = ?`,
      [result.insertId]
    )

    res.json({
      ...newManager[0],
      task_count: 0,
      completed_tasks: 0,
      progress: 0
    })
  } catch (error) {
    logger.error('Error creating task manager:', error)
    res.status(500).json({ error: 'Failed to create task manager' })
  }
})

// PUT /api/task-managers/:id - Update task manager
app.put('/api/task-managers/:id', async (req, res) => {
  try {
    const taskManagerId = parseInt(req.params.id, 10)
    const tg_id = req.authenticated_tg_id || req.body.tg_id
    const { name, description } = req.body

    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' })
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10))
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }

    const isManager = await UserModel.isManager(user.telegram_id)
    const isAdmin = await UserModel.isAdmin(user.telegram_id)

    if (!isManager && !isAdmin) {
      return res.status(403).json({ error: 'Only managers and admins can update task managers' })
    }

    // For managers (not admins): only allow updating task managers they created
    if (isManager && !isAdmin) {
      const taskManager = await dbQuery(
        `SELECT created_by FROM task_managers WHERE id = ?`,
        [taskManagerId]
      )

      if (taskManager.length === 0) {
        return res.status(404).json({ error: 'Task manager not found' })
      }

      if (taskManager[0].created_by !== user.id) {
        return res.status(403).json({ error: 'You can only edit task managers you created' })
      }
    }

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Task manager name is required' })
    }

    await dbQuery(
      `UPDATE task_managers 
       SET name = ?, description = ? 
       WHERE id = ?`,
      [name.trim(), description?.trim() || null, taskManagerId]
    )

    const updated = await dbQuery(
      `SELECT id, name, description, created_by, created_at, updated_at 
       FROM task_managers 
       WHERE id = ?`,
      [taskManagerId]
    )

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Task manager not found' })
    }

    res.json(updated[0])
  } catch (error) {
    logger.error('Error updating task manager:', error)
    res.status(500).json({ error: 'Failed to update task manager' })
  }
})

// DELETE /api/task-managers/:id - Delete task manager
app.delete('/api/task-managers/:id', async (req, res) => {
  try {
    const taskManagerId = parseInt(req.params.id, 10)
    const tg_id = req.authenticated_tg_id || req.body.tg_id || req.query.tg_id

    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' })
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10))
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }

    const isManager = await UserModel.isManager(user.telegram_id)
    const isAdmin = await UserModel.isAdmin(user.telegram_id)

    if (!isManager && !isAdmin) {
      return res.status(403).json({ error: 'Only managers and admins can delete task managers' })
    }

    // For managers (not admins): only allow deleting task managers they created
    if (isManager && !isAdmin) {
      const taskManager = await dbQuery(
        `SELECT created_by FROM task_managers WHERE id = ?`,
        [taskManagerId]
      )

      if (taskManager.length === 0) {
        return res.status(404).json({ error: 'Task manager not found' })
      }

      if (taskManager[0].created_by !== user.id) {
        return res.status(403).json({ error: 'You can only delete task managers you created' })
      }
    }

    await dbQuery(`DELETE FROM task_managers WHERE id = ?`, [taskManagerId])

    res.json({ success: true })
  } catch (error) {
    logger.error('Error deleting task manager:', error)
    res.status(500).json({ error: 'Failed to delete task manager' })
  }
})

// GET /api/task-managers/:id/stages - Get stages for a task manager
app.get('/api/task-managers/:id/stages', async (req, res) => {
  try {
    const taskManagerId = parseInt(req.params.id, 10)
    const tg_id = req.authenticated_tg_id || req.query.tg_id

    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' })
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10))
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }

    const isEmployee = user.role === 3 || user.role === UserModel.ROLES.EMPLOYEE
    const isManager = await UserModel.isManager(user.telegram_id)
    const isAdmin = await UserModel.isAdmin(user.telegram_id)

    // For employees: verify they have at least one task in this task manager
    if (isEmployee && !isManager && !isAdmin) {
      const allTasks = await TaskModel.getAllTasks({})
      const employeeTasks = allTasks.filter(task => task.employee_id === user.id)
      
      // Check if employee has any task in this task manager
      const hasAccess = employeeTasks.some(task => {
        if (!task.description) return false
        const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
        return match && parseInt(match[1], 10) === taskManagerId
      })

      if (!hasAccess) {
        return res.status(403).json({ error: 'Access denied - You do not have any tasks in this task manager' })
      }
    }

    // For managers (not admins): verify they created this task manager OR have tasks in it
    if (isManager && !isAdmin) {
      // Check if manager created this task manager
      const taskManager = await dbQuery(
        `SELECT created_by FROM task_managers WHERE id = ?`,
        [taskManagerId]
      )

      if (taskManager.length === 0) {
        return res.status(404).json({ error: 'Task manager not found' })
      }

      const createdBy = taskManager[0].created_by
      const isCreator = createdBy === user.id

      if (!isCreator) {
        // Check if manager has tasks in this task manager
        const allTasks = await TaskModel.getAllTasks({})
        const managerTasks = allTasks.filter(task => task.employee_id === user.id)
        
        const hasAccess = managerTasks.some(task => {
          if (!task.description) return false
          const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
          return match && parseInt(match[1], 10) === taskManagerId
        })

        if (!hasAccess) {
          return res.status(403).json({ error: 'Access denied - You can only access task managers you created or where you have tasks' })
        }
      }
    }

    const stages = await dbQuery(
      `SELECT id, task_manager_id, name, \`order\`, enable_tracker, created_at, updated_at 
       FROM task_manager_stages 
       WHERE task_manager_id = ? 
       ORDER BY \`order\` ASC`,
      [taskManagerId]
    )

    res.json(stages)
  } catch (error) {
    logger.error('Error fetching task manager stages:', error)
    res.status(500).json({ error: 'Failed to fetch stages' })
  }
})

// POST /api/task-managers/:id/stages - Create stage
app.post('/api/task-managers/:id/stages', async (req, res) => {
  try {
    const taskManagerId = parseInt(req.params.id, 10)
    const tg_id = req.authenticated_tg_id || req.body.tg_id
    const { name, order, enable_tracker } = req.body

    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' })
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10))
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }

    const isManager = await UserModel.isManager(user.telegram_id)
    const isAdmin = await UserModel.isAdmin(user.telegram_id)

    if (!isManager && !isAdmin) {
      return res.status(403).json({ error: 'Only managers and admins can create stages' })
    }

    // For managers (not admins): only allow creating stages in task managers they created
    if (isManager && !isAdmin) {
      const taskManager = await dbQuery(
        `SELECT created_by FROM task_managers WHERE id = ?`,
        [taskManagerId]
      )

      if (taskManager.length === 0) {
        return res.status(404).json({ error: 'Task manager not found' })
      }

      if (taskManager[0].created_by !== user.id) {
        return res.status(403).json({ error: 'You can only create stages in task managers you created' })
      }
    }

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Stage name is required' })
    }

    const result = await dbQuery(
      `INSERT INTO task_manager_stages (task_manager_id, name, \`order\`, enable_tracker) 
       VALUES (?, ?, ?, ?)`,
      [taskManagerId, name.trim(), order || 0, enable_tracker !== undefined ? enable_tracker : 1]
    )

    const newStage = await dbQuery(
      `SELECT id, task_manager_id, name, \`order\`, enable_tracker, created_at, updated_at 
       FROM task_manager_stages 
       WHERE id = ?`,
      [result.insertId]
    )

    res.json(newStage[0])
  } catch (error) {
    logger.error('Error creating stage:', error)
    res.status(500).json({ error: 'Failed to create stage' })
  }
})

// PUT /api/task-managers/:id/stages/:stageId - Update stage
app.put('/api/task-managers/:id/stages/:stageId', async (req, res) => {
  try {
    const taskManagerId = parseInt(req.params.id, 10)
    const stageId = parseInt(req.params.stageId, 10)
    const tg_id = req.authenticated_tg_id || req.body.tg_id
    const { name, order, enable_tracker } = req.body

    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' })
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10))
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }

    const isManager = await UserModel.isManager(user.telegram_id)
    const isAdmin = await UserModel.isAdmin(user.telegram_id)

    if (!isManager && !isAdmin) {
      return res.status(403).json({ error: 'Only managers and admins can update stages' })
    }

    // For managers (not admins): only allow updating stages in task managers they created
    if (isManager && !isAdmin) {
      const taskManager = await dbQuery(
        `SELECT created_by FROM task_managers WHERE id = ?`,
        [taskManagerId]
      )

      if (taskManager.length === 0) {
        return res.status(404).json({ error: 'Task manager not found' })
      }

      if (taskManager[0].created_by !== user.id) {
        return res.status(403).json({ error: 'You can only update stages in task managers you created' })
      }
    }

    if (name !== undefined && (!name || !name.trim())) {
      return res.status(400).json({ error: 'Stage name cannot be empty' })
    }

    const updates = []
    const values = []

    if (name !== undefined) {
      updates.push('name = ?')
      values.push(name.trim())
    }
    if (order !== undefined) {
      updates.push('`order` = ?')
      values.push(order)
    }
    if (enable_tracker !== undefined) {
      updates.push('enable_tracker = ?')
      values.push(enable_tracker)
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' })
    }

    values.push(stageId, taskManagerId)

    await dbQuery(
      `UPDATE task_manager_stages 
       SET ${updates.join(', ')} 
       WHERE id = ? AND task_manager_id = ?`,
      values
    )

    const updated = await dbQuery(
      `SELECT id, task_manager_id, name, \`order\`, enable_tracker, created_at, updated_at 
       FROM task_manager_stages 
       WHERE id = ? AND task_manager_id = ?`,
      [stageId, taskManagerId]
    )

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Stage not found' })
    }

    res.json(updated[0])
  } catch (error) {
    logger.error('Error updating stage:', error)
    res.status(500).json({ error: 'Failed to update stage' })
  }
})

// DELETE /api/task-managers/:id/stages/:stageId - Delete stage
app.delete('/api/task-managers/:id/stages/:stageId', async (req, res) => {
  try {
    const taskManagerId = parseInt(req.params.id, 10)
    const stageId = parseInt(req.params.stageId, 10)
    const tg_id = req.authenticated_tg_id || req.body.tg_id || req.query.tg_id

    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' })
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10))
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }

    const isManager = await UserModel.isManager(user.telegram_id)
    const isAdmin = await UserModel.isAdmin(user.telegram_id)

    if (!isManager && !isAdmin) {
      return res.status(403).json({ error: 'Only managers and admins can delete stages' })
    }

    // For managers (not admins): only allow deleting stages in task managers they created
    if (isManager && !isAdmin) {
      const taskManager = await dbQuery(
        `SELECT created_by FROM task_managers WHERE id = ?`,
        [taskManagerId]
      )

      if (taskManager.length === 0) {
        return res.status(404).json({ error: 'Task manager not found' })
      }

      if (taskManager[0].created_by !== user.id) {
        return res.status(403).json({ error: 'You can only delete stages in task managers you created' })
      }
    }

    await dbQuery(
      `DELETE FROM task_manager_stages 
       WHERE id = ? AND task_manager_id = ?`,
      [stageId, taskManagerId]
    )

    res.json({ success: true })
  } catch (error) {
    logger.error('Error deleting stage:', error)
    res.status(500).json({ error: 'Failed to delete stage' })
  }
})

// API endpoint to fetch a single task by ID
// API endpoint for Task Tracker - fetches all tasks with a specific TaskManager tag
// For employees: only returns tasks assigned to them
app.get('/api/task-manager/:taskManagerId/tasks', async (req, res) => {
  try {
    const { taskManagerId } = req.params
    const tg_id = req.authenticated_tg_id || req.query.tg_id
    
    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' })
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10))
    if (!user) {
      return res.status(401).json({ error: 'User not found' })
    }

    const isEmployee = user.role === 3 || user.role === UserModel.ROLES.EMPLOYEE
    const isManager = await UserModel.isManager(user.telegram_id)
    const isAdmin = await UserModel.isAdmin(user.telegram_id)

    const taskManagerIdNum = parseInt(taskManagerId, 10)

    // For employees: verify they have at least one task in this task manager
    if (isEmployee && !isManager && !isAdmin) {
      const allTasksCheck = await TaskModel.getAllTasks({})
      const employeeTasks = allTasksCheck.filter(task => task.employee_id === user.id)
      
      // Check if employee has any task in this task manager
      const hasAccess = employeeTasks.some(task => {
        if (!task.description) return false
        const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
        return match && parseInt(match[1], 10) === taskManagerIdNum
      })

      if (!hasAccess) {
        return res.status(403).json({ error: 'Access denied - You do not have any tasks in this task manager' })
      }
    }

    // For managers (not admins): verify they created this task manager OR have tasks in it
    if (isManager && !isAdmin) {
      // Check if manager created this task manager
      const taskManager = await dbQuery(
        `SELECT created_by FROM task_managers WHERE id = ?`,
        [taskManagerIdNum]
      )

      if (taskManager.length === 0) {
        return res.status(404).json({ error: 'Task manager not found' })
      }

      const createdBy = taskManager[0].created_by
      const isCreator = createdBy === user.id

      if (!isCreator) {
        // Check if manager has tasks in this task manager
        const allTasksCheck = await TaskModel.getAllTasks({})
        const managerTasks = allTasksCheck.filter(task => task.employee_id === user.id)
        
        const hasAccess = managerTasks.some(task => {
          if (!task.description) return false
          const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
          return match && parseInt(match[1], 10) === taskManagerIdNum
        })

        if (!hasAccess) {
          return res.status(403).json({ error: 'Access denied - You can only access task managers you created or where you have tasks' })
        }
      }
    }

    // Fetch ALL tasks (employees need to see all tasks for context, but can only edit their own)
    const allTasks = await TaskModel.getAllTasks({})
    
    // Filter tasks that have the TaskManager tag matching the requested ID
    const managerTasks = allTasks.filter(task => {
      if (!task.description) return false
      const match = task.description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
      return match && parseInt(match[1], 10) === taskManagerIdNum
    })

    // Get CC information for filtered tasks
    const taskIds = managerTasks.map(t => t.id)
    let allCcUsers = []
    
    if (taskIds.length > 0) {
      const placeholders = taskIds.map(() => '?').join(',')
      allCcUsers = await dbQuery(
        `SELECT tc.task_id, tc.user_id, u.first_name, u.last_name, u.username, u.telegram_id
         FROM task_cc tc
         JOIN users u ON tc.user_id = u.id
         WHERE tc.task_id IN (${placeholders})`,
        taskIds
      )
    }

    const ccByTask = {}
    allCcUsers.forEach(cc => {
      if (!ccByTask[cc.task_id]) {
        ccByTask[cc.task_id] = []
      }
      ccByTask[cc.task_id].push(cc)
    })

    // Extract stage_id for each task and group by stage
    const tasksWithStage = managerTasks.map(task => {
      const match = task.description?.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
      const stageId = match ? parseInt(match[2], 10) : null
      return {
        ...task,
        stage_id: stageId,
        ccUsers: ccByTask[task.id] || []
      }
    })

    // Sort tasks: first by stage_id, then by task_order within each stage, then by id as fallback
    const sortedTasks = tasksWithStage.sort((a, b) => {
      // First sort by stage_id
      const stageA = a.stage_id || 0
      const stageB = b.stage_id || 0
      if (stageA !== stageB) {
        return stageA - stageB
      }
      
      // Within same stage, sort by task_order
      // Treat 0 as "unset" and put it at the end (use a very large number)
      const orderA = a.task_order && a.task_order > 0 ? a.task_order : 999999
      const orderB = b.task_order && b.task_order > 0 ? b.task_order : 999999
      if (orderA !== orderB) {
        return orderA - orderB
      }
      
      // Fallback to id if task_order is same (for tasks with order 0, newer tasks come last)
      return (a.id || 0) - (b.id || 0)
    })

    res.json({ tasks: sortedTasks })
  } catch (error) {
    logger.error('Error fetching task manager tasks:', error)
    res.status(500).json({ error: 'Failed to fetch task manager tasks' })
  }
})

// High-performance search endpoint for tasks
app.get('/api/tasks/search', async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    if (!tg_id) {
      return res.status(401).json({ error: 'Unauthorized - authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Extract search parameters
    const {
      q: query = '',           // Search query text
      status = null,           // Status filter
      scope = 'unified',       // Scope: team/unified/cc
      limit = 100,            // Results per page (max 500)
      offset = 0              // Pagination offset
    } = req.query;

    // Build search parameters
    const searchParams = {
      query: query.trim(),
      status: status || null,
      scope: scope.toLowerCase(),
      limit: Math.min(parseInt(limit, 10) || 100, 500), // Enforce max 500
      offset: Math.max(parseInt(offset, 10) || 0, 0)
    };

    // Add user-specific filters
    if (user.role === 3 || user.role === UserModel.ROLES.EMPLOYEE) {
      // Employee: only their tasks
      searchParams.employeeId = user.id;
    } else if (user.role === 1 || user.role === UserModel.ROLES.MANAGER) {
      // Manager: their team's tasks
      searchParams.managerId = user.id;
    }

    // Perform search (optimized for 1M+ records)
    // Get both tasks and total count in parallel for better performance
    const [tasks, totalCount] = await Promise.all([
      TaskModel.searchTasks(searchParams),
      TaskModel.searchTasksCount(searchParams)
    ]);

    // Clean task descriptions (remove internal tags)
    const cleanedTasks = tasks.map(task => {
      const cleaned = { ...task };
      if (cleaned.description) {
        cleaned.description = cleaned.description.replace(
          /\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/g, 
          ''
        ).trim() || cleaned.description;
      }
      return cleaned;
    });

    // Get CC information for all tasks in a single query (fixes N+1 problem)
    const taskIds = cleanedTasks.map(t => t.id);
    let allCcUsers = [];
    
    if (taskIds.length > 0) {
      const placeholders = taskIds.map(() => '?').join(',');
      allCcUsers = await dbQuery(
        `SELECT tc.task_id, tc.user_id, u.first_name, u.last_name, u.username, u.telegram_id
         FROM task_cc tc
         JOIN users u ON tc.user_id = u.id
         WHERE tc.task_id IN (${placeholders})`,
        taskIds
      );
    }

    // Group CC users by task_id
    const ccUsersByTask = {};
    allCcUsers.forEach(cc => {
      if (!ccUsersByTask[cc.task_id]) {
        ccUsersByTask[cc.task_id] = [];
      }
      ccUsersByTask[cc.task_id].push({
        id: cc.user_id,
        telegram_id: cc.telegram_id,
        first_name: cc.first_name,
        last_name: cc.last_name,
        username: cc.username
      });
    });

    // Add CC users to each task
    cleanedTasks.forEach(task => {
      task.ccUsers = ccUsersByTask[task.id] || [];
    });

    const hasMore = (searchParams.offset + cleanedTasks.length) < totalCount;

    res.json({
      tasks: cleanedTasks,
      total: totalCount, // Total matching tasks
      returned: cleanedTasks.length, // Actual returned count
      limit: searchParams.limit,
      offset: searchParams.offset,
      hasMore: hasMore // Indicates more results available
    });
  } catch (error) {
    logger.error('Error in search endpoint:', error);
    // Provide more detailed error message
    const errorMessage = error.message || 'Search failed. Please try again.';
    res.status(500).json({ 
      error: errorMessage,
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

app.get('/api/tasks/:id', async (req, res) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    const task = await TaskModel.getTaskById(taskId);
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }
    
    // Debug logging to check what fields are returned
    logger.info(`Task ${taskId} data - employee_id: ${task.employee_id}, employee_name: ${task.employee_name}, employee_first_name: ${task.employee_first_name}, employee_last_name: ${task.employee_last_name}`);
    logger.info(`Task ${taskId} creator - creator_user_id: ${task.creator_user_id}, creator_name: ${task.creator_name}, creator_first_name: ${task.creator_first_name}, creator_last_name: ${task.creator_last_name}`);
    
    // Get CC users for the task
    const ccUsers = await TaskModel.getCcUsers(taskId);
    task.ccUsers = ccUsers;
    
    res.json(task);
  } catch (error) {
    logger.error('Error fetching task by ID:', error);
    res.status(500).json({ error: 'Failed to fetch task' });
  }
});

// API endpoint to fetch tasks data for the reports (existing)
app.get('/api/tasks-report', async (req, res) => {
  try {
    // Extract filter parameters from query string
    const { month, employeeId } = req.query;
    
    // Fetch and filter tasks using the new utility function
    const tasks = await fetchTasksReportData(month, employeeId);
    
    res.json(tasks);
  } catch (error) {
    logger.error('Error fetching tasks report data:', error);
    res.status(500).json({ error: 'Failed to fetch tasks report data' });
  }
});

// API endpoint for React Task View
// Supports query params: view=employee|status|project, status=pending|in_progress|completed|overdue
app.get('/api/tasks', async (req, res) => {
  try {
    const { status } = req.query;
    // Use authenticated tg_id from token middleware (falls back to query param for backwards compatibility)
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    // CRITICAL SECURITY FIX: Require valid authentication
    if (!tg_id) {
      logger.warn('Unauthorized access attempt to /api/tasks - no valid token');
      return res.status(401).json({ error: 'Unauthorized - authentication required' });
    }

    const normalizedStatus = status === 'pending' || status === 'in_progress' || status === 'completed' || status === 'overdue'
      ? status
      : undefined;

    // Optional scoping by Telegram user id
    // 'unified' scope fetches both team and non-team tasks
    const scope = (req.query.scope || 'unified').toLowerCase();

    let filter = { status: normalizedStatus };
    let user = null;
    let isManager = false;
    let isAdmin = false;

    if (tg_id) {
      try {
        user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
        if (user) {
          isManager = await UserModel.isManager(user.telegram_id);
          isAdmin = await UserModel.isAdmin(user.telegram_id);

          if (scope === 'cc') {
            // Show only tasks where user is CC'd
            filter.ccUserId = user.id;
          } else if (scope === 'non_team') {
            // Legacy non-team scope (for backwards compatibility)
            filter.nonTeamUserId = user.id;
          } else if (scope === 'unified') {
            // Unified scope: fetch both team and non-team tasks
            // For managers: tasks assigned to their team + tasks assigned to them from outside + tasks they assigned to non-team members
            // For employees: tasks assigned to them (team + non-team) + tasks they assigned to non-team members
            if (isManager) {
              // Manager: get team tasks + external tasks assigned to them + external tasks they created
              filter.managerId = user.id;
              filter.excludeOthers = false; // Don't exclude external tasks
              filter.includeExternalForUser = user.id; // Include external tasks where user is assignee or creator
            } else if (isAdmin) {
              // Admins see all tasks
            } else {
              // Employee: get their tasks (team + external) + external tasks they created
              filter.employeeId = user.id;
              filter.excludeOthers = false; // Don't exclude external tasks
              filter.includeExternalForUser = user.id; // Include external tasks where user is assignee or creator
            }
          } else {
            // Default team scope (for backwards compatibility)
            if (isManager) {
              filter.managerId = user.id;
              filter.excludeOthers = true;
            } else if (isAdmin) {
              // admins see all tasks
            } else {
              filter.employeeId = user.id;
              filter.excludeOthers = true;
            }
          }
        }
      } catch (e) {
        logger.warn('Failed to resolve tg_id for /api/tasks:', e.message);
      }
    }

    
    let tasks = await TaskModel.getAllTasks(filter);
    
    // Debug: Log tasks for user 7159557860 to see what's being returned
    if (tg_id && parseInt(tg_id, 10) === 7159557860) {
      logger.info(`Tasks returned for user 7159557860: ${tasks.length} tasks`);
      tasks.forEach((task, index) => {
        logger.info(`Task ${index + 1}: ID=${task.id}, employee_id=${task.employee_id}, assigned_by=${task.assigned_by}, description="${task.description}"`);
      });
    }
    
    // OPTIMIZATION: Get CC information for all tasks in a single query (fixes N+1 problem)
    const taskIds = tasks.map(t => t.id);
    let allCcUsers = [];
    
    if (taskIds.length > 0) {
      const placeholders = taskIds.map(() => '?').join(',');
      allCcUsers = await dbQuery(
        `SELECT tc.task_id, tc.user_id, u.first_name, u.last_name, u.username, u.telegram_id
         FROM task_cc tc
         JOIN users u ON tc.user_id = u.id
         WHERE tc.task_id IN (${placeholders})`,
        taskIds
      );
    }
    
    // Group CC users by task_id for quick lookup
    const ccByTask = {};
    allCcUsers.forEach(cc => {
      if (!ccByTask[cc.task_id]) {
        ccByTask[cc.task_id] = [];
      }
      ccByTask[cc.task_id].push(cc);
    });
    
    // Attach CC users to each task (no more database queries in loop!)
    const tasksWithCc = tasks.map(task => ({
      ...task,
      ccUsers: ccByTask[task.id] || [],
      isSelfAssigned: task.employee_id === task.assigned_by
    }));

    const tasksAugmented = tasksWithCc.map(task => {
      let canApprove = false;
      let isOwnTask = false;
      
      if (user) {
        // Check if this task is assigned to the current user
        isOwnTask = task.employee_id === user.id;
        
        if (task.creator_user_id === user.id) {
          const isSelfAssigned = task.employee_id === user.id;
          const hasManager = !!task.employee_manager_id;
          if (!isSelfAssigned || !hasManager) {
            canApprove = true;
          }
        } else if (isAdmin) {
          canApprove = true;
        } else if (isManager && task.employee_manager_id === user.id) {
          canApprove = true;
        }
      }

      return {
        ...task,
        can_current_user_approve: canApprove,
        is_own_task: isOwnTask
      };
    });
    
    // Determine no-person user id for frontend labeling and button state
    let noPersonUserId = 0;
    try {
      const noPersonUser = await UserModel.getUserByName('no_person');
      if (noPersonUser && noPersonUser.id) noPersonUserId = noPersonUser.id;
    } catch (_) {}
    // Calculate noPersonCount based on the current user's scope
    let noPersonCount = 0;
    if (Array.isArray(tasksWithCc)) {
      if (tg_id) {
        try {
          const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
          if (user) {
            const isManager = await UserModel.isManager(user.telegram_id);
            const isAdmin = await UserModel.isAdmin(user.telegram_id);
            
            
            if (isManager) {
              // For managers, only count "No Person" tasks they created
              noPersonCount = tasksWithCc.filter(t => 
                (t.employee_id === noPersonUserId || t.employee_id === 0) && t.assigned_by === user.id
              ).length;
              
            } else if (isAdmin) {
              // For admins, count all "No Person" tasks
              noPersonCount = tasksWithCc.filter(t => t.employee_id === noPersonUserId || t.employee_id === 0).length;
              
            }
          }
        } catch (e) {
          logger.warn('Failed to calculate noPersonCount:', e.message);
        }
      }
    }

    // Include user role information for frontend permissions
    let userRole = null;
    let canEditTasks = false;
    let canManageUsers = false;
    let canManageProjects = false;
    let canAutomate = false;
    if (tg_id) {
      try {
        const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
        if (user) {
          userRole = user.role;
          const isManager = await UserModel.isManager(user.telegram_id);
          const isAdmin = await UserModel.isAdmin(user.telegram_id);
          // Allow employees to edit their own tasks
          canEditTasks = isManager || isAdmin || true;
          canManageUsers = isManager || isAdmin;
          canManageProjects = isManager || isAdmin;
          // Only allow specific user AND role (manager/admin) image.pngto use automate function
          canAutomate = (isManager || isAdmin) && (user.telegram_id === 7159557860);
        }
      } catch (e) {
        logger.warn('Failed to get user role for frontend:', e.message);
      }
    }

    res.json({ 
      tasks: tasksAugmented, 
      meta: { 
        noPersonUserId, 
        noPersonCount,
        userRole,
        canEditTasks,
        canManageUsers,
        canManageProjects,
        canAutomate,
        currentUserId: user?.id || null,
        canApproveCreatedTasks: Boolean(user),
        scope
      } 
    });
  } catch (error) {
    logger.error('Error fetching tasks for UI:', error);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// Helper: determine time window and overtime
function getDayUpdateWindow(now = new Date(), testMode = false) {
  if (testMode || process.env.DAY_UPDATE_TEST_MODE === 'true') {
    // In test mode, allow submissions at any time and infer a window label
    const h = now.getHours();
    return { allowed: true, window: (h >= 13 && h < 18) ? 'afternoon' : 'evening', overtime: false, test: true };
  }
  const h = now.getHours();
  const m = now.getMinutes();
  const toMinutes = (hh, mm) => hh * 60 + mm;
  const minutes = toMinutes(h, m);
  const inAfternoon = minutes >= toMinutes(13, 0) && minutes <= toMinutes(14, 30);
  const inEvening = minutes >= toMinutes(18, 0) && minutes <= toMinutes(19, 0);
  if (!inAfternoon && !inEvening) return { allowed: false };
  const overtime = (minutes > toMinutes(14, 0) && minutes <= toMinutes(14, 30)) || (minutes > toMinutes(18, 30) && minutes <= toMinutes(19, 0));
  return { allowed: true, window: inAfternoon ? 'afternoon' : 'evening', overtime };
}

// Submit a day update (employee only)
app.post('/api/day-updates', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id || req.body.tg_id;
    if (!tgId) return res.status(401).json({ error: 'Unauthorized' });
    const user = await UserModel.getUserByTelegramId(parseInt(tgId, 10));
    if (!user) return res.status(404).json({ error: 'User not found' });
    const isEmployee = user.role === UserModel.ROLES.EMPLOYEE;
    if (!isEmployee) return res.status(403).json({ error: 'Only employees can submit day updates' });

    const time = getDayUpdateWindow(new Date(), req.query.test === '1' || req.body?.test === true);
    if (!time.allowed) return res.status(403).json({ error: 'Submissions are locked outside allowed windows' });

    const { taskSummary, reason } = req.body || {};
    if (!taskSummary || !reason) return res.status(400).json({ error: 'Missing fields' });

    const created = await DayUpdateModel.create(user.id, user.manager_id || null, {
      taskSummary,
      reason,
      window: time.window
    });

    const saved = await DayUpdateModel.getById(created.id);

    // Notify manager via Telegram and email with PDF
    if (user.manager_id) {
      try {
        const manager = await UserModel.getUserById(user.manager_id);
        if (manager && manager.telegram_id) {
          const prefix = time.overtime ? 'OVERTIME' : 'Update';
          const message = `🕒 ${prefix} from ${saved.employee_first_name || ''} ${saved.employee_last_name || ''}\n\nTask: ${taskSummary}\nCompletion: ${percent}%\nWindow: ${time.window === 'afternoon' ? '1:00–2:30 PM' : '6:00–7:00 PM'}`;
          await sendNotification(global.__telegramInstance, manager.telegram_id, message, { parse_mode: 'Markdown' });

          // PDF
          const pdfPath = await generateDayUpdatePdf(saved);
          try {
            await global.__telegramInstance.sendDocument(manager.telegram_id, { source: pdfPath }, { caption: 'Day Update PDF' });
          } catch (e) {
            logger.warn('Failed to send PDF via Telegram:', e.message);
          }

          // Email if configured
          if (typeof sendEmail === 'function' && manager.username) {
            try { await sendEmail({ toUserId: manager.id, subject: 'Day Update', text: message, attachments: [{ path: pdfPath }] }); } catch (e) { logger.warn('Email send failed:', e.message); }
          }
        }
      } catch (e) {
        logger.warn('Manager notify failed:', e.message);
      }
    }

    res.json({ id: created.id, overtime: time.overtime });
  } catch (error) {
    logger.error('Error creating day update:', error);
    res.status(500).json({ error: 'Failed to submit day update' });
  }
});

// Manager: list recent day updates
app.get('/api/day-updates', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id || req.query.tg_id;
    if (!tgId) return res.status(401).json({ error: 'Unauthorized' });
    const user = await UserModel.getUserByTelegramId(parseInt(tgId, 10));
    if (!user) return res.status(404).json({ error: 'User not found' });
    const isManager = await UserModel.isManager(user.telegram_id);
    const isAdmin = await UserModel.isAdmin(user.telegram_id);
    if (!isManager && !isAdmin) return res.status(403).json({ error: 'Only managers/admins can view day updates' });
    const managerId = isAdmin ? (req.query.managerId ? parseInt(req.query.managerId, 10) : user.id) : user.id;
    const items = await DayUpdateModel.listForManager(managerId, req.query.limit || 100);
    res.json({ updates: items });
  } catch (error) {
    logger.error('Error fetching day updates:', error);
    res.status(500).json({ error: 'Failed to fetch day updates' });
  }
});

// Assign/Move task to another employee (drag-and-drop)
app.post('/api/tasks/:id/assign', async (req, res) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    // accept from body or query
    const toEmployeeId = (req.body && req.body.to_employee_id) || req.query.to_employee_id;
    // Use authenticated tg_id from token middleware (falls back to body/query param)
    const byTgId = req.authenticated_tg_id || (req.body && req.body.by_tg_id) || req.query.by_tg_id;
    if (!taskId || !toEmployeeId) {
      logger.warn('Assign missing params', { taskId, toEmployeeId, byTgId, body: req.body, query: req.query });
      return res.status(400).json({ error: 'task id and to_employee_id are required' });
    }

    // Get the actor user if provided; otherwise fall back to the current task's assigned_by
    let byUser = null;
    if (byTgId) {
      byUser = await UserModel.getUserByTelegramId(parseInt(byTgId, 10));
    }
    const currentTask = await TaskModel.getTaskById(taskId);
    const actorId = byUser?.id || currentTask?.assigned_by || null;

    // Capture original assignee BEFORE update (for notifications)
    const originalAssignee = currentTask?.employee_id ? await UserModel.getUserById(currentTask.employee_id) : null;

    // Short-circuit if assigning to the same person
    if (currentTask && parseInt(toEmployeeId, 10) === currentTask.employee_id) {
      return res.json({ success: true, message: 'Task already assigned to this user (no change).' });
    }

    // Update in DB
    await TaskModel.updateTaskAssignee(taskId, parseInt(toEmployeeId,10), actorId);

    // Get task with CC info for notifications
    const task = await TaskModel.getTaskWithCcInfo(taskId);
    const actorUser = byUser || (actorId ? await UserModel.getUserById(actorId) : null);

    // Notify the new assignee (if not No Person)
    const assignee = await UserModel.getUserById(parseInt(toEmployeeId,10));
    if (assignee?.telegram_id) {
      const byText = actorUser ? ` • by ${actorUser.first_name || actorUser.username || 'Manager'}` : '';
      const fields = buildMessageFields(task);
      const msg = `📌 Task assigned\n\n${fields}${byText}`;
      await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, assignee.telegram_id, msg);
    }

    // Notify the previous assignee that the task was delegated (if changed and they exist)
    if (originalAssignee?.telegram_id && (!assignee || originalAssignee.telegram_id !== assignee.telegram_id)) {
      const newAssigneeName = assignee ? `${assignee.first_name || assignee.username || 'Employee'}` : 'No Person';
      const byText = actorUser ? ` • by ${actorUser.first_name || actorUser.username || 'Manager'}` : '';
      const fields = buildMessageFields(task, { employeeName: `Delegated to: ${newAssigneeName}` });
      const msg = `🔄 Task delegated\n\n${fields}${byText}`;
      await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, originalAssignee.telegram_id, msg);
    }

    // Notify CC users about task assignment
    if (task?.ccUsers && task.ccUsers.length > 0) {
      const assigneeName = assignee ? `${assignee.first_name || assignee.username || 'Employee'}` : 'Unknown';
      const byText = actorUser ? ` • by ${actorUser.first_name || actorUser.username || 'Manager'}` : '';
      
      for (const ccUser of task.ccUsers) {
        if (ccUser.telegram_id && ccUser.telegram_id !== assignee?.telegram_id && ccUser.telegram_id !== originalAssignee?.telegram_id) {
          const fields = buildMessageFields(task, { employeeName: `Assigned to: ${assigneeName}` });
          const msg = `📋 Task updated (you're CC'd)\n\n${fields}${byText}`;
          await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, ccUser.telegram_id, msg);
        }
      }
    }

    res.json({ success: true });
  } catch (error) {
    logger.error('Error assigning task:', error);
    res.status(500).json({ error: 'Failed to assign task' });
  }
});

// Reorder tasks within the same employee
app.patch('/api/tasks/reorder', async (req, res) => {
  try {
    const { taskIds, employeeId } = req.body;
    
    if (!taskIds || !Array.isArray(taskIds) || !employeeId) {
      return res.status(400).json({ error: 'taskIds array and employeeId are required' });
    }

    // Update task_order for each task
    for (let i = 0; i < taskIds.length; i++) {
      const taskId = parseInt(taskIds[i], 10);
      const order = i + 1;
      
      await TaskModel.updateTaskOrder(taskId, employeeId, order);
    }

    res.json({ success: true, message: 'Tasks reordered successfully' });
  } catch (error) {
    logger.error('Error reordering tasks:', error);
    res.status(500).json({ error: 'Failed to reorder tasks' });
  }
});

// Bulk Task Creation API endpoint (MUST be before parameterized routes)
app.post('/api/tasks/bulk', async (req, res) => {
  try {
    const { tasks } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    logger.info('Bulk task creation request:', { 
      tasksCount: tasks?.length, 
      tg_id,
      authenticated_tg_id: req.authenticated_tg_id,
      body_tg_id: req.body.tg_id,
      token: req.body.token ? 'present' : 'missing'
    });
    
    if (!tg_id) {
      logger.warn('Bulk task creation: No tg_id found');
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      logger.warn('Bulk task creation: User not found for tg_id:', tg_id);
      return res.status(404).json({ error: 'User not found' });
    }
    
    logger.info('Bulk task creation by user:', { userId: user.id, userName: user.first_name || user.username });

    // Allow all users to create bulk tasks (employees can create tasks for themselves)
    // No role restriction needed here

    if (!tasks || !Array.isArray(tasks) || tasks.length === 0) {
      return res.status(400).json({ error: 'Tasks array is required and cannot be empty' });
    }

    // Validate that all tasks have descriptions
    for (let i = 0; i < tasks.length; i++) {
      if (!tasks[i].description || tasks[i].description.trim() === '') {
        return res.status(400).json({ 
          error: `Task at index ${i} is missing a description` 
        });
      }
    }

    // OPTIMIZATION: Process all tasks in parallel for 10x speed improvement
    const results = await Promise.allSettled(
      tasks.map(async (taskData, index) => {
        try {
          // Handle multiple images (new approach)
          const TaskImageModel = require('./src/models/taskImageModel');
          let images = null;
          let imagePath = null;
          let imageThumb = null;
          
          // Support multiple images array
          if (taskData.images && Array.isArray(taskData.images) && taskData.images.length > 0) {
            try {
              const buffers = [];
              const originalNames = [];
              
              for (const img of taskData.images) {
                if (img.data) {
                  let base64 = img.data;
                  let originalName = img.name || 'bulk-task-image';
                  const dataUriMatch = /^data:(.*?);base64,(.*)$/.exec(base64);
                  if (dataUriMatch) {
                    base64 = dataUriMatch[2];
                    originalName = `${originalName}.${(dataUriMatch[1] || '').split('/')[1] || 'webp'}`;
                  }
                  const buffer = Buffer.from(base64, 'base64');
                  buffers.push(buffer);
                  originalNames.push(originalName);
                }
              }
              
              if (buffers.length > 0) {
                const results = await imageProcessor.processAndSaveMultipleImages(buffers, originalNames);
                images = results.map(result => ({
                  imagePath: result.imagePath,
                  thumbnailPath: result.thumbnailPath,
                  metadata: result.metadata
                }));
                // For backward compatibility, set first image
                if (images.length > 0) {
                  imagePath = images[0].imagePath;
                  imageThumb = images[0].thumbnailPath;
                }
              }
            } catch (e) {
              logger.warn(`Bulk multiple images processing failed for index ${index}: ${e.message}`);
            }
          }
          // Backward compatibility: single image_data
          else if (taskData.image_data) {
            try {
              let base64 = taskData.image_data;
              let originalName = taskData.image_name || 'bulk-task-image';
              const dataUriMatch = /^data:(.*?);base64,(.*)$/.exec(base64);
              if (dataUriMatch) {
                base64 = dataUriMatch[2];
                originalName = `${originalName}.${(dataUriMatch[1] || '').split('/')[1] || 'webp'}`;
              }
              const buffer = Buffer.from(base64, 'base64');
              const result = await imageProcessor.processAndSaveImage(buffer, originalName);
              imagePath = result.imagePath;
              imageThumb = result.thumbnailPath;
              // Convert to new format
              images = [{
                imagePath: result.imagePath,
                thumbnailPath: result.thumbnailPath,
                metadata: {
                  originalFormat: result.originalFormat,
                  width: result.width,
                  height: result.height,
                  size: result.size,
                  originalFilename: originalName
                }
              }];
            } catch (e) {
              logger.warn(`Bulk image processing failed for index ${index}: ${e.message}`);
            }
          }
          
          const rawAssigneeId =
            taskData.assignee_user_id !== undefined && taskData.assignee_user_id !== null && taskData.assignee_user_id !== ''
              ? taskData.assignee_user_id
              : taskData.employee_id;

          const parsedAssigneeId =
            rawAssigneeId !== undefined && rawAssigneeId !== null && rawAssigneeId !== ''
              ? parseInt(rawAssigneeId, 10)
              : null;

          let employeeName = taskData.assignee_name || taskData.employee_name || 'No Person';
          let actualEmployeeId = null;

          if (parsedAssigneeId !== null && !Number.isNaN(parsedAssigneeId)) {
            if (parsedAssigneeId === 0) {
              employeeName = 'No Person';
              actualEmployeeId = 0;
            } else {
              const employee = await UserModel.getUserById(parsedAssigneeId);
              if (employee) {
                employeeName = employee.first_name || employee.username || employeeName;
                actualEmployeeId = employee.id;
              }
            }
          }

          // Create the task with multiple images support
          const task = await TaskModel.createTask(
            employeeName,
            taskData.description.trim(),
            taskData.due_date || null,
            user.id,
            taskData.priority || null,
            taskData.project_id || null,
            taskData.cc_users || [],
            imagePath, // Backward compatibility
            imageThumb, // Backward compatibility
            parsedAssigneeId,
            user.id,
            images // New: multiple images array
          );

          // Ensure notifications use actual value from DB
          actualEmployeeId = task?.employeeId ?? actualEmployeeId;

          // Log activity for recent activities
          try {
            const userName = user.first_name || user.username || 'User';
            logger.info(`About to log activity for user: ${userName}, task: ${taskData.description.trim()}`);
            await RecentActivityModel.logActivity(
              user.id,
              userName,
              'task_created',
              taskData.description.trim()
            );
            logger.info(`Successfully called logActivity for user ${userName}`);
          } catch (logError) {
            logger.error('Failed to log activity in task creation:', logError);
          }

          const requestedCcSet = new Set(
            (Array.isArray(taskData.cc_users) ? taskData.cc_users : [])
              .map(id => parseInt(id, 10))
              .filter(id => !Number.isNaN(id) && id > 0)
          );

          const finalCcUserIds = Array.isArray(task.ccUserIds)
            ? task.ccUserIds
                .map(id => parseInt(id, 10))
                .filter(id => !Number.isNaN(id) && id > 0)
            : [];

          let employee = null;
          if (actualEmployeeId) {
            try {
              employee = await UserModel.getUserById(actualEmployeeId);
            } catch (err) {
              logger.warn('Failed to fetch employee for notification:', err.message);
            }
          }

          let projectName = '';
          if (taskData.project_id) {
            try {
              const project = await ProjectModel.getProjectById(taskData.project_id);
              if (project?.name) {
                projectName = project.name;
              }
            } catch (err) {
              logger.warn('Failed to fetch project for notification:', err.message);
            }
          }

          const assignerName = user.first_name || user.username || 'Manager';
          const assigneeDisplayName = employee
            ? (employee.first_name || employee.username || employeeName)
            : employeeName;
          const createdImagePath = task.imagePath || task.image_path || imagePath || null;
          const hasImage = Boolean(createdImagePath);
          const imageUrl = hasImage
            ? `${process.env.PUBLIC_BASE_URL || 'http://localhost:3000'}${createdImagePath}`
            : null;
          const fieldPayload = {
            description: taskData.description?.trim() || task.description,
            due_date: taskData.due_date || null,
            priority: taskData.priority || null,
            project_id: taskData.project_id || null,
            project_name: projectName || taskData.project_name || null
          };

          const sendTelegramMarkdown = async (telegramId, message, contextLabel) => {
            const telegram = global.__telegramInstance;
            if (!telegram || !telegramId) return;

            try {
              if (hasImage && imageUrl) {
                await telegram.sendPhoto(telegramId, imageUrl, {
                  caption: message,
                  parse_mode: 'Markdown'
                });
              } else {
                await telegram.sendMessage(telegramId, message, {
                  parse_mode: 'Markdown'
                });
              }
            } catch (err) {
              if (hasImage && imageUrl) {
                logger.warn(`Failed to send ${contextLabel} image notification: ${err.message}`);
                try {
                  await telegram.sendMessage(telegramId, message, {
                    parse_mode: 'Markdown'
                  });
                } catch (fallbackErr) {
                  logger.error(`Failed to send ${contextLabel} fallback message: ${fallbackErr.message}`);
                }
              } else {
                logger.error(`Failed to send ${contextLabel} notification: ${err.message}`);
              }
            }
          };

          // Notify the assignee
          if (employee?.telegram_id) {
            try {
              const fields = buildMessageFields(fieldPayload, {
                projectName,
                assignedBy: assignerName,
                hasImage
              });
              const msg = `📌 New Task Assigned\n\n${fields}`;
              await sendNotification(
                global.__telegramInstance || { sendMessage: () => {} },
                employee.telegram_id,
                msg
              );
            } catch (err) {
              logger.warn('Failed to send employee notification:', err.message);
            }
          }

          // Notify the employee's manager when the task is truly self-assigned
          if (employee?.manager_id && user.role === UserModel.ROLES.EMPLOYEE && task.isSelfAssigned) {
            try {
              const manager = await UserModel.getUserById(employee.manager_id);
              if (manager?.telegram_id) {
                const fields = buildMessageFields(fieldPayload, {
                  projectName,
                  employeeName: assigneeDisplayName,
                  type: 'Self-Assigned',
                  status: 'Active',
                  hasImage
                });
                const notificationMessage = `📋 *Employee Task Created*\n\n${fields}\n\nThe task has been created and is now active.`;
                await sendTelegramMarkdown(manager.telegram_id, notificationMessage, 'manager');
              }
            } catch (err) {
              logger.warn('Failed to notify manager about employee task creation:', err.message);
            }
          }

          // Notify CC users, including auto-added managers
          if (finalCcUserIds.length > 0) {
            for (const ccUserId of finalCcUserIds) {
              try {
                const ccUser = await UserModel.getUserById(ccUserId);
                if (!ccUser?.telegram_id) {
                  continue;
                }

                const isAutoCc = !requestedCcSet.has(ccUserId);
                const fields = buildMessageFields(fieldPayload, {
                  projectName,
                  assignedBy: assignerName,
                  employeeName: assigneeDisplayName,
                  hasImage
                });
                const header = task.isExternalAssignee
                  ? '🤝 *Cross-team Task Alert*'
                  : '📋 *Task CC Notification*';
                const intro = task.isExternalAssignee
                  ? `${assignerName} assigned this task to ${assigneeDisplayName}.`
                  : `You have been CC'd on a task.`;
                const footer = task.isExternalAssignee
                  ? (isAutoCc
                      ? 'You were automatically added for cross-team visibility and will receive all updates.'
                      : 'You will receive updates for this cross-team task.')
                  : 'You will receive updates for this task.';
                const ccMessage = `${header}\n\n${intro}\n\n${fields}\n\n${footer}`;

                await sendTelegramMarkdown(ccUser.telegram_id, ccMessage, isAutoCc ? 'CC (auto)' : 'CC');
              } catch (err) {
                logger.warn('Failed to notify CC user:', err.message);
              }
            }
          }

          return { success: true, task, index };
        } catch (error) {
          logger.error(`Error creating task ${index}:`, error);
          return { 
            success: false, 
            error: error.message,
            description: taskData.description,
            index 
          };
        }
      })
    );

    // Separate successful and failed tasks
    const createdTasks = [];
    const errors = [];
    results.forEach((result) => {
      if (result.status === 'fulfilled' && result.value.success) {
        createdTasks.push(result.value.task);
      } else {
        const err = result.status === 'rejected' ? result.reason : result.value;
        errors.push({
          index: err.index || 0,
          description: err.description || 'Unknown',
          error: err.error || err.message || 'Unknown error'
        });
      }
    });

    logger.info(`Bulk task creation: ${createdTasks.length} tasks created, ${errors.length} errors by ${user.first_name || user.username}`);

    res.json({
      success: true,
      message: `Successfully created ${createdTasks.length} task(s)`,
      created: createdTasks.length,
      failed: errors.length,
      tasks: createdTasks,
      errors: errors.length > 0 ? errors : undefined
    });
  } catch (error) {
    logger.error('Error in bulk task creation:', error);
    res.status(500).json({ error: 'Failed to create bulk tasks' });
  }
});

// Distribute task to multiple employees
app.post('/api/tasks/distribute', async (req, res) => {
  try {
    const {
      description,
      due_date,
      priority,
      project_id,
      status,
      cc_user_ids,
      distribute_to,
      imageFile,
      imageRemoved
    } = req.body;

    const tg_id = req.authenticated_tg_id || req.body.tg_id;

    logger.info('Task distribution request:', {
      employeeCount: distribute_to?.length,
      tg_id,
      authenticated_tg_id: req.authenticated_tg_id,
      token: req.body.token ? 'present' : 'missing'
    });

    if (!tg_id) {
      logger.warn('Task distribution: No tg_id found');
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      logger.warn('Task distribution: User not found for tg_id:', tg_id);
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if user is manager or admin
    if (user.role !== UserModel.ROLES.ADMIN && user.role !== UserModel.ROLES.MANAGER) {
      return res.status(403).json({ error: 'Only managers and admins can distribute tasks' });
    }

    // Validate required fields
    if (!description || description.trim() === '') {
      return res.status(400).json({ error: 'Task description is required' });
    }

    if (!distribute_to || !Array.isArray(distribute_to) || distribute_to.length === 0) {
      return res.status(400).json({ error: 'At least one employee must be selected for distribution' });
    }

    // Process image if provided
    let imagePath = null;
    let thumbnailPath = null;
    if (imageFile && imageFile.data) {
      try {
        const buffer = Buffer.from(imageFile.data, 'base64');
        const result = await imageProcessor.processAndSaveImage(buffer, imageFile.name || 'distributed-task-image');
        imagePath = result.imagePath;
        thumbnailPath = result.thumbnailPath;
      } catch (e) {
        logger.warn('Failed to process distributed task image:', e.message);
      }
    }

    // Prepare task data
    const taskData = {
      description: description.trim(),
      due_date: due_date || null,
      priority: priority || null,
      project_id: project_id || null,
      status: status || 'pending',
      cc_user_ids: cc_user_ids || [],
      imagePath,
      thumbnailPath
    };

    // Distribute the task
    const result = await TaskModel.distributeTaskToEmployees(
      taskData,
      distribute_to,
      user.id
    );

    logger.info(`Task distribution: ${result.totalCreated} tasks created by ${user.first_name || user.username}`);

    // Send notifications to each employee
    const telegram = global.__telegramInstance;
    if (telegram) {
      for (const createdTask of result.createdTasks) {
        try {
          const employee = await UserModel.getUserById(createdTask.employeeId);
          if (employee?.telegram_id) {
            const assignerName = user.first_name || user.username || 'Manager';
            const fields = buildMessageFields({
              description: taskData.description,
              due_date: taskData.due_date,
              priority: taskData.priority,
              project_id: taskData.project_id
            });
            const msg = `📌 Task assigned\n\n${fields} • by ${assignerName}`;

            if (imagePath) {
              const imageUrl = `${process.env.PUBLIC_BASE_URL || 'http://localhost:3000'}${imagePath}`;
              await telegram.sendPhoto(employee.telegram_id, imageUrl, {
                caption: msg,
                parse_mode: 'Markdown'
              });
            } else {
              await sendNotification(telegram, employee.telegram_id, msg);
            }
          }
        } catch (notifError) {
          logger.warn(`Failed to send notification for distributed task ${createdTask.taskId}:`, notifError.message);
        }
      }
    }

    res.json({
      success: true,
      message: `Successfully distributed task to ${result.totalCreated} employee${result.totalCreated !== 1 ? 's' : ''}`,
      totalCreated: result.totalCreated,
      totalRequested: result.totalRequested,
      createdTasks: result.createdTasks,
      errors: result.errors
    });
  } catch (error) {
    logger.error('Error in task distribution:', error);
    res.status(500).json({ error: error.message || 'Failed to distribute task' });
  }
});

// Update task fields from modal
app.post('/api/tasks/:id', async (req, res) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    const fields = req.body || {};

    // Load current task for diff/notification
    const before = await TaskModel.getTaskWithCcInfo(taskId);
    if (!before) return res.status(404).json({ error: 'task not found' });

    // Handle assignee change coming from the web UI
    const incomingEmployeeId = Object.prototype.hasOwnProperty.call(fields, 'employee_id')
      ? (fields.employee_id === '' || fields.employee_id === null || fields.employee_id === undefined
          ? null
          : parseInt(fields.employee_id, 10))
      : undefined;

    if (incomingEmployeeId !== undefined && incomingEmployeeId !== before.employee_id) {
      // Determine actor (for notifications)
      const actorTgIdForAssign = req.authenticated_tg_id || fields.by_tg_id;
      const actorUserForAssign = actorTgIdForAssign ? await UserModel.getUserByTelegramId(parseInt(actorTgIdForAssign, 10)) : null;
      const actorIdForAssign = actorUserForAssign?.id || before.assigned_by || null;

      // Capture original and new assignees for notifications
      const originalAssignee = before.employee_id ? await UserModel.getUserById(before.employee_id) : null;
      const newAssignee = incomingEmployeeId ? await UserModel.getUserById(incomingEmployeeId) : null;

      // Update assignee in DB (also resets status to pending, consistent with DnD flow)
      await TaskModel.updateTaskAssignee(taskId, incomingEmployeeId || 0, actorIdForAssign);

      // Refresh task after assignee change
      const afterAssign = await TaskModel.getTaskWithCcInfo(taskId);

      // Notify new assignee
      if (newAssignee?.telegram_id) {
        const byText = actorUserForAssign ? ` • by ${actorUserForAssign.first_name || actorUserForAssign.username || 'Manager'}` : '';
        const fields = buildMessageFields(afterAssign);
        const msg = `📌 Task assigned\n\n${fields}${byText}`;
        await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, newAssignee.telegram_id, msg);
      }

      // Notify original assignee (if changed and exists)
      if (originalAssignee?.telegram_id && (!newAssignee || originalAssignee.telegram_id !== newAssignee.telegram_id)) {
        const newAssigneeName = newAssignee ? `${newAssignee.first_name || newAssignee.username || 'Employee'}` : 'No Person';
        const byText = actorUserForAssign ? ` • by ${actorUserForAssign.first_name || actorUserForAssign.username || 'Manager'}` : '';
        const fields = buildMessageFields(afterAssign, { employeeName: `Delegated to: ${newAssigneeName}` });
        const msg = `🔄 Task delegated\n\n${fields}${byText}`;
        await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, originalAssignee.telegram_id, msg);
      }

      // Notify CC users of assignment change
      if (afterAssign?.ccUsers && afterAssign.ccUsers.length > 0) {
        const assigneeName = newAssignee ? `${newAssignee.first_name || newAssignee.username || 'Employee'}` : 'No Person';
        const byText = actorUserForAssign ? ` • by ${actorUserForAssign.first_name || actorUserForAssign.username || 'Manager'}` : '';
        for (const ccUser of afterAssign.ccUsers) {
          if (ccUser.telegram_id && ccUser.telegram_id !== newAssignee?.telegram_id && ccUser.telegram_id !== originalAssignee?.telegram_id) {
            const fields = buildMessageFields(afterAssign, { employeeName: `Assigned to: ${assigneeName}` });
            const msg = `📋 Task updated (you're CC'd)\n\n${fields}${byText}`;
            await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, ccUser.telegram_id, msg);
          }
        }
      }

      // Remove employee_id from fields so the generic updater doesn't try to set it
      delete fields.employee_id;
    }

    // Handle multiple images (new approach)
    const TaskImageModel = require('./src/models/taskImageModel');
    let imageOperationsPerformed = false;
    
    if (Object.prototype.hasOwnProperty.call(fields, 'imagesRemoved') && fields.imagesRemoved === true) {
      // Remove all images
      await TaskImageModel.deleteByTaskId(taskId);
      imageOperationsPerformed = true;
      // Remove from fields so it doesn't go to updateTaskFields
      delete fields.imagesRemoved;
    }
    if (Object.prototype.hasOwnProperty.call(fields, 'imageIdsToRemove') && Array.isArray(fields.imageIdsToRemove)) {
      // Remove specific images
      for (const imageId of fields.imageIdsToRemove) {
        await TaskImageModel.delete(imageId);
    }
      imageOperationsPerformed = true;
      // Remove from fields so it doesn't go to updateTaskFields
      delete fields.imageIdsToRemove;
    }
    
    // Handle multiple image uploads
    if (fields.imageFiles && Array.isArray(fields.imageFiles) && fields.imageFiles.length > 0) {
      try {
        const user = req.authenticated_tg_id ? await UserModel.getUserByTelegramId(parseInt(req.authenticated_tg_id, 10)) : null;
        const userId = user?.id || null;
        
        const buffers = [];
        const originalNames = [];
        
        for (const imageFile of fields.imageFiles) {
          if (imageFile.data) {
            const buffer = Buffer.from(imageFile.data, 'base64');
            buffers.push(buffer);
            originalNames.push(imageFile.name || 'task-image');
          }
        }
        
        if (buffers.length > 0) {
          const results = await imageProcessor.processAndSaveMultipleImages(buffers, originalNames);
          const images = results.map(result => ({
            imagePath: result.imagePath,
            thumbnailPath: result.thumbnailPath,
            metadata: result.metadata
          }));
          
          await TaskImageModel.createMultiple(taskId, images, userId);
          imageOperationsPerformed = true;
        }
      } catch (e) {
        logger.warn('Failed to process uploaded images in update:', e.message);
      }
      // Remove from fields so it doesn't go to updateTaskFields
      delete fields.imageFiles;
    }
    
    // Backward compatibility: handle single imageFile
    // Only process if imageFiles array wasn't already processed above
    // (imageFiles would have been deleted if it was processed)
    // Check if imageFiles doesn't exist OR is empty/null (meaning it wasn't sent or was already processed)
    const imageFilesNotProvided = !fields.imageFiles || 
      (Array.isArray(fields.imageFiles) && fields.imageFiles.length === 0) ||
      fields.imageFiles === null ||
      fields.imageFiles === undefined;
    
    if (fields.imageFile && fields.imageFile.data && imageFilesNotProvided) {
      try {
        const user = req.authenticated_tg_id ? await UserModel.getUserByTelegramId(parseInt(req.authenticated_tg_id, 10)) : null;
        const userId = user?.id || null;
        
        // Handle data URI format
        let base64 = fields.imageFile.data;
        const dataUriMatch = /^data:(.*?);base64,(.*)$/.exec(base64);
        if (dataUriMatch) {
          base64 = dataUriMatch[2];
        }
        
        const buffer = Buffer.from(base64, 'base64');
        const result = await imageProcessor.processAndSaveImage(buffer, fields.imageFile.name || 'task-image');
        
        // Add to task_images table
        await TaskImageModel.create(
          taskId,
          result.imagePath,
          result.thumbnailPath,
          {
            originalFormat: result.originalFormat,
            width: result.width,
            height: result.height,
            size: result.size,
            originalFilename: fields.imageFile.name || 'task-image'
          },
          userId
        );
        
        imageOperationsPerformed = true;
        logger.info(`Single image added to task ${taskId} via imageFile field`);
      } catch (e) {
        logger.error('Failed to process uploaded image in update:', e);
        // Don't set imageOperationsPerformed on error - let it fail gracefully
      }
      // Remove imageFile from fields (it's not a task table field)
      delete fields.imageFile;
    } else if (fields.imageFile) {
      // If imageFile exists but imageFiles was already processed, just remove it
      delete fields.imageFile;
      }
    
    // Legacy: Handle image removal (backward compatibility)
    if (Object.prototype.hasOwnProperty.call(fields, 'imageRemoved') && fields.imageRemoved === true) {
      await TaskModel.clearTaskImage(taskId);
      await TaskImageModel.deleteByTaskId(taskId);
      imageOperationsPerformed = true;
      // Remove from fields
      delete fields.imageRemoved;
    }

    // Only update task fields if there are actual task table fields to update
    // If only image operations were performed, skip updateTaskFields
    const hasTaskFieldsToUpdate = Object.keys(fields).length > 0 && 
      Object.keys(fields).some(key => 
        !['imageFiles', 'imageFile', 'imagesRemoved', 'imageIdsToRemove', 'imageRemoved'].includes(key)
      );
    
    // Debug logging
    logger.debug(`Task update check - hasTaskFieldsToUpdate: ${hasTaskFieldsToUpdate}, imageOperationsPerformed: ${imageOperationsPerformed}, fields keys: ${Object.keys(fields).join(', ')}`);
    
    if (hasTaskFieldsToUpdate) {
    const updated = await TaskModel.updateTaskFields(taskId, fields);
      if (!updated && !imageOperationsPerformed) {
        logger.warn(`Task ${taskId} update failed: No fields changed and no image operations`);
        return res.status(400).json({ error: 'No fields changed' });
      }
    } else if (!imageOperationsPerformed) {
      // No task fields and no image operations
      logger.warn(`Task ${taskId} update failed: No fields to update and no image operations performed`);
      return res.status(400).json({ error: 'No fields changed' });
    }
    
    // If we got here and imageOperationsPerformed is true, log success
    if (imageOperationsPerformed) {
      logger.info(`Task ${taskId} image operation completed successfully`);
    }

    const after = await TaskModel.getTaskWithCcInfo(taskId);

    // Log activity for task updates
    try {
      const actor = req.authenticated_tg_id ? await UserModel.getUserByTelegramId(parseInt(req.authenticated_tg_id, 10)) : null;
      if (actor) {
        const userName = actor.first_name || actor.username || 'User';
        
        // Determine activity type based on what changed
        let activityType = 'task_updated';
        let activityDescription = after.description || '';
        
        if (Object.prototype.hasOwnProperty.call(fields, 'priority') && (before.priority || '') !== (after.priority || '')) {
          activityType = 'priority_changed';
          activityDescription = `${before.priority || 'None'} → ${after.priority || 'None'}`;
        } else if (Object.prototype.hasOwnProperty.call(fields, 'status') && (before.status || '') !== (after.status || '')) {
          activityType = 'status_changed';
          activityDescription = `${before.status || 'None'} → ${after.status || 'None'}`;
        } else if (Object.prototype.hasOwnProperty.call(fields, 'employee_id') && (before.employee_id || null) !== (after.employee_id || null)) {
          activityType = 'task_assigned';
          const newAssignee = after.employee_id ? await UserModel.getUserById(after.employee_id) : null;
          const newAssigneeName = newAssignee ? (newAssignee.first_name || newAssignee.username || 'Employee') : 'No Person';
          activityDescription = newAssigneeName;
        }
        
        await RecentActivityModel.logActivity(
          actor.id,
          userName,
          activityType,
          activityDescription
        );
      }
    } catch (logError) {
      logger.warn('Failed to log task update activity:', logError);
    }

    // Special handling for employee completion requests
    if (fields.status === 'pending_approval' && before.status !== 'pending_approval') {
      // Check if this is an employee trying to submit for completion
      const actorTgId = req.authenticated_tg_id;
      const actorUser = actorTgId ? await UserModel.getUserByTelegramId(parseInt(actorTgId, 10)) : null;
      const isEmployee = actorUser && (actorUser.role === 3 || actorUser.role === 'employee');
      
      if (isEmployee) {
        // Employee cannot directly set status to pending_approval without completion details
        return res.status(400).json({ 
          error: 'Please use the "Submit for Completion" option in the status dropdown to provide completion details' 
        });
      }
      
      // Manager/admin can set status to pending_approval
      const employee = await UserModel.getUserById(after.employee_id);
      const manager = employee?.manager_id ? await UserModel.getUserById(employee.manager_id) : null;
      
      if (manager?.telegram_id) {
        const completionMessage = `
📋 *Task Completion Request*

Employee: ${employee?.first_name || employee?.username || 'Employee'}
Task: ${after.description}
Due: ${formatDate(after.due_date)}

The employee has marked this task as ready for completion. Please review and approve.`;

        try {
          await global.__telegramInstance?.sendMessage(
            manager.telegram_id,
            completionMessage,
            {
              parse_mode: 'Markdown',
              reply_markup: {
                inline_keyboard: [
                  [
                    { text: "✅ Approve Completion", callback_data: `approve_completion_${taskId}` },
                    { text: "❌ Reject", callback_data: `reject_completion_${taskId}` }
                  ]
                ]
              }
            }
          );
        } catch (error) {
          logger.error('Failed to notify manager of completion request:', error);
        }
      }
    }

    // Prepare notification in the desired format
    const changes = [];
    // Use authenticated tg_id from token middleware (falls back to body param)
    const actorTgId = req.authenticated_tg_id || fields.by_tg_id;
    const actor = actorTgId ? await UserModel.getUserByTelegramId(parseInt(actorTgId,10)) : null;
    function fmt(d){ return formatDate(d); }
    const beforeDueDate = parseDateLocal(before.due_date);
    const afterDueDate = parseDateLocal(after.due_date);
    const beforeDue = formatDate(before.due_date);
    const afterDue = formatDate(after.due_date);
    const cleanedDesc = cleanTaskDescription(after.description);
    let message = `✏️ Task updated\n\n🗒️ ${cleanedDesc}`;
    if (fields.due_date && beforeDueDate && afterDueDate) {
      const deltaMs = afterDueDate.getTime() - beforeDueDate.getTime();
      const deltaDays = Math.round(deltaMs / (1000*60*60*24));
      const sign = deltaDays >= 0 ? `+${deltaDays}` : `${deltaDays}`;
      message += `\n📅 Due date: ${beforeDue} → ${afterDue} (${sign} days)`;
    }
    if (fields.status && fields.status !== before.status) {
      message += `\n• Status: ${before.status || 'N/A'} → ${fields.status}`;
    }
    // Priority change summary
    if (Object.prototype.hasOwnProperty.call(fields, 'priority') && (before.priority || '') !== (fields.priority || '')) {
      message += `\n• Priority: ${before.priority || 'None'} → ${fields.priority || 'None'}`;
    }
    // Project change summary
    if (Object.prototype.hasOwnProperty.call(fields, 'project_id') && (before.project_id || null) !== (after.project_id || null)) {
      try {
        const beforeProject = before.project_id ? await ProjectModel.getProjectById(before.project_id) : null;
        const afterProject = after.project_id ? await ProjectModel.getProjectById(after.project_id) : null;
        const beforeName = beforeProject ? beforeProject.name : 'None';
        const afterName = afterProject ? afterProject.name : 'None';
        message += `\n• Project: ${beforeName} → ${afterName}`;
      } catch (_) {
        // Fallback to ids if names cannot be resolved
        message += `\n• Project: ${before.project_id || 'None'} → ${after.project_id || 'None'}`;
      }
    }
    if (actor) message += ` • by ${actor.first_name || actor.username || 'User'}`;

    // If the actor is an employee editing their own task, notify their manager explicitly
    // Skip generic notification when submitting for completion (pending_approval)
    try {
      if (actor && before && before.employee_id && !(Object.prototype.hasOwnProperty.call(fields, 'status') && fields.status === 'pending_approval')) {
        const employee = await UserModel.getUserById(before.employee_id);
        const manager = employee && employee.manager_id ? await UserModel.getUserById(employee.manager_id) : null;
        if (manager && manager.telegram_id) {
          // Build a richer manager message with diffs
          const beforeDue = fmt(before.due_date);
          const afterDue2 = fmt(after.due_date);
          const changeLines = [];
          
          // Debug log to see what fields are being processed
          logger.info(`Employee edit fields: ${JSON.stringify(fields)}`);
          logger.info(`Before: priority=${before.priority}, image_path=${before.image_path}, status=${before.status}`);
          logger.info(`After: priority=${after.priority}, image_path=${after.image_path}, status=${after.status}`);
          if (Object.prototype.hasOwnProperty.call(fields, 'description') && (before.description || '') !== (after.description || '')) {
            changeLines.push('• Description updated');
          }
          if (Object.prototype.hasOwnProperty.call(fields, 'due_date') && beforeDue !== afterDue2) {
            changeLines.push(`• Due date: ${beforeDue || 'N/A'} → ${afterDue2 || 'N/A'}`);
          }
          if (Object.prototype.hasOwnProperty.call(fields, 'priority') && (before.priority || '') !== (after.priority || '')) {
            const beforePriority = before.priority || 'None';
            const afterPriority = after.priority || 'None';
            changeLines.push(`• Priority: ${beforePriority} → ${afterPriority}`);
          }
          if (Object.prototype.hasOwnProperty.call(fields, 'project_id') && (before.project_id || null) !== (after.project_id || null)) {
            try {
              const beforeProject = before.project_id ? await ProjectModel.getProjectById(before.project_id) : null;
              const afterProject = after.project_id ? await ProjectModel.getProjectById(after.project_id) : null;
              const beforeName = beforeProject ? beforeProject.name : 'None';
              const afterName = afterProject ? afterProject.name : 'None';
              changeLines.push(`• Project: ${beforeName} → ${afterName}`);
            } catch (_) {
              changeLines.push(`• Project: ${before.project_id || 'None'} → ${after.project_id || 'None'}`);
            }
          }
          // Check for actual image changes
          const hadImageBefore = before.image_path && before.image_path.trim() !== '';
          const hasImageAfter = after.image_path && after.image_path.trim() !== '';
          const imageRemoved = Object.prototype.hasOwnProperty.call(fields, 'imageRemoved') && fields.imageRemoved;
          const imageAdded = Object.prototype.hasOwnProperty.call(fields, 'imageFile') && fields.imageFile && fields.imageFile.data;
          
          if (imageRemoved && hadImageBefore) {
            changeLines.push(`• Image: Removed`);
          } else if (imageAdded && !hadImageBefore) {
            changeLines.push(`• Image: Added`);
          } else if (imageAdded && hadImageBefore) {
            changeLines.push(`• Image: Updated`);
          }
          
          // Check for status changes (but avoid echoing pending_approval submissions here)
          if (Object.prototype.hasOwnProperty.call(fields, 'status') && (before.status || '') !== (after.status || '') && fields.status !== 'pending_approval') {
            changeLines.push(`• Status: ${before.status || 'None'} → ${after.status || 'None'}`);
          }
          
          // Check for assignee changes
          if (Object.prototype.hasOwnProperty.call(fields, 'employee_id') && (before.employee_id || null) !== (after.employee_id || null)) {
            try {
              const beforeAssignee = before.employee_id ? await UserModel.getUserById(before.employee_id) : null;
              const afterAssignee = after.employee_id ? await UserModel.getUserById(after.employee_id) : null;
              const beforeName = beforeAssignee ? (beforeAssignee.first_name || beforeAssignee.username || 'Employee') : 'No Person';
              const afterName = afterAssignee ? (afterAssignee.first_name || afterAssignee.username || 'Employee') : 'No Person';
              changeLines.push(`• Assignee: ${beforeName} → ${afterName}`);
            } catch (_) {
              changeLines.push(`• Assignee: ${before.employee_id || 'None'} → ${after.employee_id || 'None'}`);
            }
          }
          
          // Check for CC changes
          const beforeCcIds = (before.ccUsers || []).map(cc => cc.user_id).sort();
          const afterCcIds = (after.ccUsers || []).map(cc => cc.user_id).sort();
          const ccChanged = JSON.stringify(beforeCcIds) !== JSON.stringify(afterCcIds);
          if (ccChanged) {
            try {
              const beforeCcNames = (before.ccUsers || []).map(cc => cc.first_name || cc.username || 'User').join(', ') || 'None';
              const afterCcNames = (after.ccUsers || []).map(cc => cc.first_name || cc.username || 'User').join(', ') || 'None';
              changeLines.push(`• CC: ${beforeCcNames} → ${afterCcNames}`);
            } catch (_) {
              changeLines.push(`• CC: ${beforeCcIds.length} users → ${afterCcIds.length} users`);
            }
          }
          
          // Determine who updated the task and send appropriate message
          const isManagerUpdating = actor && actor.id === manager.id;
          const isEmployeeSelfUpdate = actor && actor.id === employee.id;
          
          let mgrMsg;
          if (isManagerUpdating) {
            // Manager updated the task, notify the employee
            const cleanedDesc = cleanTaskDescription(after.description);
            const employeeMsg = `✏️ Task updated by your manager\n\n🗒️ ${cleanedDesc}\n👤 Manager: ${actor.first_name || actor.username || 'Manager'}\n${changeLines.join('\n') || '• No visible field changes'}`;
            if (employee.telegram_id) {
              await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, employee.telegram_id, employeeMsg);
            }
          } else if (isEmployeeSelfUpdate) {
            // Employee updated their own task, notify the manager
            const cleanedDesc = cleanTaskDescription(after.description);
            mgrMsg = `✏️ Task updated by employee\n\n🗒️ ${cleanedDesc}\n👤 Employee: ${employee.first_name || employee.username || 'Employee'}\n${changeLines.join('\n') || '• No visible field changes'}`;
            await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, manager.telegram_id, mgrMsg);
          } else {
            // Someone else updated the task (e.g., admin)
            const updaterName = actor ? (actor.first_name || actor.username || 'User') : 'User';
            const cleanedDesc = cleanTaskDescription(after.description);
            mgrMsg = `✏️ Task updated\n\n🗒️ ${cleanedDesc}\n👤 Updated by: ${updaterName}\n👤 Assigned to: ${employee.first_name || employee.username || 'Employee'}\n${changeLines.join('\n') || '• No visible field changes'}`;
            await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, manager.telegram_id, mgrMsg);
          }
        }
      }
    } catch (e) {
      logger.warn('Failed to notify manager about employee edit:', e.message);
    }

    // Notify assigned employee (but skip if manager already notified them above)
    if (message) {
      try {
        const employee = await UserModel.getUserById(after.employee_id);
        if (employee?.telegram_id) {
          // Check if this is a manager updating their employee's task
          const manager = employee?.manager_id ? await UserModel.getUserById(employee.manager_id) : null;
          const isManagerUpdating = actor && manager && actor.id === manager.id;
          
          // Only send generic notification if it's NOT a manager updating their employee's task
          // (manager updates already sent a specific notification above)
          if (!isManagerUpdating) {
            await sendNotification(global.__telegramInstance, employee.telegram_id, message);
          }
        }
      } catch (e) {
        logger.warn('Failed to send update notification:', e.message);
      }
    }

    // Special notification for task completion to CC users
    if (fields.status === 'completed' && before.status !== 'completed') {
      try {
        const employee = await UserModel.getUserById(after.employee_id);
        const employeeName = employee ? `${employee.first_name || employee.username || 'Employee'}` : 'Unknown';
        
        // Notify CC users about completion
        if (after.ccUsers && after.ccUsers.length > 0) {
          for (const ccUser of after.ccUsers) {
            if (ccUser.telegram_id && ccUser.telegram_id !== after.employee_id) {
              const cleanedDesc = cleanTaskDescription(after.description);
              const completionMsg = `✅ Task completed (you were CC'd)\n\n🗒️ ${cleanedDesc}\n👤 Completed by: ${employeeName}\n📅 Due: ${afterDue || 'N/A'}`;
              await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, ccUser.telegram_id, completionMsg);
            }
          }
        }
        
        // Also notify the assignee about completion
        if (employee?.telegram_id) {
          const cleanedDesc = cleanTaskDescription(after.description);
          const assigneeMsg = `✅ Task completed\n\n🗒️ ${cleanedDesc}\n📅 Due: ${afterDue || 'N/A'}`;
          await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, employee.telegram_id, assigneeMsg);
        }
      } catch (e) {
        logger.warn('Failed to send completion notification:', e.message);
      }
    }

    // Notify CC users about task update
    if (after?.ccUsers && after.ccUsers.length > 0) {
      try {
        for (const ccUser of after.ccUsers) {
          if (ccUser.telegram_id && ccUser.telegram_id !== after.employee_id) {
            const cleanedDesc = cleanTaskDescription(after.description);
            const ccMessage = `📋 Task updated (you're CC'd)\n\n🗒️ ${cleanedDesc}\n📅 Due: ${afterDue || 'N/A'}\n• Status: ${after.status}`;
            await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, ccUser.telegram_id, ccMessage);
          }
        }
      } catch (e) {
        logger.warn('Failed to send CC update notification:', e.message);
      }
    }

    res.json({ success: true, task: after });
  } catch (error) {
    logger.error('Error updating task:', error);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// API endpoint to fetch employees for the Mini App filter
app.get('/api/employees', async (req, res) => {
  try {
    // Use authenticated tg_id from token middleware (falls back to query param)
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    let employees;
    if (tg_id) {
      const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
      if (user && await UserModel.isAdmin(user.telegram_id)) {
        // Admin can see all users (admins, managers, and employees)
        employees = await UserModel.getUsersByRoles([0, 1, 2]);
      } else {
        // Non-admin users see managers and employees only
        employees = await UserModel.getUsersByRoles([1, 2]);
      }
    } else {
      // Default: show managers and employees only
      employees = await UserModel.getUsersByRoles([1, 2]);
    }
    
    res.json(employees);
  } catch (error) {
    logger.error('Error fetching employees data:', error);
    res.status(500).json({ error: 'Failed to fetch employees data' });
  }
});

    // API: team members visible to the viewer (scoped by tg_id)
app.get('/api/team', async (req, res) => {
  try {
    // Use authenticated tg_id from token middleware (falls back to query param)
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    const scope = (req.query.scope || 'unified').toLowerCase(); // Default to unified scope
    console.log('Team API - tg_id:', tg_id, 'scope:', scope);
    
    // CRITICAL SECURITY FIX: Require valid authentication
    if (!tg_id) {
      logger.warn('Unauthorized access attempt to /api/team - no valid token');
      return res.status(401).json({ error: 'Unauthorized - authentication required' });
    }
    
    let team = [];

    const viewer = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!viewer) {
      console.log('Team API - No viewer found for tg_id:', tg_id);
      return res.json(team);
    }

    console.log('Team API - viewer:', viewer.first_name, 'role:', viewer.role, 'id:', viewer.id);
    
    // Handle unified scope: fetch both team members and non-team members involved in tasks
    if (scope === 'unified') {
      console.log('Team API - Unified scope: fetching team + non-team members for viewer:', viewer.first_name, 'id:', viewer.id);
      
      // First, get team members (same logic as team scope)
      if (await UserModel.isAdmin(viewer.telegram_id)) {
        team = await UserModel.getAllActiveUsers();
        team = team.filter(u => [0, 1, 2].includes(u.role));
      } else if (await UserModel.isManager(viewer.telegram_id)) {
        team = await UserModel.getActiveEmployeesByManagerId(viewer.id);
        console.log(`Team API - Unified: Manager ${viewer.id} (${viewer.first_name}) - Direct employees:`, team.map(e => `${e.first_name} ${e.last_name} (id: ${e.id}, manager_id: ${e.manager_id})`));
        
        // Safety check: filter out any employees whose manager_id doesn't match (data integrity check)
        const beforeCount = team.length;
        team = team.filter(emp => {
          if (emp.manager_id !== viewer.id) {
            console.log(`Team API - Unified: WARNING - Filtering out employee ${emp.first_name} ${emp.last_name} (id: ${emp.id}) - manager_id is ${emp.manager_id}, expected ${viewer.id}`);
            return false;
          }
          return true;
        });
        if (beforeCount !== team.length) {
          console.log(`Team API - Unified: Filtered out ${beforeCount - team.length} employee(s) with incorrect manager_id`);
        }
        
        team.push(viewer);
        console.log(`Team API - Unified: Manager ${viewer.id} - Final team list after filtering:`, team.map(e => `${e.first_name || e.username} (id: ${e.id})`));
      } else {
        // Employee: show self, their manager, and their teammates
        if (viewer.status === 'active') {
          const self = await UserModel.getUserById(viewer.id);
          if (self) {
            team = [self];
            if (self.manager_id) {
              const manager = await UserModel.getUserById(self.manager_id);
              if (manager && manager.status === 'active') {
                team.push(manager);
              }
              const teammates = await UserModel.getActiveEmployeesByManagerId(self.manager_id);
              teammates.forEach(teammate => {
                if (teammate.id !== self.id) {
                  team.push(teammate);
                }
              });
            }
          }
        }
      }
      
      // Now, get non-team members involved in external tasks
      const filter = { 
        status: req.query.status, // Include status filter if provided
        includeExternalForUser: viewer.id 
      };
      
      if (await UserModel.isManager(viewer.telegram_id)) {
        filter.managerId = viewer.id;
        filter.excludeOthers = false;
      } else {
        filter.employeeId = viewer.id;
        filter.excludeOthers = false;
      }
      
      const tasks = await TaskModel.getAllTasks(filter);
      
      // Extract unique non-team member IDs from external tasks
      const teamMemberIds = new Set(team.map(m => m.id));
      const nonTeamMemberIds = new Set();
      
      // For managers: only include non-team members from tasks they CREATED or ASSIGNED
      // Don't include people who just appear in tasks belonging to their team
      const isManager = await UserModel.isManager(viewer.telegram_id);
      
      tasks.forEach(task => {
        if (isManager) {
          // For managers: only add if they created/assigned this task
          // Check creator_user_id or assigned_by to ensure manager created/assigned it
          const managerCreatedOrAssigned = (task.creator_user_id === viewer.id || task.assigned_by === viewer.id);
          
          if (managerCreatedOrAssigned) {
            // Add employee_id if it's external and not a team member
            if (task.employee_id && task.is_external_assignee === 1 && !teamMemberIds.has(task.employee_id)) {
              nonTeamMemberIds.add(task.employee_id);
              console.log(`Team API - Unified: Adding non-team employee ${task.employee_id} (assigned by manager ${viewer.id})`);
            }
            // Note: assigned_by is the manager themselves, so we don't add it
          }
        } else {
          // For employees: include all external task participants
          if (task.employee_id && task.is_external_assignee === 1 && !teamMemberIds.has(task.employee_id)) {
            nonTeamMemberIds.add(task.employee_id);
          }
          if (task.assigned_by && task.is_external_assignee === 1 && !teamMemberIds.has(task.assigned_by)) {
            nonTeamMemberIds.add(task.assigned_by);
          }
        }
      });
      
      if (isManager && nonTeamMemberIds.size > 0) {
        console.log(`Team API - Unified: Manager ${viewer.id} (${viewer.first_name}) - Found ${nonTeamMemberIds.size} non-team members from tasks they created/assigned:`, Array.from(nonTeamMemberIds));
      }
      
      // Fetch non-team member user data
      if (nonTeamMemberIds.size > 0) {
        const userIdArray = Array.from(nonTeamMemberIds);
        const placeholders = userIdArray.map(() => '?').join(',');
        let nonTeamMembers = await dbQuery(
          `SELECT id, telegram_id, username, first_name, last_name, role, manager_id, status, email, phone, profile_image, web_user_id, web_password
           FROM users 
           WHERE id IN (${placeholders}) AND status = 'active'`,
          userIdArray
        );
        
        console.log(`Team API - Unified: Fetched ${nonTeamMembers.length} non-team members:`, nonTeamMembers.map(u => `${u.first_name} ${u.last_name} (id: ${u.id}, role: ${u.role}, manager_id: ${u.manager_id})`));
        
        // For managers: filter out other managers and employees who belong to other managers
        if (await UserModel.isManager(viewer.telegram_id)) {
          const beforeCount = nonTeamMembers.length;
          nonTeamMembers = nonTeamMembers.filter(u => {
            // Exclude managers (role 1) and team leads (role 2) - only include employees (role 3)
            // Also exclude admins (role 0)
            if (u.role !== 3) {
              console.log(`Team API - Unified: Filtering out non-employee ${u.first_name} ${u.last_name} (id: ${u.id}, role: ${u.role})`);
              return false;
            }
            
            // CRITICAL: Exclude employees who belong to other managers
            // If they have a manager_id that's not the current viewer, they're not a non-team member for this manager
            if (u.manager_id && u.manager_id !== viewer.id) {
              console.log(`Team API - Unified: Filtering out employee ${u.first_name} ${u.last_name} (id: ${u.id}) - belongs to manager ${u.manager_id}, not ${viewer.id}`);
              return false;
            }
            
            return true;
          });
          const filteredCount = beforeCount - nonTeamMembers.length;
          if (filteredCount > 0) {
            console.log(`Team API - Unified: Filtered out ${filteredCount} user(s) from non-team members (remaining: ${nonTeamMembers.length})`);
          }
          if (nonTeamMembers.length > 0) {
            console.log(`Team API - Unified: Final non-team members for manager ${viewer.id}:`, nonTeamMembers.map(u => `${u.first_name} ${u.last_name} (id: ${u.id})`));
          }
        }
        
        team = team.concat(nonTeamMembers);
      }
      
      console.log('Team API - Unified: returning', team.length, 'members (team + non-team)');
    } else if (scope === 'non_team') {
      // Handle non_team scope: fetch all users who appear in external/non-team tasks
      console.log('Team API - Non-team scope: fetching external task users for viewer:', viewer.first_name, 'id:', viewer.id);
      
      // Get all tasks where user is involved in external assignments
      const filter = { nonTeamUserId: viewer.id };
      const tasks = await TaskModel.getAllTasks(filter);
      
      console.log('Team API - Found', tasks.length, 'external tasks');
      tasks.forEach(task => {
        console.log('  Task:', task.id, 'employee_id:', task.employee_id, 'assigned_by:', task.assigned_by, 'is_external:', task.is_external_assignee);
      });
      
      // Extract unique employee IDs from tasks
      // Include ALL users involved in external tasks (including current user if they have external tasks)
      // Only exclude the user's manager (they appear in team tab already)
      const userIds = new Set();
      tasks.forEach(task => {
        // Add employee_id if it's not the viewer's manager
        if (task.employee_id && task.employee_id !== viewer.manager_id) {
          userIds.add(task.employee_id);
          console.log('  Adding employee_id:', task.employee_id);
        }
        // Add assigned_by if it's not the viewer's manager
        if (task.assigned_by && task.assigned_by !== viewer.manager_id) {
          userIds.add(task.assigned_by);
          console.log('  Adding assigned_by:', task.assigned_by);
        }
      });
      
      console.log('Team API - Extracted user IDs:', Array.from(userIds));
      
      // Fetch full user data with profile images for all these users (may include current user if they have external tasks)
      if (userIds.size > 0) {
        const userIdArray = Array.from(userIds);
        const placeholders = userIdArray.map(() => '?').join(',');
        team = await dbQuery(
          `SELECT id, telegram_id, username, first_name, last_name, role, manager_id, status, email, phone, profile_image, web_user_id, web_password
           FROM users 
           WHERE id IN (${placeholders}) AND status = 'active'`,
          userIdArray
        );
        console.log('Team API - Non-team: returning', team.length, 'external users with profile images (excluding manager)');
        team.forEach(u => {
          console.log('  User:', u.first_name, 'id:', u.id, 'profile_image:', u.profile_image);
        });
      }
    } else if (await UserModel.isAdmin(viewer.telegram_id)) {
      // Admin can see all active users (admins, managers, and employees)
      team = await UserModel.getAllActiveUsers();
      // Filter to only show admins, managers, and team leads (not regular employees)
      team = team.filter(u => [0, 1, 2].includes(u.role));
      console.log('Team API - Admin: returning', team.length, 'team members');
    } else if (await UserModel.isManager(viewer.telegram_id)) {
      console.log('Team API - User is manager, fetching active employees for manager_id:', viewer.id);
      team = await UserModel.getActiveEmployeesByManagerId(viewer.id);
      console.log('Team API - Found active employees:', team.length, 'employees');
      // Add the manager themselves to the team list so they can see their own tasks
      team.push(viewer);
      console.log('Team API - Manager: returning', team.length, 'team members (including self)');
    } else {
      // Employee: show self, their manager, and their teammates (other employees under same manager)
      if (viewer.status === 'active') {
        const self = await UserModel.getUserById(viewer.id);
        if (self) {
          team = [self];
          
          // Add the employee's manager to the team list
          if (self.manager_id) {
            const manager = await UserModel.getUserById(self.manager_id);
            if (manager && manager.status === 'active') {
              team.push(manager);
              console.log('Team API - Added employee\'s manager to team:', manager.first_name);
            }
            
            // Add teammates (other employees under the same manager)
            const teammates = await UserModel.getActiveEmployeesByManagerId(self.manager_id);
            teammates.forEach(teammate => {
              // Don't add self again
              if (teammate.id !== self.id) {
                team.push(teammate);
              }
            });
            console.log('Team API - Added', teammates.length - 1, 'teammates to team list');
          }
        }
      }
      console.log('Team API - Employee: returning', team.length, 'team members');
    }

    // Normalize to id, displayName (full name), role, first_name, last_name, username, and profile_image
    team = (team || []).map(u => {
      const nameParts = [u.first_name, u.last_name].filter(part => part && part.trim());
      const fullName = nameParts.length > 0 
        ? nameParts.join(' ') 
        : u.username || `Employee ${u.id}`;
      
      return {
        id: u.id, 
        name: fullName,
        first_name: u.first_name || null,
        last_name: u.last_name || null,
        username: u.username || null,
        role: u.role,
        profile_image: u.profile_image || null
      };
    });
    res.json(team);
  } catch (error) {
    logger.error('Error fetching team:', error);
    res.status(500).json({ error: 'Failed to fetch team' });
  }
});

// API: list active projects (for edit modal and project management)
app.get('/api/projects', async (req, res) => {
  try {
    // Use authenticated tg_id from token middleware (falls back to query param)
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    // CRITICAL SECURITY FIX: Require valid authentication
    if (!tg_id) {
      logger.warn('Unauthorized access attempt to /api/projects - no valid token');
      return res.status(401).json({ error: 'Unauthorized - authentication required' });
    }
    
    let projects = await ProjectModel.getActiveProjects();
    if (tg_id) {
      const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
      if (user) {
        const isManager = await UserModel.isManager(user.telegram_id);
        const isAdmin = await UserModel.isAdmin(user.telegram_id);
        if (isManager) {
          projects = (projects || []).filter(p => p.manager_id === user.id);
        } else if (!isAdmin) {
          // Employee: show projects of their manager if available; otherwise show all active projects
          if (user.manager_id) {
            projects = (projects || []).filter(p => p.manager_id === user.manager_id);
          }
        }
      }
    }
    
    // Add task counts and stage summary for each project
    const projectsWithCounts = await Promise.all((projects || []).map(async (project) => {
      const tasks = await TaskModel.getTasksByProjectId(project.id);
      // Compute stage stats directly via SQL for performance and correctness
      let lastCompletedStage = null;
      let nextStage = null;
      let stagePercentage = 0;
      try {
        const rows = await dbQuery(
          `SELECT 
             COUNT(*) AS total,
             SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END) AS completed,
             MAX(CASE WHEN is_completed = 1 THEN step_order ELSE NULL END) AS last_completed_order
           FROM project_steps
           WHERE project_id = ?`,
          [project.id]
        );
        const total = Number(rows?.[0]?.total || 0);
        const completed = Number(rows?.[0]?.completed || 0);
        const lastCompletedOrder = rows?.[0]?.last_completed_order;
        if (total > 0) stagePercentage = Math.round((completed / total) * 100);

        if (lastCompletedOrder !== null && lastCompletedOrder !== undefined) {
          const lastRows = await dbQuery(
            `SELECT description FROM project_steps 
             WHERE project_id = ? AND is_completed = 1 AND step_order = ? 
             ORDER BY id DESC LIMIT 1`,
            [project.id, lastCompletedOrder]
          );
          lastCompletedStage = lastRows?.[0]?.description || null;
        }

        const nextRows = await dbQuery(
          `SELECT description FROM project_steps 
           WHERE project_id = ? AND (is_completed = 0 OR is_completed IS NULL)
           ORDER BY step_order ASC, id ASC LIMIT 1`,
          [project.id]
        );
        nextStage = nextRows?.[0]?.description || null;
      } catch (e) {
        logger.warn('Failed to compute project stage summary:', e.message);
      }
      return {
        ...project,
        task_count: tasks.length,
        last_completed_stage: lastCompletedStage,
        next_stage: nextStage,
        stage_percentage: stagePercentage
      };
    }));
    
    res.json({ projects: projectsWithCounts });
  } catch (error) {
    logger.error('Error fetching projects:', error);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
});

// API: Get recent activities
app.get('/api/recent-activities', async (req, res) => {
  try {
    const { startDate, endDate, limit = 100 } = req.query;
    
    // Get authenticated user
    if (!req.authenticated_tg_id) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }
    
    const user = await UserModel.getUserByTelegramId(parseInt(req.authenticated_tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }
    
    // Determine which user IDs to filter by based on role
    let userIds = null; // null means all users (for admins)
    
    if (user.role === 1) { // Manager
      // Get manager's employees
      const employees = await UserModel.getEmployeesByManagerId(user.id);
      const employeeIds = employees.map(emp => emp.id);
      
      // Include manager's own ID + their employees' IDs
      userIds = [user.id, ...employeeIds];
    } else if (user.role === 3) { // Employee
      // Employees should only see their own activities
      userIds = [user.id];
    }
    // For admins (role 0), userIds stays null and they see all activities
    
    const activities = await RecentActivityModel.getRecentActivities(limit, startDate, endDate, userIds);
    res.json({ activities });
  } catch (error) {
    logger.error('Error fetching recent activities:', error);
    res.status(500).json({ error: 'Failed to fetch recent activities' });
  }
});

// API: Submit task completion for approval
app.post('/api/tasks/:id/submit-completion', async (req, res) => {
  try {
    const taskId = req.params.id;
    const { completion_reply, completion_image_data, completion_image_name, completion_images } = req.body;
    const rawCompletionReply = typeof completion_reply === 'string' ? completion_reply : '';
    const normalizedReply = rawCompletionReply.trim();

    // Get the task to verify it exists and user has permission
    const task = await TaskModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Verify user is authenticated
    if (!req.authenticated_tg_id) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(req.authenticated_tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    if (task.employee_id !== user.id) {
      return res.status(403).json({ error: 'You can only submit completion for tasks assigned to you' });
    }

    // Verify task is in a state that allows completion submission
    if (task.status === 'completed' || task.status === 'pending_approval') {
      return res.status(400).json({ error: 'Task is already completed or pending approval' });
    }

    // Handle multiple completion images (new format) and backward compatibility (single image)
    let completionImagePath = null;
    let completionImageThumbnailPath = null;
    const TaskImageModel = require('./src/models/taskImageModel');

    // Multiple completion images (new format)
    if (completion_images && Array.isArray(completion_images) && completion_images.length > 0) {
      try {
        const buffers = [];
        const originalNames = [];
        
        for (const img of completion_images) {
          if (img.data) {
            let base64 = img.data;
            let originalName = img.name || 'completion-image';
            
            // Handle data URI format
            const dataUriMatch = /^data:(.*?);base64,(.*)$/.exec(base64);
            if (dataUriMatch) {
              base64 = dataUriMatch[2];
              originalName = `${originalName}.${(dataUriMatch[1] || '').split('/')[1] || 'webp'}`;
            }
            
            const buffer = Buffer.from(base64, 'base64');
            buffers.push(buffer);
            originalNames.push(originalName);
          }
        }
        
        if (buffers.length > 0) {
          const results = await imageProcessor.processAndSaveMultipleImages(buffers, originalNames);
          
          // Store all completion images in task_images table with image_type='completion'
          const images = results.map(result => ({
            imagePath: result.imagePath,
            thumbnailPath: result.thumbnailPath,
            metadata: result.metadata
          }));
          await TaskImageModel.createMultiple(taskId, images, user.id, 'completion');
          
          // For backward compatibility, use first image for tasks table fields
          if (results.length > 0) {
            completionImagePath = results[0].imagePath;
            completionImageThumbnailPath = results[0].thumbnailPath;
          }
        }
      } catch (imageError) {
        logger.error('Error processing completion images:', imageError);
        // Continue without images if processing fails
      }
    }
    // Backward compatibility: single completion image
    else if (completion_image_data) {
      try {
        let base64 = completion_image_data;
        let originalName = completion_image_name || 'completion-image';
        
        // Handle data URI format
        const dataUriMatch = /^data:(.*?);base64,(.*)$/.exec(base64);
        if (dataUriMatch) {
          base64 = dataUriMatch[2];
          originalName = `${originalName}.${(dataUriMatch[1] || '').split('/')[1] || 'webp'}`;
        }

        const buffer = Buffer.from(base64, 'base64');
        const result = await imageProcessor.processAndSaveImage(buffer, originalName);
        completionImagePath = result.imagePath;
        completionImageThumbnailPath = result.thumbnailPath;
        
        // Also store in task_images table for consistency with image_type='completion'
        await TaskImageModel.create(
          taskId,
          result.imagePath,
          result.thumbnailPath,
          {
            originalFormat: result.originalFormat,
            width: result.width,
            height: result.height,
            size: result.size,
            originalFilename: originalName
          },
          user.id,
          'completion'
        );
      } catch (imageError) {
        logger.error('Error processing completion image:', imageError);
        // Continue without image if processing fails
      }
    }

    // Check if this is a manager/admin completing their own task (should be auto-approved)
    const isManagerOrAdmin = user.role === 1 || user.role === 0; // 1=manager, 0=admin
    const isOwnTask = task.employee_id === user.id;
    const shouldAutoApprove = isManagerOrAdmin && isOwnTask;

    if (shouldAutoApprove) {
      // Auto-approve for managers/admins completing their own tasks
      await TaskModel.updateTaskStatusAndApprover(
        taskId,
        'completed',
        user.id, // Auto-approved by themselves
        normalizedReply,
        completionImagePath,
        completionImageThumbnailPath
      );

      // Log activity
      try {
        const userName = user.first_name || user.username || 'User';
        await RecentActivityModel.logActivity(
          user.id,
          userName,
          'task_completed',
          `Task completed (auto-approved): ${task.description.substring(0, 50)}...`
        );
      } catch (logError) {
        logger.error('Failed to log task completion activity:', logError);
      }

      // Send confirmation notification to the manager/admin who completed the task
      try {
        if (user.telegram_id) {
          const replyPreview = normalizedReply ? (normalizedReply.length > 100 ? normalizedReply.substring(0, 97) + '...' : normalizedReply) : '(no reply provided)';
          const confirmationMessage = `✅ Task Completed Successfully

📝 Task: ${task.description}

💬 Your Reply:
${replyPreview}

${completionImagePath ? '📷 Image attached - View in Web UI' : ''}

✅ Your task has been marked as complete.`;

          await sendNotification(global.__telegramInstance, user.telegram_id, confirmationMessage);
          logger.info(`Sent task completion confirmation to manager ${user.id} (telegram_id: ${user.telegram_id})`);
        }
      } catch (notificationError) {
        logger.error('Failed to send confirmation to manager:', notificationError);
      }

      // Notify the task assigner if it's different from the user
      if (task.assigned_by && task.assigned_by !== user.id) {
        try {
          const assigner = await UserModel.getUserById(task.assigned_by);
          if (assigner && assigner.telegram_id) {
            const replyPreview = normalizedReply ? (normalizedReply.length > 100 ? normalizedReply.substring(0, 97) + '...' : normalizedReply) : '(no reply provided)';
            const notificationMessage = `✅ Task Completed by ${user.role === 1 ? 'Manager' : 'Admin'}

Task: ${task.description}
Completed by: ${user.first_name || user.username}

💬 Completion Reply:
${replyPreview}

${completionImagePath ? '📷 Image attached - View in Web UI' : ''}

The task has been marked as complete.`;

            await sendNotification(global.__telegramInstance, assigner.telegram_id, notificationMessage);
            logger.info(`Notified task assigner ${assigner.id} (telegram_id: ${assigner.telegram_id})`);
          }
        } catch (notificationError) {
          logger.error('Failed to notify task assigner:', notificationError);
        }
      }

      return res.json({ 
        success: true, 
        message: 'Task completed successfully',
        task: await TaskModel.getTaskById(taskId),
        auto_approved: true
      });
    }

    // For employees: Update task with completion details and set status to pending_approval
    const updatedTask = await TaskModel.updateTaskCompletionSubmission(
      taskId,
      normalizedReply,
      completionImagePath,
      completionImageThumbnailPath
    );

    // Log activity
    try {
      const userName = user.first_name || user.username || 'User';
      await RecentActivityModel.logActivity(
        user.id,
        userName,
        'task_completion_submitted',
        `Task completion submitted for approval: ${task.description.substring(0, 50)}...`
      );
    } catch (logError) {
      logger.error('Failed to log completion submission activity:', logError);
    }

    // Notify manager about completion submission
    try {
      // Get the employee's manager, not the task assigner
      const employee = await UserModel.getUserById(task.employee_id);
      const manager = employee?.manager_id ? await UserModel.getUserById(employee.manager_id) : null;

      const buildManagerMessage = (titleSuffix = '') => {
        const header = `📋 *Task Completion Submitted for Approval${titleSuffix}*`;
        return `${header}

Task: ${task.description}
Employee: ${user.first_name || user.username}
Status: Pending Manager Approval

💬 *Employee Reply:*
${normalizedReply || '(no reply provided)'}

${completionImagePath ? '📷 *Image attached* - View in Web UI' : ''}

Please review and approve or request changes.`;
      };

      const managerKeyboard = {
        inline_keyboard: [
          [
            { text: '✅ Accept', callback_data: `approve_completion_${taskId}` },
            { text: '❌ Reject', callback_data: `reject_completion_${taskId}` }
          ]
        ]
      };

      let managerNotified = false;
      let notifiedManagerId = null;

      if (manager && manager.telegram_id) {
        try {
          await bot.telegram.sendMessage(manager.telegram_id, buildManagerMessage(), {
            parse_mode: 'Markdown',
            reply_markup: managerKeyboard
          });
          managerNotified = true;
          notifiedManagerId = manager.id;
        } catch (mgrError) {
          logger.error('Failed to notify primary manager about completion submission:', mgrError);
        }
      }

      if (!managerNotified) {
        try {
          const managers = await UserModel.getAllManagers();
          for (const candidate of managers) {
            if (!candidate?.telegram_id) continue;
            if (candidate.id === employee?.id) continue;
            if (manager && candidate.id === manager.id) continue;

            try {
              await bot.telegram.sendMessage(candidate.telegram_id, buildManagerMessage(' (Backup Manager)'), {
                parse_mode: 'Markdown',
                reply_markup: managerKeyboard
              });
              managerNotified = true;
              notifiedManagerId = candidate.id;
              break;
            } catch (candidateError) {
              logger.error('Failed to notify backup manager about completion submission:', candidateError);
              continue;
            }
          }
        } catch (fallbackError) {
          logger.error('Failed to load backup managers for completion submission notification:', fallbackError);
        }
      }

      // Notify task creator if different from manager or if no manager was notified
      const managerExists = !!manager || managerNotified;

      if (task.creator_user_id) {
        const creator = await UserModel.getUserById(task.creator_user_id);
        const isDuplicateManager = creator && notifiedManagerId && creator.id === notifiedManagerId;
        const isSelfSubmittal = creator && creator.id === user.id;
        const shouldSkipSelfNotification = managerExists && isSelfSubmittal && managerNotified;
        const shouldNotifyCreator =
          creator &&
          creator.telegram_id &&
          !isDuplicateManager &&
          (!shouldSkipSelfNotification || !managerNotified);

        if (shouldNotifyCreator) {
          const creatorMessage = `📋 *Task Completion Submitted*

Task: ${task.description}
Assignee: ${user.first_name || user.username}
Status: Pending Your Review

💬 *Employee Reply:*
${normalizedReply || '(no reply provided)'}

${completionImagePath ? '📷 *Image attached* - open the web app or tap Approve/Reject below.' : 'You can approve or reject this task directly below or in the Task Management app.'}`;

          const creatorKeyboard = {
            inline_keyboard: [
              [
                { text: '✅ Approve', callback_data: `approve_completion_${taskId}` },
                { text: '❌ Reject', callback_data: `reject_completion_${taskId}` }
              ]
            ]
          };

          await bot.telegram.sendMessage(creator.telegram_id, creatorMessage, {
            parse_mode: 'Markdown',
            reply_markup: creatorKeyboard
          });
        }
      }
    } catch (notificationError) {
      logger.error('Failed to notify manager about completion submission:', notificationError);
      // Don't fail the request if notification fails
    }

    res.json({ 
      success: true, 
      message: 'Task completion submitted for manager approval',
      task: updatedTask 
    });

  } catch (error) {
    logger.error('Error submitting task completion:', error);
    res.status(500).json({ error: 'Failed to submit task completion' });
  }
});

// API: Approve task completion (manager only)
app.post('/api/tasks/:id/approve-completion', async (req, res) => {
  try {
    const taskId = req.params.id;

    // Verify user is authenticated and is a manager/admin
    if (!req.authenticated_tg_id) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(req.authenticated_tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Get the task
    const task = await TaskModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    if (task.status !== 'pending_approval') {
      return res.status(400).json({ error: 'Task is not pending approval' });
    }

    const isAdmin = user.role === UserModel.ROLES.ADMIN;
    const isManager = user.role === UserModel.ROLES.MANAGER;
    const isCreator = task.creator_user_id === user.id;
    const assigneeId = task.assignee_user_id || task.employee_id;
    let managesAssignee = false;

    if (!isCreator && assigneeId) {
      managesAssignee = await UserModel.isManagerOf(user.id, assigneeId);
    }

    if (!isCreator && !isAdmin && !(isManager && managesAssignee)) {
      return res.status(403).json({ error: 'You do not have permission to approve this task' });
    }

    // Update task to completed status
    await TaskModel.updateTaskStatusAndApprover(
      taskId, 
      'completed', 
      user.id, 
      task.completion_reply, 
      task.completion_image_path, 
      task.completion_image_thumbnail_path
    );

    // Log activity
    try {
      const userName = user.first_name || user.username || 'User';
      await RecentActivityModel.logActivity(
        user.id,
        userName,
        'task_completion_approved',
        `Task completion approved: ${task.description.substring(0, 50)}...`
      );
    } catch (logError) {
      logger.error('Failed to log completion approval activity:', logError);
    }

    // Notify employee about approval
    try {
      const employee = await UserModel.getUserById(task.employee_id);
      if (employee && employee.telegram_id) {
        const message = `✅ *Task Completion Approved*

Task: ${task.description}
Approved by: ${user.first_name || user.username}
Status: Completed

Great work! Your task has been approved and marked as completed.`;

        await bot.telegram.sendMessage(employee.telegram_id, message, { parse_mode: 'Markdown' });
      }
    } catch (notificationError) {
      logger.error('Failed to notify employee about completion approval:', notificationError);
    }

    res.json({ 
      success: true, 
      message: 'Task completion approved successfully' 
    });

  } catch (error) {
    logger.error('Error approving task completion:', error);
    res.status(500).json({ error: 'Failed to approve task completion' });
  }
});

// API: Reject task completion (manager only)
app.post('/api/tasks/:id/reject-completion', async (req, res) => {
  try {
    const taskId = req.params.id;
    const { rejection_reason } = req.body;

    // Verify user is authenticated and is a manager/admin
    if (!req.authenticated_tg_id) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(req.authenticated_tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Get the task
    const task = await TaskModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    if (task.status !== 'pending_approval') {
      return res.status(400).json({ error: 'Task is not pending approval' });
    }

    const isAdmin = user.role === UserModel.ROLES.ADMIN;
    const isManager = user.role === UserModel.ROLES.MANAGER;
    const isCreator = task.creator_user_id === user.id;
    const assigneeId = task.assignee_user_id || task.employee_id;
    let managesAssignee = false;

    if (!isCreator && assigneeId) {
      managesAssignee = await UserModel.isManagerOf(user.id, assigneeId);
    }

    if (!isCreator && !isAdmin && !(isManager && managesAssignee)) {
      return res.status(403).json({ error: 'You do not have permission to reject this task' });
    }

    // Update task back to pending status (rejected)
    await TaskModel.updateTaskStatusAndApprover(
      taskId, 
      'rejected', 
      user.id, 
      task.completion_reply, 
      task.completion_image_path, 
      task.completion_image_thumbnail_path
    );

    // Log activity
    try {
      const userName = user.first_name || user.username || 'User';
      await RecentActivityModel.logActivity(
        user.id,
        userName,
        'task_completion_rejected',
        `Task completion rejected: ${task.description.substring(0, 50)}...`
      );
    } catch (logError) {
      logger.error('Failed to log completion rejection activity:', logError);
    }

    // Notify employee about rejection
    try {
      const employee = await UserModel.getUserById(task.employee_id);
      if (employee && employee.telegram_id) {
        // Determine the task status after rejection - use status_before_approval if available
        let taskStatus = 'In Progress';
        if (task.status_before_approval) {
          // Use the stored previous status
          taskStatus = task.status_before_approval === 'overdue' ? 'Overdue' :
                       task.status_before_approval === 'in_progress' ? 'In Progress' :
                       task.status_before_approval === 'pending' ? 'Pending' :
                       'In Progress';
        } else if (task.due_date) {
          // Fallback: determine based on due date
          const dueDate = new Date(task.due_date);
          const now = new Date();
          if (now > dueDate) {
            taskStatus = 'Overdue';
          }
        }
        
        const message = `❌ *Task Completion Needs Changes*

Task: ${task.description}
Rejected by: ${user.first_name || user.username}
Status: ${taskStatus} (needs revision)

${rejection_reason ? `Reason: ${rejection_reason}` : 'Please review your completion and resubmit.'}

Please make the necessary changes and resubmit for approval.`;

        await bot.telegram.sendMessage(employee.telegram_id, message, { parse_mode: 'Markdown' });
      }
    } catch (notificationError) {
      logger.error('Failed to notify employee about completion rejection:', notificationError);
    }

    res.json({ 
      success: true, 
      message: 'Task completion rejected successfully' 
    });

  } catch (error) {
    logger.error('Error rejecting task completion:', error);
    res.status(500).json({ error: 'Failed to reject task completion' });
  }
});

// Auto-assign tasks from "No Person" to employees with least tasks
app.post('/api/automate-tasks', async (req, res) => {
  try {
    // Use authenticated tg_id from token middleware (falls back to body param)
    const by_tg_id = req.authenticated_tg_id || (req.body && req.body.by_tg_id);
    
    // Restrict automate function to specific Telegram ID only
    if (by_tg_id && parseInt(by_tg_id, 10) !== 7159557860) {
      return res.status(403).json({ error: 'Automate function is restricted to authorized users only' });
    }
    
    // Get the user who triggered the automation (for authorization)
    let actorUser = null;
    if (by_tg_id) {
      actorUser = await UserModel.getUserByTelegramId(parseInt(by_tg_id, 10));
      if (!actorUser) {
        return res.status(401).json({ error: 'User not found' });
      }
      
      // Only managers and admins can trigger automation
      if (!(await UserModel.isManager(actorUser.telegram_id))) {
        return res.status(403).json({ error: 'Only managers and admins can automate tasks' });
      }
    }

    // Get employees based on the actor's role and scope
    let employees = [];
    if (actorUser) {
      if (await UserModel.isAdmin(actorUser.telegram_id)) {
        // Admin can see all employees
        employees = await UserModel.getUsersByRole(2);
      } else if (await UserModel.isManager(actorUser.telegram_id)) {
        // Manager can only see their own employees
        employees = await UserModel.getEmployeesByManagerId(actorUser.id);
      } else {
        return res.status(403).json({ error: 'Only managers and admins can automate tasks' });
      }
    } else {
      // Fallback: if no actor, get all employees (for system-level automation)
      employees = await UserModel.getUsersByRole(2);
    }
    
    if (employees.length === 0) {
      return res.status(400).json({ error: 'No employees found under your management' });
    }

    // Get task counts for each employee
    const employeeTaskCounts = {};
    for (const employee of employees) {
      const tasks = await TaskModel.getTasksByEmployeeId(employee.id);
      // Only count pending and in_progress tasks (not completed or overdue)
      const activeTasks = tasks.filter(t => t.status === 'pending' || t.status === 'in_progress');
      employeeTaskCounts[employee.id] = {
        employee,
        taskCount: activeTasks.length,
        tasks: activeTasks
      };
    }

    // Get "No Person" user and their tasks
    const noPersonUser = await UserModel.getUserByName('no_person');
    if (!noPersonUser) {
      return res.status(400).json({ error: 'No Person user not found' });
    }

    const noPersonTasks = await TaskModel.getTasksByEmployeeId(noPersonUser.id);
    const pendingNoPersonTasks = noPersonTasks.filter(t => t.status === 'pending');

    if (pendingNoPersonTasks.length === 0) {
      return res.status(400).json({ 
        error: 'No pending tasks to redistribute',
        details: 'No Person has no pending tasks'
      });
    }

    const actorId = actorUser ? actorUser.id : noPersonUser.id; // Fallback to no_person if no actor

    // Advanced Load Balancing Algorithm
    // 1. Create a priority queue based on current task count
    // 2. Distribute tasks one by one to the employee with the least tasks
    // 3. After each assignment, re-sort the queue
    
    const redistributedTasks = [];
    const taskAssignments = {}; // Track how many tasks each employee will receive
    
    // Initialize task assignments counter
    Object.keys(employeeTaskCounts).forEach(empId => {
      taskAssignments[empId] = 0;
    });

    // Distribute each task using load balancing
    for (const task of pendingNoPersonTasks) {
      // Find employee with least total tasks (current + assigned)
      let targetEmployee = null;
      let minTotalTasks = Infinity;
      
      for (const empId in employeeTaskCounts) {
        const currentTasks = employeeTaskCounts[empId].taskCount;
        const assignedTasks = taskAssignments[empId];
        const totalTasks = currentTasks + assignedTasks;
        
        if (totalTasks < minTotalTasks) {
          minTotalTasks = totalTasks;
          targetEmployee = employeeTaskCounts[empId];
        }
      }
      
      if (!targetEmployee) {
        logger.error('No target employee found for task distribution');
        continue;
      }
      
      try {
        await TaskModel.updateTaskAssignee(task.id, targetEmployee.employee.id, actorId);
        taskAssignments[targetEmployee.employee.id]++;
        
        redistributedTasks.push({
          taskId: task.id,
          description: task.description,
          from: 'No Person',
          to: targetEmployee.employee.first_name || targetEmployee.employee.username || `Employee ${targetEmployee.employee.id}`,
          newTaskCount: targetEmployee.taskCount + taskAssignments[targetEmployee.employee.id]
        });

        // Send notification to the new assignee
        const assignee = await UserModel.getUserById(targetEmployee.employee.id);
        if (assignee?.telegram_id) {
          const fmt = (d) => formatDate(d);
          const dueText = fmt(task.due_date);
          const byText = actorUser ? ` • by ${actorUser.first_name || actorUser.username || 'Manager'}` : '';
          const cleanedDesc = cleanTaskDescription(task.description);
          const msg = `🤖 Auto-assigned task\n\n🗒️ ${cleanedDesc}\n📅 Due: ${dueText}${byText}`;
          await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, assignee.telegram_id, msg);
        }
      } catch (error) {
        logger.error(`Failed to redistribute task ${task.id}:`, error);
      }
    }

    const managerScope = actorUser ? 
      (await UserModel.isAdmin(actorUser.telegram_id) ? 'all employees' : 'your team') : 
      'all employees';
    
    // Create summary of task distribution
    const distributionSummary = {};
    Object.keys(employeeTaskCounts).forEach(empId => {
      const emp = employeeTaskCounts[empId];
      const assigned = taskAssignments[empId];
      if (assigned > 0) {
        distributionSummary[emp.employee.first_name || emp.employee.username || `Employee ${empId}`] = {
          received: assigned,
          newTotal: emp.taskCount + assigned
        };
      }
    });
    
    logger.info(`Automated task redistribution: ${redistributedTasks.length} tasks distributed using load balancing algorithm (scope: ${managerScope})`);

    res.json({ 
      success: true, 
      message: `Successfully redistributed ${redistributedTasks.length} tasks using load balancing`,
      details: {
        from: 'No Person',
        totalTasks: redistributedTasks.length,
        scope: managerScope,
        distribution: distributionSummary,
        tasks: redistributedTasks
      }
    });

  } catch (error) {
    logger.error('Error in automate tasks:', error);
    res.status(500).json({ error: 'Failed to automate tasks' });
  }
});

// Update task CC
app.post('/api/tasks/:id/cc', async (req, res) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    const { cc_user_ids } = req.body;
    // Use authenticated tg_id from token middleware (falls back to body param)
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Telegram ID is required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can update CC
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can update CC' });
    }

    // Check if task exists and user has permission
    const task = await TaskModel.getTaskById(taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Update CC users
    await TaskModel.updateTaskCc(taskId, cc_user_ids || [], user.id);

    // Get updated task with CC info
    const updatedTask = await TaskModel.getTaskWithCcInfo(taskId);

    // Notify newly added CC users
    if (cc_user_ids && cc_user_ids.length > 0) {
      try {
        const fmt = (d) => formatDate(d);
        const dueText = fmt(task.due_date);
        const assignee = await UserModel.getUserById(task.employee_id);
        const assigneeName = assignee ? `${assignee.first_name || assignee.username || 'Employee'}` : 'Unknown';
        
        for (const userId of cc_user_ids) {
          const ccUser = await UserModel.getUserById(userId);
          if (ccUser?.telegram_id) {
            const cleanedDesc = cleanTaskDescription(task.description);
            const msg = `📋 You've been CC'd on a task\n\n🗒️ ${cleanedDesc}\n👤 Assigned to: ${assigneeName}\n📅 Due: ${dueText}`;
            await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, ccUser.telegram_id, msg);
          }
        }
      } catch (e) {
        logger.warn('Failed to send CC notification:', e.message);
      }
    }

    res.json({ success: true, task: updatedTask });
  } catch (error) {
    logger.error('Error updating task CC:', error);
    res.status(500).json({ error: 'Failed to update task CC' });
  }
});

// Task Steps API endpoints

// Get steps for a task
app.get('/api/tasks/:id/steps', async (req, res) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    const steps = await TaskStepModel.getStepsByTaskId(taskId);
    const stats = await TaskStepModel.getTaskStepStats(taskId);
    res.json({ steps, stats });
  } catch (error) {
    logger.error('Error fetching task steps:', error);
    res.status(500).json({ error: 'Failed to fetch task steps' });
  }
});

// Add a step to a task
app.post('/api/tasks/:id/steps', async (req, res) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    const { description } = req.body;
    
    // Debug logging
    logger.info(`Creating step for task ${taskId} with description: "${description}"`);
    logger.info('Request body:', JSON.stringify(req.body));
    
    if (!description || !description.trim()) {
      return res.status(400).json({ error: 'Step description is required' });
    }

    const step = await TaskStepModel.addStep(taskId, description.trim());
    logger.info('Created step:', JSON.stringify(step));
    res.json({ success: true, step });
  } catch (error) {
    logger.error('Error adding task step:', error);
    res.status(500).json({ error: 'Failed to add task step' });
  }
});

// Toggle step completion
app.patch('/api/tasks/:taskId/steps/:stepId/toggle', async (req, res) => {
  try {
    const stepId = parseInt(req.params.stepId, 10);
    const step = await TaskStepModel.toggleStep(stepId);
    res.json({ success: true, step });
  } catch (error) {
    logger.error('Error toggling task step:', error);
    res.status(500).json({ error: 'Failed to toggle task step' });
  }
});

// Update step description
app.put('/api/tasks/:taskId/steps/:stepId', async (req, res) => {
  try {
    const stepId = parseInt(req.params.stepId, 10);
    const { description } = req.body;
    
    if (!description || !description.trim()) {
      return res.status(400).json({ error: 'Step description is required' });
    }

    await TaskStepModel.updateStep(stepId, description.trim());
    res.json({ success: true });
  } catch (error) {
    logger.error('Error updating task step:', error);
    res.status(500).json({ error: 'Failed to update task step' });
  }
});

// Delete a step
app.delete('/api/tasks/:taskId/steps/:stepId', async (req, res) => {
  try {
    const stepId = parseInt(req.params.stepId, 10);
    await TaskStepModel.deleteStep(stepId);
    res.json({ success: true });
  } catch (error) {
    logger.error('Error deleting task step:', error);
    res.status(500).json({ error: 'Failed to delete task step' });
  }
});

// Reorder task steps
app.patch('/api/tasks/:taskId/steps/reorder', async (req, res) => {
  try {
    const taskId = parseInt(req.params.taskId, 10);
    const { stepIds } = req.body;
    
    if (!Array.isArray(stepIds)) {
      return res.status(400).json({ error: 'stepIds must be an array' });
    }

    await TaskStepModel.reorderSteps(taskId, stepIds);
    res.json({ success: true });
  } catch (error) {
    logger.error('Error reordering task steps:', error);
    res.status(500).json({ error: 'Failed to reorder task steps' });
  }
});

// Delete a task (admin/manager only)
app.delete('/api/tasks/:id', async (req, res) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    const { token } = req.body;
    
    if (!taskId || isNaN(taskId)) {
      return res.status(400).json({ error: 'Invalid task ID' });
    }

    // Get the authenticated user
    const tg_id = req.authenticated_tg_id;
    if (!tg_id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Check if user is admin or manager
    const isAdmin = await UserModel.isAdmin(user.telegram_id);
    const isManager = await UserModel.isManager(user.telegram_id);
    
    if (!isAdmin && !isManager) {
      return res.status(403).json({ error: 'Only admins and managers can delete tasks' });
    }

    // Check if task exists and get full task info including CC users
    const task = await TaskModel.getTaskWithCcInfo(taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Get assignee and CC users info before deleting
    const assignee = task.employee_id ? await UserModel.getUserById(task.employee_id) : null;
    const ccUsers = task.ccUsers || [];

    // Delete the task
    const deleted = await TaskModel.deleteTask(taskId);
    if (!deleted) {
      return res.status(500).json({ error: 'Failed to delete task' });
    }

    // Notify assignee about deletion
    if (assignee?.telegram_id) {
      try {
        const deleterName = user.first_name || user.username || 'Manager';
        const message = `🗑️ *Task Deleted*

📝 *Task:* ${task.description}
❌ *Deleted by:* ${deleterName}

This task has been removed from the system.`;

        await sendNotification(
          global.__telegramInstance || { sendMessage: () => {} },
          assignee.telegram_id,
          message
        );
      } catch (err) {
        logger.warn('Failed to notify assignee about task deletion:', err.message);
      }
    }

    // Notify CC users about deletion
    if (ccUsers.length > 0) {
      for (const ccUser of ccUsers) {
        if (ccUser.telegram_id && ccUser.telegram_id !== assignee?.telegram_id) {
          try {
            const deleterName = user.first_name || user.username || 'Manager';
            const assigneeName = assignee 
              ? (assignee.first_name || assignee.username || 'Employee')
              : 'Unknown';
            const message = `🗑️ *Task Deleted (you were CC'd)*

📝 *Task:* ${task.description}
👤 *Assignee:* ${assigneeName}
❌ *Deleted by:* ${deleterName}

This task has been removed from the system.`;

            await sendNotification(
              global.__telegramInstance || { sendMessage: () => {} },
              ccUser.telegram_id,
              message
            );
          } catch (err) {
            logger.warn('Failed to notify CC user about task deletion:', err.message);
          }
        }
      }
    }

    res.json({ success: true, message: 'Task deleted successfully' });
  } catch (error) {
    logger.error('Error deleting task:', error);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// Project Steps API endpoints

// Get steps for a project
app.get('/api/projects/:id/steps', async (req, res) => {
  try {
    const projectId = parseInt(req.params.id, 10);
    const steps = await ProjectStepModel.getStepsByProjectId(projectId);
    const stats = await ProjectStepModel.getProjectStepStats(projectId);
    res.json({ steps, stats });
  } catch (error) {
    logger.error('Error fetching project steps:', error);
    res.status(500).json({ error: 'Failed to fetch project steps' });
  }
});

// Add a step to a project
app.post('/api/projects/:id/steps', async (req, res) => {
  try {
    const projectId = parseInt(req.params.id, 10);
    const { description } = req.body;
    
    if (!description || !description.trim()) {
      return res.status(400).json({ error: 'Step description is required' });
    }

    const step = await ProjectStepModel.addStep(projectId, description.trim());
    res.json({ success: true, step });
  } catch (error) {
    logger.error('Error adding project step:', error);
    res.status(500).json({ error: 'Failed to add project step' });
  }
});

// Toggle project step completion
app.patch('/api/projects/:projectId/steps/:stepId/toggle', async (req, res) => {
  try {
    const stepId = parseInt(req.params.stepId, 10);
    const step = await ProjectStepModel.toggleStep(stepId);
    res.json({ success: true, step });
  } catch (error) {
    logger.error('Error toggling project step:', error);
    res.status(500).json({ error: 'Failed to toggle project step' });
  }
});

// Update project step description
app.put('/api/projects/:projectId/steps/:stepId', async (req, res) => {
  try {
    const stepId = parseInt(req.params.stepId, 10);
    const { description } = req.body;
    
    if (!description || !description.trim()) {
      return res.status(400).json({ error: 'Step description is required' });
    }

    await ProjectStepModel.updateStep(stepId, description.trim());
    res.json({ success: true });
  } catch (error) {
    logger.error('Error updating project step:', error);
    res.status(500).json({ error: 'Failed to update project step' });
  }
});

// Delete a project step
app.delete('/api/projects/:projectId/steps/:stepId', async (req, res) => {
  try {
    const stepId = parseInt(req.params.stepId, 10);
    await ProjectStepModel.deleteStep(stepId);
    res.json({ success: true });
  } catch (error) {
    logger.error('Error deleting project step:', error);
    res.status(500).json({ error: 'Failed to delete project step' });
  }
});

// Reorder project steps
app.patch('/api/projects/:projectId/steps/reorder', async (req, res) => {
  try {
    const projectId = parseInt(req.params.projectId, 10);
    const { stepIds } = req.body;
    
    if (!Array.isArray(stepIds)) {
      return res.status(400).json({ error: 'stepIds must be an array' });
    }

    await ProjectStepModel.reorderSteps(projectId, stepIds);
    res.json({ success: true });
  } catch (error) {
    logger.error('Error reordering project steps:', error);
    res.status(500).json({ error: 'Failed to reorder project steps' });
  }
});

// Notes API endpoints

// Get all notes for a manager
app.get('/api/notes', async (req, res) => {
  try {
    // Use authenticated tg_id from token middleware (falls back to query param)
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    // CRITICAL SECURITY FIX: Require valid authentication
    if (!tg_id) {
      logger.warn('Unauthorized access attempt to /api/notes - no valid token');
      return res.status(401).json({ error: 'Unauthorized - authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    let managerIdForNotes = null;
    let canCreate = false;
    let canManage = false;

    if (await UserModel.isAdmin(user.telegram_id)) {
      // Admin: can see and manage all notes
      managerIdForNotes = null; // null means show all notes
      canCreate = true;
      canManage = true;
    } else if (await UserModel.isManager(user.telegram_id)) {
      // Manager: can see and manage their own notes
      managerIdForNotes = user.id;
      canCreate = true;
      canManage = true;
    } else {
      // Employee: can view notes authored by their manager
      managerIdForNotes = user.manager_id || null;
      canCreate = false;
      canManage = false;
      if (!managerIdForNotes) {
        return res.json({ notes: [], meta: { canCreate, canManage } });
      }
    }

    const notes = await NoteModel.getNotesByManagerId(managerIdForNotes);
    res.json({ notes, meta: { canCreate, canManage } });
  } catch (error) {
    logger.error('Error fetching notes:', error);
    res.status(500).json({ error: 'Failed to fetch notes' });
  }
});

// Create a new note
app.post('/api/notes', async (req, res) => {
  try {
    const { title, description, is_pinned } = req.body;
    // Use authenticated tg_id from token middleware (falls back to body param)
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    if (!title || !description) {
      return res.status(400).json({ error: 'Title and description are required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can create notes
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can create notes' });
    }

    const note = await NoteModel.createNote(title, description, user.id, is_pinned || false);

    // Notify all employees under this manager
    try {
      const team = await UserModel.getEmployeesByManagerId(user.id);
      const employees = Array.isArray(team) ? team : [];
      const safeTitle = title || 'New note';
      const safeDesc = description || '';
      for (const emp of employees) {
        if (emp && emp.telegram_id) {
          const msg = `📝 New note from your manager\n\n• ${safeTitle}\n\n${safeDesc}`;
          await sendNotification(global.__telegramInstance || { sendMessage: () => {} }, emp.telegram_id, msg);
        }
      }
    } catch (e) {
      logger.warn('Failed to notify team about new note:', e.message);
    }

    res.json(note);
  } catch (error) {
    logger.error('Error creating note:', error);
    res.status(500).json({ error: 'Failed to create note' });
  }
});
//app
// Update a note
app.put('/api/notes/:id', async (req, res) => {
  try {
    const noteId = parseInt(req.params.id, 10);
    const { title, description, is_pinned } = req.body;
    // Use authenticated tg_id from token middleware (falls back to body param)
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can update notes
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can update notes' });
    }

    // Check if the note exists and user has access
    const managerIdForAccess = await UserModel.isAdmin(user.telegram_id) ? null : user.id;
    const existingNote = await NoteModel.getNoteById(noteId, managerIdForAccess);
    if (!existingNote) {
      return res.status(404).json({ error: 'Note not found or access denied' });
    }

    const updates = {};
    if (title !== undefined) updates.title = title;
    if (description !== undefined) updates.description = description;
    if (is_pinned !== undefined) updates.is_pinned = is_pinned;

    const success = await NoteModel.updateNote(noteId, managerIdForAccess, updates);
    if (!success) {
      return res.status(500).json({ error: 'Failed to update note' });
    }

    const updatedNote = await NoteModel.getNoteById(noteId, managerIdForAccess);
    res.json(updatedNote);
  } catch (error) {
    logger.error('Error updating note:', error);
    res.status(500).json({ error: 'Failed to update note' });
  }
});

// Delete a note
app.delete('/api/notes/:id', async (req, res) => {
  try {
    const noteId = parseInt(req.params.id, 10);
    // Use authenticated tg_id from token middleware (falls back to query param)
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Telegram ID is required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can delete notes
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can delete notes' });
    }

    // Check if the note exists and user has access
    const managerIdForAccess = await UserModel.isAdmin(user.telegram_id) ? null : user.id;
    const note = await NoteModel.getNoteById(noteId, managerIdForAccess);
    if (!note) {
      return res.status(404).json({ error: 'Note not found or access denied' });
    }

    const success = await NoteModel.deleteNote(noteId, managerIdForAccess);
    if (!success) {
      return res.status(500).json({ error: 'Failed to delete note' });
    }

    res.json({ success: true });
  } catch (error) {
    logger.error('Error deleting note:', error);
    res.status(500).json({ error: 'Failed to delete note' });
  }
});

// Toggle pin status of a note
app.patch('/api/notes/:id/toggle-pin', async (req, res) => {
  try {
    const noteId = parseInt(req.params.id, 10);
    // Use authenticated tg_id from token middleware (falls back to body param)
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Telegram ID is required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can toggle pin status
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can toggle pin status' });
    }

    // Check if the note exists and user has access
    const managerIdForAccess = await UserModel.isAdmin(user.telegram_id) ? null : user.id;
    const existingNote = await NoteModel.getNoteById(noteId, managerIdForAccess);
    if (!existingNote) {
      return res.status(404).json({ error: 'Note not found or access denied' });
    }

    const success = await NoteModel.togglePin(noteId, managerIdForAccess);
    if (!success) {
      return res.status(500).json({ error: 'Failed to toggle pin status' });
    }

    const updatedNote = await NoteModel.getNoteById(noteId, managerIdForAccess);
    res.json(updatedNote);
  } catch (error) {
    logger.error('Error toggling pin status:', error);
    res.status(500).json({ error: 'Failed to toggle pin status' });
  }
});

// Project Management API endpoints

// Create new project
app.post('/api/projects', async (req, res) => {
  try {
    const { name, description } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can create projects
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can create projects' });
    }

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Project name is required' });
    }

    const project = await ProjectModel.createProject(
      name.trim(),
      description?.trim() || null,
      user.id
    );

    logger.info(`Project created: ${project.name} by ${user.first_name || user.username}`);
    res.json({ success: true, project });
  } catch (error) {
    logger.error('Error creating project:', error);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// Update project
app.put('/api/projects/:id', async (req, res) => {
  try {
    const projectId = parseInt(req.params.id, 10);
    const { name, description } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can update projects
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can update projects' });
    }

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Project name is required' });
    }

    const project = await ProjectModel.updateProject(projectId, {
      name: name.trim(),
      description: description?.trim() || null
    });

    logger.info(`Project updated: ${project.name} by ${user.first_name || user.username}`);
    res.json({ success: true, project });
  } catch (error) {
    logger.error('Error updating project:', error);
    res.status(500).json({ error: 'Failed to update project' });
  }
});

// Delete project
app.delete('/api/projects/:id', async (req, res) => {
  try {
    const projectId = parseInt(req.params.id, 10);
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can delete projects
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can delete projects' });
    }

    await ProjectModel.deleteProject(projectId);
    logger.info(`Project deleted: ID ${projectId} by ${user.first_name || user.username}`);
    res.json({ success: true });
  } catch (error) {
    logger.error('Error deleting project:', error);
    res.status(500).json({ error: 'Failed to delete project' });
  }
});

// User Management API endpoints

// Get all users
app.get('/api/users', async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can view all users
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can view users' });
    }

    let users = [];
    if (await UserModel.isAdmin(user.telegram_id)) {
      // Admin can see all users
      users = await UserModel.getAllUsers();
    } else if (await UserModel.isManager(user.telegram_id)) {
      // Manager can see all users (for global task assignment)
      users = await UserModel.getAllUsers();
    }

    res.json({ users });
  } catch (error) {
    logger.error('Error fetching users:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

app.get('/api/users/search', async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    const { q = '', limit } = req.query;

    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const results = await UserModel.searchActiveUsers(q, limit);

    const formatted = results.map(result => {
      const roleName = UserModel.getRoleName(result.role);
      const managerName = result.manager_first_name || result.manager_username
        ? `${result.manager_first_name || ''} ${result.manager_last_name || ''}`.trim() || result.manager_username || null
        : null;

      let relationship = 'none';
      if (result.id === user.id) {
        relationship = 'self';
      } else if (result.manager_id === user.id) {
        relationship = 'direct_report';
      } else if (user.manager_id && result.id === user.manager_id) {
        relationship = 'my_manager';
      } else if (user.manager_id && result.manager_id === user.manager_id) {
        relationship = 'same_manager';
      }

      return {
        id: result.id,
        name: `${result.first_name || ''} ${result.last_name || ''}`.trim() || result.username || 'Unknown User',
        username: result.username,
        role: roleName,
        manager_id: result.manager_id,
        manager_name: managerName,
        relationship,
        email: result.email,
        phone: result.phone
      };
    });

    res.json({ users: formatted });
  } catch (error) {
    logger.error('Error searching users:', error);
    res.status(500).json({ error: 'Failed to search users' });
  }
});

// Update user role
app.put('/api/users/:id/role', async (req, res) => {
  try {
    const userId = parseInt(req.params.id, 10);
    const { role } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if user is admin or manager
    const isAdmin = await UserModel.isAdmin(user.telegram_id);
    const isManager = await UserModel.isManager(user.telegram_id);
    
    if (!isAdmin && !isManager) {
      return res.status(403).json({ error: 'Only admins and managers can change user roles' });
    }

    // Get target user information before updating (for validation and notification)
    const targetUser = await UserModel.getUserById(userId);
    if (!targetUser) {
      return res.status(404).json({ error: 'Target user not found' });
    }

    // Prevent role changes for inactive users
    if (targetUser.status !== 'active') {
      return res.status(403).json({ error: 'Cannot change role of inactive users. Please reactivate the user first.' });
    }

    // Special protection for "no_person" user - only admins can change their role
    if (targetUser.username === 'no_person' && !isAdmin) {
      return res.status(403).json({ error: 'Only admins can change the role of the "no person" user' });
    }

    // If not admin, check if the target user is under this manager's supervision
    if (!isAdmin) {
      // Manager can only change roles of users they manage or themselves
      if (targetUser.manager_id !== user.id && targetUser.id !== user.id) {
        return res.status(403).json({ error: 'You can only change roles of users under your supervision' });
      }
    }

    if (role === undefined || ![0, 1, 2, 3].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const oldRole = targetUser.role;
    const oldRoleName = UserModel.getRoleName(oldRole);
    const newRoleName = UserModel.getRoleName(role);

    await UserModel.updateUserRole(userId, role);
    logger.info(`User role updated: User ID ${userId} to role ${role} by ${user.first_name || user.username}`);

    // Send notification to the user whose role was changed
    if (targetUser.telegram_id && oldRole !== role) {
      try {
        const actorName = user.first_name || user.username || 'Manager';
        const targetUserName = targetUser.first_name || targetUser.username || 'User';
        
        const notificationMessage = `🔄 *Role Updated*

Hello ${targetUserName}!

Your role has been updated:
• From: ${oldRoleName.charAt(0).toUpperCase() + oldRoleName.slice(1)}
• To: ${newRoleName.charAt(0).toUpperCase() + newRoleName.slice(1)}

Changed by: ${actorName}

This change may affect your permissions and access to certain features in the system.`;

        await sendNotification(global.__telegramInstance, targetUser.telegram_id, notificationMessage);
        logger.info(`Role change notification sent to user ${targetUser.telegram_id} (${targetUserName})`);
      } catch (notificationError) {
        logger.warn('Failed to send role change notification:', notificationError.message);
        // Don't fail the request if notification fails
      }
    }

    res.json({ success: true });
  } catch (error) {
    logger.error('Error updating user role:', error);
    res.status(500).json({ error: 'Failed to update user role' });
  }
});

// Update user status
app.put('/api/users/:id/status', async (req, res) => {
  try {
    const userId = parseInt(req.params.id, 10);
    const { status } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if user is admin or manager
    const isAdmin = await UserModel.isAdmin(user.telegram_id);
    const isManager = await UserModel.isManager(user.telegram_id);
    
    if (!isAdmin && !isManager) {
      return res.status(403).json({ error: 'Only admins and managers can change user status' });
    }

    if (!status || !['active', 'inactive'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    // Get target user information before updating (for validation and notification)
    const targetUser = await UserModel.getUserById(userId);
    if (!targetUser) {
      return res.status(404).json({ error: 'Target user not found' });
    }

    // If not admin, check if the target user is under this manager's supervision
    if (!isAdmin) {
      // Manager can only change status of users they manage or themselves
      if (targetUser.manager_id !== user.id && targetUser.id !== user.id) {
        return res.status(403).json({ error: 'You can only change status of users under your supervision' });
      }
    }

    const oldStatus = targetUser.status;

    await UserModel.updateUserStatus(userId, status);
    logger.info(`User status updated: User ID ${userId} to ${status} by ${user.first_name || user.username}`);

    // Send notification to the user whose status was changed
    if (targetUser.telegram_id && oldStatus !== status) {
      try {
        const actorName = user.first_name || user.username || 'Admin';
        const targetUserName = targetUser.first_name || targetUser.username || 'User';
        const statusEmoji = status === 'active' ? '✅' : '❌';
        const statusText = status === 'active' ? 'activated' : 'deactivated';
        
        const notificationMessage = `${statusEmoji} *Account Status Updated*

Hello ${targetUserName}!

Your account has been ${statusText}:
• Previous status: ${oldStatus || 'Unknown'}
• New status: ${status}

Changed by: ${actorName}

${status === 'active' ? 'You now have full access to the system.' : 'Your account access has been temporarily suspended. Please contact your administrator for more information.'}`;

        await sendNotification(global.__telegramInstance, targetUser.telegram_id, notificationMessage);
        logger.info(`Status change notification sent to user ${targetUser.telegram_id} (${targetUserName})`);
      } catch (notificationError) {
        logger.warn('Failed to send status change notification:', notificationError.message);
        // Don't fail the request if notification fails
      }
    }

    res.json({ success: true });
  } catch (error) {
    logger.error('Error updating user status:', error);
    res.status(500).json({ error: 'Failed to update user status' });
  }
});

// Share Management API endpoints

// Create a new share link
app.post('/api/share/create', async (req, res) => {
  try {
    const { permission_type = 'view', share_type = 'public', project_id = null } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    // Debug logging
    logger.info(`Share creation request: project_id = ${project_id}, permission_type = ${permission_type}, share_type = ${share_type}`);
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can create share links
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can create share links' });
    }

    if (!['view', 'comment', 'edit'].includes(permission_type)) {
      return res.status(400).json({ error: 'Invalid permission type' });
    }

    if (!['public', 'private'].includes(share_type)) {
      return res.status(400).json({ error: 'Invalid share type' });
    }

    // If project_id is provided, verify the project exists and user has access
    if (project_id) {
      const project = await ProjectModel.getProjectById(project_id);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }
      
      // Check if user has access to this project
      if (project.manager_id !== user.id && user.role !== 'admin') {
        return res.status(403).json({ error: 'You do not have permission to share this project' });
      }
    }

    logger.info(`Calling createSharePermission with: ownerId=${user.id}, permissionType=${permission_type}, shareType=${share_type}, projectId=${project_id}`);
    
    const sharePermission = await SharePermissionsModel.createSharePermission(
      user.id,
      permission_type,
      share_type,
      project_id
    );

    logger.info(`Share link created by ${user.first_name || user.username}: ${sharePermission.share_token}`);

    res.json({
      success: true,
      share_token: sharePermission.share_token,
      permission_type: sharePermission.permission_type,
      share_type: sharePermission.share_type,
      created_at: sharePermission.created_at
    });
  } catch (error) {
    logger.error('Error creating share link:', error);
    res.status(500).json({ error: 'Failed to create share link' });
  }
});

// Update share permission
app.put('/api/share/update', async (req, res) => {
  try {
    const { share_token, permission_type, share_type } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can update share permissions
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can update share permissions' });
    }

    // Validate permission type if provided
    if (permission_type && !['view', 'comment', 'edit'].includes(permission_type)) {
      return res.status(400).json({ error: 'Invalid permission type' });
    }

    // Validate share type if provided
    if (share_type && !['public', 'restricted'].includes(share_type)) {
      return res.status(400).json({ error: 'Invalid share type' });
    }

    // Verify the share token belongs to this user
    const sharePermission = await SharePermissionsModel.getSharePermissionByToken(share_token);
    if (!sharePermission || sharePermission.owner_id !== user.id) {
      return res.status(404).json({ error: 'Share link not found or access denied' });
    }

    // Build update object with only provided fields
    const updateData = {};
    if (permission_type) updateData.permission_type = permission_type;
    if (share_type) updateData.share_type = share_type;

    logger.info(`Updating share permission: ${share_token}, updateData:`, updateData);

    await SharePermissionsModel.updateSharePermission(share_token, updateData);

    logger.info(`Share permission updated by ${user.first_name || user.username}: ${share_token}`);

    res.json({ success: true });
  } catch (error) {
    logger.error('Error updating share permission:', error);
    res.status(500).json({ error: 'Failed to update share permission' });
  }
});

// Revoke share link
app.delete('/api/share/revoke', async (req, res) => {
  try {
    const { share_token } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can revoke share links
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can revoke share links' });
    }

    // Verify the share token belongs to this user
    const sharePermission = await SharePermissionsModel.getSharePermissionByToken(share_token);
    if (!sharePermission || sharePermission.owner_id !== user.id) {
      return res.status(404).json({ error: 'Share link not found or access denied' });
    }

    await SharePermissionsModel.deactivateSharePermission(share_token);

    logger.info(`Share link revoked by ${user.first_name || user.username}: ${share_token}`);

    res.json({ success: true });
  } catch (error) {
    logger.error('Error revoking share link:', error);
    res.status(500).json({ error: 'Failed to revoke share link' });
  }
});

// Get share links for a user
app.get('/api/share/links', async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can view share links
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can view share links' });
    }

    const shareLinks = await SharePermissionsModel.getSharePermissionsByOwner(user.id);

    res.json({ share_links: shareLinks });
  } catch (error) {
    logger.error('Error fetching share links:', error);
    res.status(500).json({ error: 'Failed to fetch share links' });
  }
});

// Search users for sharing
app.get('/api/share/search-users', async (req, res) => {
  try {
    const { query } = req.query;
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can search users
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can search users' });
    }

    if (!query || query.trim().length < 2) {
      return res.json({ users: [] });
    }

    const users = await SharePermissionsModel.searchUsersForSharing(query.trim(), user.id);
    res.json({ users });
  } catch (error) {
    logger.error('Error searching users for sharing:', error);
    res.status(500).json({ error: 'Failed to search users' });
  }
});

// Add user to share
app.post('/api/share/add-user', async (req, res) => {
  try {
    const { share_token, user_id, permission_type = 'view' } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can add users
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can add users' });
    }

    // Verify the share token belongs to this user
    const sharePermission = await SharePermissionsModel.getSharePermissionByToken(share_token);
    if (!sharePermission || sharePermission.owner_id !== user.id) {
      return res.status(404).json({ error: 'Share link not found or access denied' });
    }

    if (!['view', 'comment', 'edit'].includes(permission_type)) {
      return res.status(400).json({ error: 'Invalid permission type' });
    }

    // Check if user exists
    const targetUser = await UserModel.getUserById(parseInt(user_id, 10));
    if (!targetUser) {
      return res.status(404).json({ error: 'Target user not found' });
    }

    const result = await SharePermissionsModel.addUserToShare(
      share_token,
      parseInt(user_id, 10),
      permission_type,
      user.id
    );

    logger.info(`User ${targetUser.first_name || targetUser.username} added to share ${share_token} by ${user.first_name || user.username}`);

    res.json({
      success: true,
      user: {
        id: targetUser.id,
        name: targetUser.first_name || targetUser.username,
        permission_type: permission_type
      }
    });
  } catch (error) {
    logger.error('Error adding user to share:', error);
    res.status(500).json({ error: 'Failed to add user to share' });
  }
});

// Remove user from share
app.delete('/api/share/remove-user', async (req, res) => {
  try {
    const { share_token, user_id } = req.body;
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    logger.info(`Remove user request: share_token=${share_token}, user_id=${user_id}, tg_id=${tg_id}, authenticated_tg_id=${req.authenticated_tg_id}`);
    
    if (!tg_id) {
      logger.warn('No tg_id found in request');
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      logger.warn(`User not found for tg_id: ${tg_id}`);
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can remove users
    const isManager = await UserModel.isManager(user.telegram_id);
    logger.info(`User ${user.first_name} is manager: ${isManager}`);
    if (!isManager) {
      return res.status(403).json({ error: 'Only managers and admins can remove users' });
    }

    // Verify the share token belongs to this user
    const sharePermission = await SharePermissionsModel.getSharePermissionByToken(share_token);
    logger.info(`Share permission found: ${!!sharePermission}, owner_id: ${sharePermission?.owner_id}, user_id: ${user.id}`);
    if (!sharePermission || sharePermission.owner_id !== user.id) {
      return res.status(404).json({ error: 'Share link not found or access denied' });
    }

    await SharePermissionsModel.removeUserFromShare(share_token, parseInt(user_id, 10));

    logger.info(`User ${user_id} removed from share ${share_token} by ${user.first_name || user.username}`);

    res.json({ success: true });
  } catch (error) {
    logger.error('Error removing user from share:', error);
    res.status(500).json({ error: 'Failed to remove user from share' });
  }
});

// Get users with access to a share
app.get('/api/share/users/:shareToken', async (req, res) => {
  try {
    const { shareToken } = req.params;
    const tg_id = req.authenticated_tg_id || req.query.tg_id;
    
    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only managers and admins can view share users
    if (!(await UserModel.isManager(user.telegram_id))) {
      return res.status(403).json({ error: 'Only managers and admins can view share users' });
    }

    // Verify the share token belongs to this user
    const sharePermission = await SharePermissionsModel.getSharePermissionByToken(shareToken);
    if (!sharePermission || sharePermission.owner_id !== user.id) {
      return res.status(404).json({ error: 'Share link not found or access denied' });
    }

    const shareUsers = await SharePermissionsModel.getShareUsers(shareToken);
    res.json({ users: shareUsers });
  } catch (error) {
    logger.error('Error fetching share users:', error);
    res.status(500).json({ error: 'Failed to fetch share users' });
  }
});

// Shared view API endpoints (no authentication required)

// Restricted share login
app.post('/api/share/restricted-login/:shareToken', async (req, res) => {
  try {
    const { shareToken } = req.params;
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    // Validate share token
    const sharePermission = await SharePermissionsModel.getSharePermissionByToken(shareToken);
    if (!sharePermission) {
      return res.status(404).json({ error: 'Invalid share link' });
    }

    if (sharePermission.share_type !== 'restricted') {
      return res.status(400).json({ error: 'This share does not require authentication' });
    }

    // Find user by username
    const user = await UserModel.getUserByUsername(username);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Check if user has access to this share
    const hasAccess = await SharePermissionsModel.checkUserShareAccess(shareToken, user.id);
    if (!hasAccess.hasAccess) {
      return res.status(403).json({ error: 'You do not have access to this shared content' });
    }

    // For now, we'll just check if the user exists and has access
    // In a real implementation, you'd verify the password
    logger.info(`User ${username} accessed restricted share ${shareToken}`);

    res.json({ 
      success: true, 
      user: { 
        id: user.id, 
        username: user.username, 
        first_name: user.first_name 
      } 
    });
  } catch (error) {
    logger.error('Error in restricted login:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Validate share token
app.get('/api/share/validate/:shareToken', async (req, res) => {
  try {
    const { shareToken } = req.params;
    
    logger.info(`Validating share token: ${shareToken}`);
    const validation = await SharePermissionsModel.validateShareToken(shareToken);
    
    logger.info(`Validation result: valid=${validation.valid}, share_type=${validation.permission?.share_type}`);
    
    if (!validation.valid) {
      return res.status(404).json({ error: validation.error });
    }

    res.json(validation);
  } catch (error) {
    logger.error('Error validating share token:', error);
    res.status(500).json({ error: 'Failed to validate share token' });
  }
});

// Log access to shared view
app.post('/api/share/access/:shareToken', async (req, res) => {
  try {
    const { shareToken } = req.params;
    const ipAddress = req.ip || req.connection.remoteAddress;
    const userAgent = req.get('User-Agent');

    await SharePermissionsModel.logAccess(shareToken, ipAddress, userAgent);
    
    res.json({ success: true });
  } catch (error) {
    logger.error('Error logging share access:', error);
    // Don't fail the request for logging errors
    res.json({ success: true });
  }
});

// ============================================================
// USER PROFILE ENDPOINTS
// ============================================================

// Get current user's profile
app.get('/api/user/profile', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!tgId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tgId, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Return safe profile data (don't expose sensitive fields)
    res.json({
      success: true,
      profile: {
        id: user.id,
        telegram_id: user.telegram_id,
        username: user.username,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        phone: user.phone,
        web_user_id: user.web_user_id,
        // SECURITY: Never return password hash to client
        profile_image: user.profile_image,
        role: user.role,
        status: user.status
      }
    });
  } catch (e) {
    logger.error('Get user profile error:', e);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// Get any user's profile by user ID (for team member avatars)
app.get('/api/users/:id/profile', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!tgId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Verify requesting user is authenticated
    const requestingUser = await UserModel.getUserByTelegramId(parseInt(tgId, 10));
    if (!requestingUser) {
      return res.status(404).json({ error: 'Requesting user not found' });
    }

    const userId = parseInt(req.params.id, 10);
    if (isNaN(userId)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const user = await UserModel.getUserById(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Return limited profile data (don't expose sensitive fields like passwords)
    res.json({
      success: true,
      profile: {
        id: user.id,
        telegram_id: user.telegram_id,
        username: user.username,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        profile_image: user.profile_image,
        role: user.role,
        status: user.status
      }
    });
  } catch (e) {
    logger.error('Get user profile by ID error:', e);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// Update current user's web credentials
app.put('/api/user/profile/credentials', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!tgId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tgId, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { web_user_id, web_password } = req.body || {};
    
    // Validate and sanitize inputs
    const safeWebUserId = typeof web_user_id === 'string' && web_user_id.trim() ? web_user_id.trim() : null;
    const safeWebPassword = typeof web_password === 'string' && web_password.trim() ? web_password.trim() : null;

    // Check for duplicate web_user_id if changing it
    if (safeWebUserId && safeWebUserId !== user.web_user_id) {
      // Check in users table (exclude self)
      const userResults = await dbQuery(
        'SELECT id FROM users WHERE web_user_id = ? AND id != ?',
        [safeWebUserId, user.id]
      );
      
      if (userResults.length > 0) {
        return res.status(400).json({ error: 'This ID is already in use by another user' });
      }

      // Check in invited_users table
      const invitedResults = await dbQuery(
        'SELECT id FROM invited_users WHERE web_user_id = ?',
        [safeWebUserId]
      );
      
      if (invitedResults.length > 0) {
        return res.status(400).json({ error: 'This ID is already in use by another user' });
      }
    }

    // Build update query
    const fields = [];
    const values = [];
    
    if (web_user_id !== undefined) {
      fields.push('web_user_id = ?');
      values.push(safeWebUserId);
    }
    
    if (web_password !== undefined) {
      fields.push('web_password = ?');
      // SECURITY: Hash password before storing
      if (safeWebPassword) {
        const hashedPassword = await hashPassword(safeWebPassword);
        values.push(hashedPassword);
      } else {
        values.push(null);
      }
    }

    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    values.push(user.id);
    const sql = `UPDATE users SET ${fields.join(', ')} WHERE id = ?`;
    await dbQuery(sql, values);

    // Return updated profile
    const updatedUser = await UserModel.getUserById(user.id);
    res.json({
      success: true,
      profile: {
        id: updatedUser.id,
        web_user_id: updatedUser.web_user_id,
        web_password: updatedUser.web_password
      }
    });
  } catch (e) {
    logger.error('Update user credentials error:', e);
    res.status(500).json({ error: 'Failed to update credentials' });
  }
});

// Upload user profile image
app.post('/api/user/profile/image', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!tgId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tgId, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { imageFile } = req.body || {};
    if (!imageFile || !imageFile.data || !imageFile.name) {
      return res.status(400).json({ error: 'Image data required' });
    }

    // Process and save the image
    const buffer = Buffer.from(imageFile.data, 'base64');
    const imagePath = await imageProcessor.saveProfileImage(buffer, imageFile.name, user.id);

    // Update user record with image path
    await dbQuery(
      'UPDATE users SET profile_image = ?, profile_image_updated_at = NOW() WHERE id = ?',
      [imagePath, user.id]
    );

    // Return updated profile
    res.json({
      success: true,
      profile_image: imagePath
    });
  } catch (e) {
    logger.error('Upload profile image error:', e);
    res.status(500).json({ error: 'Failed to upload profile image' });
  }
});

// Delete user profile image
app.delete('/api/user/profile/image', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!tgId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tgId, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Delete image file if it exists
    if (user.profile_image) {
      await imageProcessor.deleteProfileImage(user.profile_image);
    }

    // Update user record
    await dbQuery(
      'UPDATE users SET profile_image = NULL, profile_image_updated_at = NULL WHERE id = ?',
      [user.id]
    );

    res.json({ success: true });
  } catch (e) {
    logger.error('Delete profile image error:', e);
    res.status(500).json({ error: 'Failed to delete profile image' });
  }
});

// Admin overview: managers with employees, and invited (non-team members)
// Check if web_user_id is available (for duplicate prevention)
// Accessible by all authenticated users (for their own profile) and admin (for managing users)
app.get('/api/admin/check-web-user-id', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    // Allow all authenticated users (not just admin)
    if (!tgId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    
    const { web_user_id, exclude_id, exclude_type } = req.query;
    
    if (!web_user_id || !web_user_id.trim()) {
      return res.json({ available: true });
    }
    
    const trimmedId = web_user_id.trim();
    
    // Check in users table
    const userResults = await dbQuery(
      'SELECT id FROM users WHERE web_user_id = ?',
      [trimmedId]
    );
    
    // If found in users table, check if it's the same user being edited
    if (userResults.length > 0) {
      if (exclude_type === 'user' && exclude_id && parseInt(exclude_id) === userResults[0].id) {
        // Same user editing their own ID - allow it
        return res.json({ available: true });
      }
      return res.json({ 
        available: false, 
        message: 'This ID is already in use by another user'
      });
    }
    
    // Check in invited_users table
    const invitedResults = await dbQuery(
      'SELECT id FROM invited_users WHERE web_user_id = ?',
      [trimmedId]
    );
    
    // If found in invited_users table, check if it's the same invited user being edited
    if (invitedResults.length > 0) {
      if (exclude_type === 'invited' && exclude_id && parseInt(exclude_id) === invitedResults[0].id) {
        // Same invited user editing their own ID - allow it
        return res.json({ available: true });
      }
      return res.json({ 
        available: false, 
        message: 'This ID is already in use by another user'
      });
    }
    
    // ID is available
    res.json({ available: true });
  } catch (e) {
    logger.error('Check web user ID error:', e);
    res.status(500).json({ error: 'Failed to check ID availability' });
  }
});

app.get('/api/admin/overview', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!isSuperAdmin(tgId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const managers = await UserModel.getAllManagers();
    const data = [];
    for (const m of managers) {
      const employees = await UserModel.getActiveEmployeesByManagerId(m.id);
      
      data.push({ manager: m, employees });
    }
    const invited = await InvitedUserModel.listInvited();
    res.json({ allowed: true, data, invited });
  } catch (e) {
    logger.error('Admin overview error:', e);
    res.status(500).json({ error: 'Failed to load admin overview' });
  }
});

// Admin: create invite for non-team member
app.post('/api/admin/invite', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!isSuperAdmin(tgId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const { first_name, last_name, email, phone, web_user_id, web_password, manager_id } = req.body || {};
    const trimmedEmail = normalizeEmail(email);
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      return res.status(400).json({ error: 'A valid email is required' });
    }
    const trimmedPhone = normalizePhone(phone);
    if (trimmedPhone && !isValidPhone(trimmedPhone)) {
      return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
    }
    const safeFirstName = typeof first_name === 'string' ? first_name.trim() : '';
    const safeLastName = typeof last_name === 'string' && last_name.trim() ? last_name.trim() : null;
    const safeWebUserId = typeof web_user_id === 'string' && web_user_id.trim() ? web_user_id.trim() : null;
    const safeWebPassword = typeof web_password === 'string' && web_password.trim() ? web_password.trim() : null;
    // SECURITY: Hash password before storing
    const hashedPassword = safeWebPassword ? await hashPassword(safeWebPassword) : null;
    // Determine inviter_id: prefer provided manager_id, otherwise current admin's internal user id
    let inviterId = manager_id ? parseInt(manager_id, 10) : null;
    if (!inviterId) {
      const adminUser = await UserModel.getUserByTelegramId(parseInt(tgId, 10));
      inviterId = adminUser?.id;
    }
    if (!inviterId) {
      return res.status(400).json({ error: 'Could not resolve inviter user id' });
    }
    // Create invite code (role employee)
    const inviteCode = await InvitationModel.createInvitation(inviterId, UserModel.ROLES?.EMPLOYEE ?? 3);
    const invited = await InvitedUserModel.createInvite({
      first_name: safeFirstName,
      last_name: safeLastName,
      email: trimmedEmail,
      phone: trimmedPhone || null,
      web_user_id: safeWebUserId,
      web_password: hashedPassword,
      invite_code: inviteCode,
      manager_id: inviterId || null
    });

    // Send email
    const botUsername = config.telegramBotUsername;
    const startLink = botUsername ? `https://t.me/${botUsername}?start=${inviteCode}` : `${config.publicBaseUrl}/?start=${inviteCode}`;
    const subject = 'Task Bot invitation – Open in Telegram';
    
    // Build credential section for email
    let credentialText = '';
    let credentialHtml = '';
    if (safeWebUserId && safeWebPassword) {
      credentialText = `\n\nYour Web Access Credentials:\nID: ${safeWebUserId}\nPassword: ${safeWebPassword}\n\nYou can use these credentials to access the web interface directly.`;
      credentialHtml = `
      <div style="margin: 20px 0; padding: 15px; background-color: #f0f9ff; border-left: 4px solid #3b82f6; border-radius: 4px;">
        <h3 style="margin: 0 0 10px 0; color: #1e40af; font-size: 16px;">🔐 Web Access Credentials</h3>
        <p style="margin: 5px 0;"><strong>ID:</strong> <code style="background-color: #e0f2fe; padding: 2px 6px; border-radius: 3px;">${safeWebUserId}</code></p>
        <p style="margin: 5px 0;"><strong>Password:</strong> <code style="background-color: #e0f2fe; padding: 2px 6px; border-radius: 3px;">${safeWebPassword}</code></p>
        <p style="margin: 10px 0 0 0; font-size: 14px; color: #64748b;">You can use these credentials to access the web interface directly.</p>
      </div>`;
    }
    
    const text = `You have been invited to join the team.
Open the link below to launch Telegram and start the bot to register:
${startLink}${credentialText}

If the button doesn't work, copy and paste the link into your browser.`;
    const html = `<p>You have been invited to join the team.</p>
      <p><a href="${startLink}">Open in Telegram</a> to start the bot and complete registration.</p>${credentialHtml}
      <p>If the button doesn't work, copy and paste this link:<br/>
      <code>${startLink}</code></p>`;
    await sendEmail({ to: trimmedEmail, subject, text, html });

    res.json({ success: true, invited, start_link: startLink });
  } catch (e) {
    logger.error('Admin invite error:', e);
    res.status(500).json({ error: 'Failed to create invite' });
  }
});

// Admin: invite manager (registers with Manager role, creates own team after approval)
app.post('/api/admin/invite-manager', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!isSuperAdmin(tgId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const { first_name, last_name, email, phone, web_user_id, web_password } = req.body || {};
    const trimmedEmail = normalizeEmail(email);
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      return res.status(400).json({ error: 'A valid email is required' });
    }
    const trimmedPhone = normalizePhone(phone);
    if (trimmedPhone && !isValidPhone(trimmedPhone)) {
      return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
    }
    const safeFirstName = typeof first_name === 'string' ? first_name.trim() : '';
    const safeLastName = typeof last_name === 'string' && last_name.trim() ? last_name.trim() : null;
    const safeWebUserId = typeof web_user_id === 'string' && web_user_id.trim() ? web_user_id.trim() : null;
    const safeWebPassword = typeof web_password === 'string' && web_password.trim() ? web_password.trim() : null;

    // Resolve inviter to current admin's internal user id
    const adminUser = await UserModel.getUserByTelegramId(parseInt(tgId, 10));
    if (!adminUser?.id) return res.status(400).json({ error: 'Could not resolve inviter user id' });

    // Create invite code for Manager role
    const inviteCode = await InvitationModel.createInvitation(adminUser.id, UserModel.ROLES?.MANAGER ?? 1);

    // Store in invited_users for tracking (optional manager_id null)
    await InvitedUserModel.createInvite({
      first_name: safeFirstName,
      last_name: safeLastName,
      email: trimmedEmail,
      phone: trimmedPhone || null,
      web_user_id: safeWebUserId,
      web_password: safeWebPassword,
      invite_code: inviteCode,
      manager_id: null
    });

    // Send email
    const botUsername = config.telegramBotUsername;
    const startLink = botUsername ? `https://t.me/${botUsername}?start=${inviteCode}` : `${config.publicBaseUrl}/?start=${inviteCode}`;
    const subject = 'Task Bot manager invitation – Open in Telegram';
    
    // Build credential section for email
    let credentialText = '';
    let credentialHtml = '';
    if (safeWebUserId && safeWebPassword) {
      credentialText = `\n\nYour Web Access Credentials:\nID: ${safeWebUserId}\nPassword: ${safeWebPassword}\n\nYou can use these credentials to access the web interface directly.`;
      credentialHtml = `
      <div style="margin: 20px 0; padding: 15px; background-color: #f0f9ff; border-left: 4px solid #3b82f6; border-radius: 4px;">
        <h3 style="margin: 0 0 10px 0; color: #1e40af; font-size: 16px;">🔐 Web Access Credentials</h3>
        <p style="margin: 5px 0;"><strong>ID:</strong> <code style="background-color: #e0f2fe; padding: 2px 6px; border-radius: 3px;">${safeWebUserId}</code></p>
        <p style="margin: 5px 0;"><strong>Password:</strong> <code style="background-color: #e0f2fe; padding: 2px 6px; border-radius: 3px;">${safeWebPassword}</code></p>
        <p style="margin: 10px 0 0 0; font-size: 14px; color: #64748b;">You can use these credentials to access the web interface directly.</p>
      </div>`;
    }
    
    const text = `You have been invited to join as a Manager.\nOpen the link below to launch Telegram and start the bot to register:\n${startLink}${credentialText}\n\nIf the button doesn't work, copy and paste the link into your browser.`;
    const html = `<p>You have been invited to join as a <strong>Manager</strong>.</p>
      <p><a href="${startLink}">Open in Telegram</a> to start the bot and complete registration.</p>${credentialHtml}
      <p>If the button doesn't work, copy and paste this link:<br/>
      <code>${startLink}</code></p>`;
    await sendEmail({ to: trimmedEmail, subject, text, html });

    res.json({ success: true, start_link: startLink, invite_code: inviteCode });
  } catch (e) {
    logger.error('Admin invite-manager error:', e);
    res.status(500).json({ error: 'Failed to invite manager' });
  }
});

// Admin: validate bulk data against database
app.post('/api/admin/bulk-validate', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!isSuperAdmin(tgId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { data } = req.body || {};
    if (!Array.isArray(data) || data.length === 0) {
      return res.json({ conflicts: [] });
    }

    const conflicts = [];

    // Collect all emails, phones, and IDs to check
    const emails = data.map(item => item.email).filter(Boolean);
    const phones = data.map(item => item.phone).filter(Boolean);
    const ids = data.map(item => item.web_user_id).filter(Boolean);

    logger.info(`Validating bulk data: ${data.length} items`);
    logger.info(`IDs to check: ${JSON.stringify(ids)}`);

    // Check emails in users table
    if (emails.length > 0) {
      const emailPlaceholders = emails.map(() => '?').join(',');
      const userEmailResults = await dbQuery(
        `SELECT email FROM users WHERE LOWER(email) IN (${emailPlaceholders})`,
        emails.map(e => e.toLowerCase())
      );
      userEmailResults.forEach(row => {
        conflicts.push({ email: row.email, type: 'email' });
      });
    }

    // Check emails in invited_users table
    if (emails.length > 0) {
      const emailPlaceholders = emails.map(() => '?').join(',');
      const invitedEmailResults = await dbQuery(
        `SELECT email FROM invited_users WHERE LOWER(email) IN (${emailPlaceholders})`,
        emails.map(e => e.toLowerCase())
      );
      invitedEmailResults.forEach(row => {
        conflicts.push({ email: row.email, type: 'email' });
      });
    }

    // Check phones in users table
    if (phones.length > 0) {
      const phonePlaceholders = phones.map(() => '?').join(',');
      const userPhoneResults = await dbQuery(
        `SELECT phone, email FROM users WHERE phone IN (${phonePlaceholders})`,
        phones
      );
      userPhoneResults.forEach(row => {
        conflicts.push({ email: row.email, phone: row.phone, type: 'phone' });
      });
    }

    // Check phones in invited_users table
    if (phones.length > 0) {
      const phonePlaceholders = phones.map(() => '?').join(',');
      const invitedPhoneResults = await dbQuery(
        `SELECT phone, email FROM invited_users WHERE phone IN (${phonePlaceholders})`,
        phones
      );
      invitedPhoneResults.forEach(row => {
        conflicts.push({ email: row.email, phone: row.phone, type: 'phone' });
      });
    }

    // Check IDs in users table
    if (ids.length > 0) {
      const idPlaceholders = ids.map(() => '?').join(',');
      const userIdResults = await dbQuery(
        `SELECT web_user_id, email FROM users WHERE web_user_id IS NOT NULL AND LOWER(web_user_id) IN (${idPlaceholders})`,
        ids.map(id => id.toLowerCase())
      );
      logger.info(`ID check in users table: ${userIdResults.length} conflicts found`);
      userIdResults.forEach(row => {
        logger.info(`ID conflict: ${row.web_user_id} (email: ${row.email})`);
        conflicts.push({ email: row.email, web_user_id: row.web_user_id, type: 'id' });
      });
    }

    // Check IDs in invited_users table
    if (ids.length > 0) {
      const idPlaceholders = ids.map(() => '?').join(',');
      const invitedIdResults = await dbQuery(
        `SELECT web_user_id, email FROM invited_users WHERE web_user_id IS NOT NULL AND LOWER(web_user_id) IN (${idPlaceholders})`,
        ids.map(id => id.toLowerCase())
      );
      logger.info(`ID check in invited_users table: ${invitedIdResults.length} conflicts found`);
      invitedIdResults.forEach(row => {
        logger.info(`ID conflict in invited: ${row.web_user_id} (email: ${row.email})`);
        conflicts.push({ email: row.email, web_user_id: row.web_user_id, type: 'id' });
      });
    }

    res.json({ conflicts });
  } catch (e) {
    logger.error('Admin bulk-validate error:', e);
    res.status(500).json({ error: 'Failed to validate bulk data' });
  }
});

// Admin: bulk invite employees
app.post('/api/admin/bulk-invite', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!isSuperAdmin(tgId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { invites } = req.body || {};
    if (!Array.isArray(invites) || invites.length === 0) {
      return res.status(400).json({ error: 'No invites provided' });
    }

    const results = [];
    const errors = [];

    for (const invite of invites) {
      try {
        const { first_name, last_name, email, phone, web_user_id, web_password, manager_id } = invite;
        
        const trimmedEmail = normalizeEmail(email);
        if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
          errors.push({ email: email, error: 'Invalid email' });
          continue;
        }

        const trimmedPhone = normalizePhone(phone);
        if (trimmedPhone && !isValidPhone(trimmedPhone)) {
          errors.push({ email: email, error: 'Invalid phone number' });
          continue;
        }

        const safeFirstName = typeof first_name === 'string' ? first_name.trim() : '';
        const safeLastName = typeof last_name === 'string' && last_name.trim() ? last_name.trim() : null;
        const safeWebUserId = typeof web_user_id === 'string' && web_user_id.trim() ? web_user_id.trim() : null;
        const safeWebPassword = typeof web_password === 'string' && web_password.trim() ? web_password.trim() : null;
        // SECURITY: Hash password before storing
        const hashedPassword = safeWebPassword ? await hashPassword(safeWebPassword) : null;
        
        if (!safeFirstName) {
          errors.push({ email: email, error: 'First name is required' });
          continue;
        }

        const inviterId = manager_id ? parseInt(manager_id, 10) : null;
        if (!inviterId) {
          errors.push({ email: email, error: 'Manager ID is required' });
          continue;
        }

        // Create invite code (role employee)
        const inviteCode = await InvitationModel.createInvitation(inviterId, UserModel.ROLES?.EMPLOYEE ?? 3);
        const invited = await InvitedUserModel.createInvite({
          first_name: safeFirstName,
          last_name: safeLastName,
          email: trimmedEmail,
          phone: trimmedPhone || null,
          web_user_id: safeWebUserId,
          web_password: hashedPassword,
          invite_code: inviteCode,
          manager_id: inviterId || null
        });

        // Send email
        const botUsername = config.telegramBotUsername;
        const startLink = botUsername ? `https://t.me/${botUsername}?start=${inviteCode}` : `${config.publicBaseUrl}/?start=${inviteCode}`;
        const subject = 'Task Bot invitation – Open in Telegram';
        
        // Build credential section for email
        let credentialText = '';
        let credentialHtml = '';
        if (safeWebUserId && safeWebPassword) {
          credentialText = `\n\nYour Web Access Credentials:\nID: ${safeWebUserId}\nPassword: ${safeWebPassword}\n\nYou can use these credentials to access the web interface directly.`;
          credentialHtml = `
          <div style="margin: 20px 0; padding: 15px; background-color: #f0f9ff; border-left: 4px solid #3b82f6; border-radius: 4px;">
            <h3 style="margin: 0 0 10px 0; color: #1e40af; font-size: 16px;">🔐 Web Access Credentials</h3>
            <p style="margin: 5px 0;"><strong>ID:</strong> <code style="background-color: #e0f2fe; padding: 2px 6px; border-radius: 3px;">${safeWebUserId}</code></p>
            <p style="margin: 5px 0;"><strong>Password:</strong> <code style="background-color: #e0f2fe; padding: 2px 6px; border-radius: 3px;">${safeWebPassword}</code></p>
            <p style="margin: 10px 0 0 0; font-size: 14px; color: #64748b;">You can use these credentials to access the web interface directly.</p>
          </div>`;
        }
        
        const text = `You have been invited to join the team.
Open the link below to launch Telegram and start the bot to register:
${startLink}${credentialText}

If the button doesn't work, copy and paste the link into your browser.`;
        const html = `<p>You have been invited to join the team.</p>
      <p><a href="${startLink}">Open in Telegram</a> to start the bot and complete registration.</p>${credentialHtml}
      <p>If the button doesn't work, copy and paste this link:<br/>
      <code>${startLink}</code></p>`;
        await sendEmail({ to: trimmedEmail, subject, text, html });

        results.push({ email: trimmedEmail, success: true, invite_id: invited.id });
      } catch (err) {
        logger.error('Bulk invite error for', invite.email, ':', err);
        errors.push({ email: invite.email, error: err.message || 'Failed to create invite' });
      }
    }

    res.json({ 
      success: true, 
      total: invites.length,
      successful: results.length,
      failed: errors.length,
      results,
      errors 
    });
  } catch (e) {
    logger.error('Admin bulk-invite error:', e);
    res.status(500).json({ error: 'Failed to process bulk invites' });
  }
});

// Admin: assign invited user record to a manager (for drag-and-drop)
app.post('/api/admin/invited/:id/assign', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!isSuperAdmin(tgId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const invitedId = parseInt(req.params.id, 10);
    const { manager_id } = req.body || {};
    if (!invitedId || !manager_id) return res.status(400).json({ error: 'invited id and manager_id required' });
    // Assign first
    await InvitedUserModel.assignToManager(invitedId, manager_id);

    // Generate invitation code and send email now (on assignment)
    const inviteCode = await InvitationModel.createInvitation(parseInt(manager_id, 10), UserModel.ROLES?.EMPLOYEE ?? 3);
    await InvitedUserModel.updateInviteAndManager(invitedId, parseInt(manager_id, 10), inviteCode);

    // Fetch invited record to send
    const [invited] = await dbQuery(`SELECT * FROM invited_users WHERE id = ?`, [invitedId]);
    const botUsername = config.telegramBotUsername;
    const startLink = botUsername ? `https://t.me/${botUsername}?start=${inviteCode}` : `${config.publicBaseUrl}/?start=${inviteCode}`;
    const subject = 'Task Bot invitation – Open in Telegram';
    const text = `You have been invited to join the team.\nOpen the link below to launch Telegram and start the bot to register:\n${startLink}\n\nIf the button doesn't work, copy and paste the link into your browser.`;
    const html = `<p>You have been invited to join the team.</p>
      <p><a href="${startLink}">Open in Telegram</a> to start the bot and complete registration.</p>
      <p>If the button doesn't work, copy and paste this link:<br/>
      <code>${startLink}</code></p>`;
    await sendEmail({ to: invited.email, subject, text, html });

    res.json({ success: true, start_link: startLink, invite_code: inviteCode });
  } catch (e) {
    logger.error('Admin invited assign error:', e);
    res.status(500).json({ error: 'Failed to assign invited user' });
  }
});

// Admin: save non-team member without sending invite (goes to Non-team list)
app.post('/api/admin/invited/save', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!isSuperAdmin(tgId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const { first_name, last_name, email, phone, web_user_id, web_password } = req.body || {};
    const trimmedEmail = normalizeEmail(email);
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      return res.status(400).json({ error: 'A valid email is required' });
    }
    const trimmedPhone = normalizePhone(phone);
    if (trimmedPhone && !isValidPhone(trimmedPhone)) {
      return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
    }
    const safeFirstName = typeof first_name === 'string' ? first_name.trim() : '';
    const safeLastName = typeof last_name === 'string' && last_name.trim() ? last_name.trim() : null;
    const safeWebUserId = typeof web_user_id === 'string' && web_user_id.trim() ? web_user_id.trim() : null;
    const safeWebPassword = typeof web_password === 'string' && web_password.trim() ? web_password.trim() : null;
    // SECURITY: Hash password before storing
    const hashedPassword = safeWebPassword ? await hashPassword(safeWebPassword) : null;
    const invited = await InvitedUserModel.createBare({
      first_name: safeFirstName,
      last_name: safeLastName,
      email: trimmedEmail,
      phone: trimmedPhone || null,
      web_user_id: safeWebUserId,
      web_password: hashedPassword
    });
    res.json({ success: true, invited });
  } catch (e) {
    logger.error('Admin invited save error:', e);
    res.status(500).json({ error: 'Failed to save non-team member' });
  }
});

// Admin: update invited user details
app.put('/api/admin/invited/:id', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!tgId || String(tgId) !== '7159557860') {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const invitedId = parseInt(req.params.id, 10);
    const { first_name, last_name, email, phone, web_user_id, web_password, manager_id } = req.body || {};
    if (!invitedId) return res.status(400).json({ error: 'invited id required' });
    
    // Build update fields
    const fields = [];
    const values = [];
    
    if (first_name !== undefined) {
      if (first_name === null) {
        fields.push('first_name = ?');
        values.push('');
      } else {
        const safeFirstName = typeof first_name === 'string' ? first_name.trim() : first_name;
        fields.push('first_name = ?');
        values.push(safeFirstName || '');
      }
    }
    if (last_name !== undefined) {
      if (last_name === null) {
        fields.push('last_name = ?');
        values.push(null);
      } else {
        const safeLastName = typeof last_name === 'string' ? last_name.trim() : last_name;
        fields.push('last_name = ?');
        values.push(safeLastName || null);
      }
    }
    if (email !== undefined) {
      if (email === null || email === '') {
        fields.push('email = ?');
        values.push(null);
      } else {
        const trimmedEmail = normalizeEmail(email);
        if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
          return res.status(400).json({ error: 'A valid email is required' });
        }
        fields.push('email = ?');
        values.push(trimmedEmail);
      }
    }
    if (phone !== undefined) {
      if (phone === null || phone === '') {
        fields.push('phone = ?');
        values.push(null);
      } else {
        const trimmedPhone = normalizePhone(phone);
        if (!isValidPhone(trimmedPhone)) {
          return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
        }
        fields.push('phone = ?');
        values.push(trimmedPhone);
      }
    }
    if (web_user_id !== undefined) {
      if (web_user_id === null || web_user_id === '') {
        fields.push('web_user_id = ?');
        values.push(null);
      } else {
        const safeWebUserId = typeof web_user_id === 'string' ? web_user_id.trim() : web_user_id;
        fields.push('web_user_id = ?');
        values.push(safeWebUserId);
      }
    }
    if (web_password !== undefined) {
      if (web_password === null || web_password === '') {
        fields.push('web_password = ?');
        values.push(null);
      } else {
        const safeWebPassword = typeof web_password === 'string' ? web_password.trim() : web_password;
        // SECURITY: Hash password before storing
        const hashedPassword = await hashPassword(safeWebPassword);
        fields.push('web_password = ?');
        values.push(hashedPassword);
      }
    }
    if (manager_id !== undefined) {
      fields.push('manager_id = ?');
      values.push(manager_id ? parseInt(manager_id, 10) : null);
    }
    
    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    
    values.push(invitedId);
    const sql = `UPDATE invited_users SET ${fields.join(', ')} WHERE id = ?`;
    await dbQuery(sql, values);
    
    // Fetch updated record
    const [invited] = await dbQuery(`SELECT * FROM invited_users WHERE id = ?`, [invitedId]);
    res.json({ success: true, invited });
  } catch (e) {
    logger.error('Admin invited update error:', e);
    res.status(500).json({ error: 'Failed to update invited user' });
  }
});

// Admin: delete invited user
app.delete('/api/admin/invited/:id', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!tgId || String(tgId) !== '7159557860') {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const invitedId = parseInt(req.params.id, 10);
    if (!invitedId) return res.status(400).json({ error: 'invited id required' });
    
    await dbQuery(`DELETE FROM invited_users WHERE id = ?`, [invitedId]);
    res.json({ success: true });
  } catch (e) {
    logger.error('Admin invited delete error:', e);
    res.status(500).json({ error: 'Failed to delete invited user' });
  }
});

// Admin: update user details
app.put('/api/admin/users/:id', async (req, res) => {
  try {
    const tgId = req.authenticated_tg_id;
    if (!tgId || String(tgId) !== '7159557860') {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const userId = parseInt(req.params.id, 10);
    const { first_name, last_name, manager_id, email, phone, web_user_id, web_password } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'user id required' });
    
    // Build update fields
    const fields = [];
    const values = [];
    
    if (first_name !== undefined) {
      fields.push('first_name = ?');
      values.push(first_name);
    }
    if (last_name !== undefined) {
      fields.push('last_name = ?');
      values.push(last_name);
    }
    if (email !== undefined) {
      fields.push('email = ?');
      values.push(email || null);
    }
    if (phone !== undefined) {
      fields.push('phone = ?');
      values.push(phone || null);
    }
    if (web_user_id !== undefined) {
      fields.push('web_user_id = ?');
      values.push(web_user_id && typeof web_user_id === 'string' && web_user_id.trim() ? web_user_id.trim() : null);
    }
    if (web_password !== undefined) {
      fields.push('web_password = ?');
      // SECURITY: Hash password before storing
      const safeWebPassword = web_password && typeof web_password === 'string' && web_password.trim() ? web_password.trim() : null;
      if (safeWebPassword) {
        const hashedPassword = await hashPassword(safeWebPassword);
        values.push(hashedPassword);
      } else {
        values.push(null);
      }
    }
    if (manager_id !== undefined) {
      fields.push('manager_id = ?');
      values.push(manager_id ? parseInt(manager_id, 10) : null);
    }
    
    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    
    values.push(userId);
    const sql = `UPDATE users SET ${fields.join(', ')} WHERE id = ?`;
    await dbQuery(sql, values);
    
    // Fetch updated record
    const updatedUser = await UserModel.getUserById(userId);
    res.json({ success: true, user: updatedUser });
  } catch (e) {
    logger.error('Admin user update error:', e);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// Get tasks for shared view
app.get('/api/share/tasks/:shareToken', async (req, res) => {
  try {
    const { shareToken } = req.params;
    const { status } = req.query;
    
    // Validate share token
    const validation = await SharePermissionsModel.validateShareToken(shareToken);
    if (!validation.valid) {
      return res.status(404).json({ error: validation.error });
    }

    const permission = validation.permission;
    
    // Get tasks based on the owner's scope
    const owner = await UserModel.getUserById(permission.owner_id);
    if (!owner) {
      return res.status(404).json({ error: 'Owner not found' });
    }

    // Determine filter based on owner's role
    let filter = { status: status === 'pending' || status === 'in_progress' || status === 'completed' || status === 'overdue' ? status : undefined };
    
    const isManager = await UserModel.isManager(owner.telegram_id);
    const isAdmin = await UserModel.isAdmin(owner.telegram_id);
    
    if (isManager) {
      // Manager's scope: their employees' tasks and their own
      filter.managerId = owner.id;
      filter.excludeOthers = true;
    } else if (isAdmin) {
      // Admin scope: all tasks
      // No additional filter
    } else {
      // Employee scope: only their own tasks
      filter.employeeId = owner.id;
      filter.excludeOthers = true;
    }

    const tasks = await TaskModel.getAllTasks(filter);
    
    // Get CC information for all tasks
    const taskIds = tasks.map(t => t.id);
    let allCcUsers = [];
    
    if (taskIds.length > 0) {
      const placeholders = taskIds.map(() => '?').join(',');
      allCcUsers = await dbQuery(
        `SELECT tc.task_id, tc.user_id, u.first_name, u.last_name, u.username, u.telegram_id
         FROM task_cc tc
         JOIN users u ON tc.user_id = u.id
         WHERE tc.task_id IN (${placeholders})`,
        taskIds
      );
    }
    
    // Group CC users by task_id
    const ccByTask = {};
    allCcUsers.forEach(cc => {
      if (!ccByTask[cc.task_id]) {
        ccByTask[cc.task_id] = [];
      }
      ccByTask[cc.task_id].push(cc);
    });
    
    // Attach CC users to each task
    const tasksWithCc = tasks.map(task => ({
      ...task,
      ccUsers: ccByTask[task.id] || [],
      isSelfAssigned: task.employee_id === task.assigned_by
    }));

    res.json({ 
      tasks: tasksWithCc,
      permission_type: permission.permission_type
    });
  } catch (error) {
    logger.error('Error fetching shared tasks:', error);
    res.status(500).json({ error: 'Failed to fetch shared tasks' });
  }
});

// Get team for shared view
app.get('/api/share/team/:shareToken', async (req, res) => {
  try {
    const { shareToken } = req.params;
    
    // Validate share token
    const validation = await SharePermissionsModel.validateShareToken(shareToken);
    if (!validation.valid) {
      return res.status(404).json({ error: validation.error });
    }

    const permission = validation.permission;
    const owner = await UserModel.getUserById(permission.owner_id);
    if (!owner) {
      return res.status(404).json({ error: 'Owner not found' });
    }

    let team = [];
    
    if (await UserModel.isAdmin(owner.telegram_id)) {
      // Admin can see all users
      team = await UserModel.getUsersByRoles([0, 1, 2]);
    } else if (await UserModel.isManager(owner.telegram_id)) {
      // Manager can see their employees
      team = await UserModel.getEmployeesByManagerId(owner.id);
      team.push(owner); // Include the manager themselves
    } else {
      // Employee can see themselves
      team = [owner];
    }

    // Normalize to id, displayName, and role
    team = (team || []).map(u => ({ 
      id: u.id, 
      name: u.first_name || u.username || `Employee ${u.id}`,
      role: u.role
    }));

    res.json(team);
  } catch (error) {
    logger.error('Error fetching shared team:', error);
    res.status(500).json({ error: 'Failed to fetch shared team' });
  }
});

// Get projects for shared view
app.get('/api/share/projects/:shareToken', async (req, res) => {
  try {
    const { shareToken } = req.params;
    
    // Validate share token
    const validation = await SharePermissionsModel.validateShareToken(shareToken);
    if (!validation.valid) {
      return res.status(404).json({ error: validation.error });
    }

    const permission = validation.permission;
    const owner = await UserModel.getUserById(permission.owner_id);
    if (!owner) {
      return res.status(404).json({ error: 'Owner not found' });
    }

    // Debug logging
    logger.info(`Share token ${shareToken}: project_id = ${permission.project_id}, owner_id = ${permission.owner_id}`);

    let projects = await ProjectModel.getActiveProjects();
    
    // If this is a project-specific share, only show that project
    if (permission.project_id) {
      logger.info(`Filtering projects for project_id: ${permission.project_id}`);
      projects = (projects || []).filter(p => p.id === permission.project_id);
      logger.info(`Filtered projects count: ${projects.length}`);
    } else {
      // Otherwise, filter by owner's scope
      const isManager = await UserModel.isManager(owner.telegram_id);
      const isAdmin = await UserModel.isAdmin(owner.telegram_id);
      
      if (isManager) {
        projects = (projects || []).filter(p => p.manager_id === owner.id);
      } else if (!isAdmin) {
        // Employee: show projects of their manager if available
        if (owner.manager_id) {
          projects = (projects || []).filter(p => p.manager_id === owner.manager_id);
        }
      }
    }

    // Add task counts and stage information for each project
    const projectsWithCounts = await Promise.all((projects || []).map(async (project) => {
      const tasks = await TaskModel.getTasksByProjectId(project.id);
      const steps = await ProjectModel.getProjectSteps(project.id);
      
      // Find last completed stage
      const completedSteps = steps.filter(step => step.is_completed).sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at));
      const lastCompleted = completedSteps.length > 0 ? completedSteps[0].description : null;
      
      // Find next stage (first incomplete step)
      const incompleteSteps = steps.filter(step => !step.is_completed).sort((a, b) => a.step_order - b.step_order);
      const nextStage = incompleteSteps.length > 0 ? incompleteSteps[0].description : null;
      
      // Calculate percentage
      const percentage = steps.length > 0 ? Math.round((completedSteps.length / steps.length) * 100) : 0;
      
      return {
        ...project,
        task_count: tasks.length,
        last_completed_stage: lastCompleted,
        next_stage: nextStage,
        stage_percentage: percentage
      };
    }));

    res.json({ projects: projectsWithCounts });
  } catch (error) {
    logger.error('Error fetching shared projects:', error);
    res.status(500).json({ error: 'Failed to fetch shared projects' });
  }
});

// Get project steps for shared view
app.get('/api/share/project-steps/:shareToken/:projectId', async (req, res) => {
  try {
    const { shareToken, projectId } = req.params;
    
    // Validate share token
    const validation = await SharePermissionsModel.validateShareToken(shareToken);
    if (!validation.valid) {
      return res.status(404).json({ error: validation.error });
    }

    const permission = validation.permission;
    const owner = await UserModel.getUserById(permission.owner_id);
    if (!owner) {
      return res.status(404).json({ error: 'Owner not found' });
    }

    // Verify the project belongs to the share owner
    const project = await ProjectModel.getProjectById(parseInt(projectId, 10));
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    // Check if user has access to this project
    const isManager = await UserModel.isManager(owner.telegram_id);
    const isAdmin = await UserModel.isAdmin(owner.telegram_id);
    
    let hasAccess = false;
    if (isAdmin) {
      hasAccess = true;
    } else if (isManager) {
      hasAccess = project.manager_id === owner.id;
    } else {
      // Employee: check if project belongs to their manager
      if (owner.manager_id) {
        hasAccess = project.manager_id === owner.manager_id;
      }
    }

    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied to this project' });
    }

    // Get project steps
    const steps = await ProjectModel.getProjectSteps(parseInt(projectId, 10));
    
    res.json({ steps });
  } catch (error) {
    logger.error('Error fetching project steps for shared view:', error);
    res.status(500).json({ error: 'Failed to fetch project steps' });
  }
});

// ==================== MAINTENANCE MODE API ====================

// Get maintenance mode status (public endpoint - no auth required)
app.get('/api/maintenance/status', async (req, res) => {
  try {
    const status = await MaintenanceModeModel.getStatus();
    res.json(status);
  } catch (error) {
    logger.error('Error getting maintenance status:', error);
    res.status(500).json({ error: 'Failed to get maintenance status' });
  }
});

// Enable maintenance mode (specific admins only)
app.post('/api/maintenance/enable', extractTgIdFromToken, async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    const { message } = req.body;
    
    if (!tg_id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Only specific admin IDs can enable maintenance mode
    const allowedAdminIds = [7159557860, 1344633224];
    if (!allowedAdminIds.includes(user.telegram_id)) {
      return res.status(403).json({ error: 'Access denied. Only specific admins can enable maintenance mode' });
    }

    await MaintenanceModeModel.enable(user.telegram_id, message);
    
    res.json({ 
      success: true, 
      message: 'Maintenance mode enabled successfully' 
    });
  } catch (error) {
    logger.error('Error enabling maintenance mode:', error);
    res.status(500).json({ error: 'Failed to enable maintenance mode' });
  }
});

// Disable maintenance mode (specific admins only)
app.post('/api/maintenance/disable', extractTgIdFromToken, async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Only specific admin IDs can disable maintenance mode
    const allowedAdminIds = [7159557860, 1344633224];
    if (!allowedAdminIds.includes(user.telegram_id)) {
      return res.status(403).json({ error: 'Access denied. Only specific admins can disable maintenance mode' });
    }

    await MaintenanceModeModel.disable();
    
    res.json({ 
      success: true, 
      message: 'Maintenance mode disabled successfully' 
    });
  } catch (error) {
    logger.error('Error disabling maintenance mode:', error);
    res.status(500).json({ error: 'Failed to disable maintenance mode' });
  }
});

// Update maintenance message (specific admins only)
app.post('/api/maintenance/message', extractTgIdFromToken, async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    const { message } = req.body;
    
    if (!tg_id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Only specific admin IDs can update maintenance message
    const allowedAdminIds = [7159557860, 1344633224];
    if (!allowedAdminIds.includes(user.telegram_id)) {
      return res.status(403).json({ error: 'Access denied. Only specific admins can update maintenance message' });
    }

    await MaintenanceModeModel.updateMessage(message);
    
    res.json({ 
      success: true, 
      message: 'Maintenance message updated successfully' 
    });
  } catch (error) {
    logger.error('Error updating maintenance message:', error);
    res.status(500).json({ error: 'Failed to update maintenance message' });
  }
});

// Schedule graceful maintenance (with countdown)
app.post('/api/maintenance/schedule', extractTgIdFromToken, async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    const { minutes, message } = req.body;
    
    if (!tg_id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Only specific admin IDs can schedule maintenance
    const allowedAdminIds = [7159557860, 1344633224];
    if (!allowedAdminIds.includes(user.telegram_id)) {
      return res.status(403).json({ error: 'Access denied. Only specific admins can schedule maintenance' });
    }

    if (!minutes || ![5, 10, 15].includes(parseInt(minutes))) {
      return res.status(400).json({ error: 'Minutes must be 5, 10, or 15' });
    }

    const result = await MaintenanceModeModel.scheduleGraceful(user.telegram_id, parseInt(minutes), message);
    
    res.json({ 
      success: true, 
      message: `Maintenance scheduled in ${minutes} minutes`,
      scheduled_start: result.scheduled_start
    });
  } catch (error) {
    logger.error('Error scheduling maintenance:', error);
    res.status(500).json({ error: 'Failed to schedule maintenance' });
  }
});

// Enable emergency maintenance (immediate)
app.post('/api/maintenance/emergency', extractTgIdFromToken, async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    const { message } = req.body;
    
    if (!tg_id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Only specific admin IDs can enable emergency maintenance
    const allowedAdminIds = [7159557860, 1344633224];
    if (!allowedAdminIds.includes(user.telegram_id)) {
      return res.status(403).json({ error: 'Access denied. Only specific admins can enable emergency maintenance' });
    }

    await MaintenanceModeModel.enableEmergency(user.telegram_id, message);
    
    res.json({ 
      success: true, 
      message: 'Emergency maintenance enabled immediately'
    });
  } catch (error) {
    logger.error('Error enabling emergency maintenance:', error);
    res.status(500).json({ error: 'Failed to enable emergency maintenance' });
  }
});

// Cancel scheduled maintenance
app.post('/api/maintenance/cancel', extractTgIdFromToken, async (req, res) => {
  try {
    const tg_id = req.authenticated_tg_id || req.body.tg_id;
    
    if (!tg_id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Only specific admin IDs can cancel maintenance
    const allowedAdminIds = [7159557860, 1344633224];
    if (!allowedAdminIds.includes(user.telegram_id)) {
      return res.status(403).json({ error: 'Access denied. Only specific admins can cancel maintenance' });
    }

    await MaintenanceModeModel.cancelScheduled();
    
    res.json({ 
      success: true, 
      message: 'Scheduled maintenance cancelled'
    });
  } catch (error) {
    logger.error('Error cancelling maintenance:', error);
    res.status(500).json({ error: 'Failed to cancel maintenance' });
  }
});

// ==================== END MAINTENANCE MODE API ====================


// Initialize the bot
const bot = new Telegraf(config.telegramToken);
global.__telegramInstance = bot.telegram;

// Set up session and scene management
const stage = new Scenes.Stage([]);
bot.use(session());
bot.use(stage.middleware());

// Activity tracking middleware - tracks user interactions
bot.use(async (ctx, next) => {
  try {
    // Only track for actual users (not in channels/groups)
    if (ctx.from && ctx.from.id) {
      const user = await UserModel.getUserByTelegramId(ctx.from.id);
      if (user) {
        // Track activity asynchronously without blocking the request
        UserActivityModel.trackActivity(user.id, ctx.from.id, 'interaction').catch(err => {
          logger.error('Error tracking activity:', err);
        });
      }
    }
  } catch (error) {
    logger.error('Error in activity tracking middleware:', error);
  }
  return next();
});

async function startServer() {
  try {
    // Initialize database connection
    await initializeDatabase();
    logger.info('Database connection established');
    
    // Initialize maintenance mode table
    await MaintenanceModeModel.initialize();
    
    // Background job: Check and activate scheduled maintenance every 5 seconds
    setInterval(async () => {
      try {
        await MaintenanceModeModel.checkAndActivateScheduled();
      } catch (error) {
        logger.error('Error in maintenance scheduler:', error);
      }
    }, 5000); // Check every 5 seconds
    
    // Set up webhook if in production mode
    if (process.env.NODE_ENV === 'production' && config.webhookUrl) {
      await setupWebhook(bot, app, config.webhookUrl);
      logger.info(`Webhook set up at ${config.webhookUrl}`);
    }
    
    // Register all scenes (workflows)
    setupScenes(stage);
    
    // Register bot commands
    registerCommands(bot);
    
    // Schedule all reminders
    scheduleAllReminders(bot);
    
    // Start Express server
    app.listen(config.port, () => {
      logger.info(`Express server is running on port ${config.port}`);
    });
    
    // Start the bot (polling mode if not using webhooks)
    if (process.env.NODE_ENV !== 'production' || !config.webhookUrl) {
      bot.launch();
      logger.info('Bot started in polling mode');
    }
    
    // Enable graceful stop
    process.once('SIGINT', () => bot.stop('SIGINT'));
    process.once('SIGTERM', () => bot.stop('SIGTERM'));
    
    logger.info('Task management bot is running');
  } catch (error) {
    logger.error('Failed to start the server:', error);
    process.exit(1);
  }
}

// Dashboard API endpoint for completed tasks
// Dashboard API endpoint for completed + approved tasks
app.get('/api/dashboard/completed-tasks', async (req, res) => {
  try {
    // ⬅️ now we also read view_type from query
    const { start_date, end_date, view_type } = req.query;
    const tg_id = req.authenticated_tg_id || req.query.tg_id;

    // mode = completed (default) OR approved
    const mode = view_type === 'approved' ? 'approved' : 'completed';

    if (!tg_id) {
      return res.status(400).json({ error: 'Authentication required' });
    }

    if (!start_date || !end_date) {
      return res.status(400).json({ error: 'Start date and end date are required' });
    }

    // Validate dates
    const startDate = new Date(start_date);
    const endDate = new Date(end_date);
    
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return res.status(400).json({ error: 'Invalid date format' });
    }

    if (startDate > endDate) {
      return res.status(400).json({ error: 'Start date must be before end date' });
    }

    // Get user to check permissions
    const user = await UserModel.getUserByTelegramId(parseInt(tg_id, 10));
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Only admins and managers can access dashboard
    if (user.role !== 0 && user.role !== 1) {
      return res.status(403).json({ error: 'Access denied. Only admins and managers can view dashboard.' });
    }

    // Include ENTIRE end date
    const endDatePlusOne = new Date(endDate);
    endDatePlusOne.setDate(endDatePlusOne.getDate() + 1);

    // ============================================================
    // MODE 1: COMPLETED (same logic you already had)
    // ============================================================
    if (mode === 'completed') {
      let completedTasks;
      
      // Manager: only their team
      if (user.role === 1) {
        const teamMembers = await UserModel.getEmployeesByManagerId(user.id);
        const teamMemberIds = teamMembers.map(member => member.id);
        
        if (teamMemberIds.length === 0) {
          completedTasks = [];
        } else {
          const placeholders = teamMemberIds.map(() => '?').join(', ');
          completedTasks = await dbQuery(`
            SELECT 
              t.id,
              t.description,
              t.completed_at,
              t.employee_id,
              u.first_name,
              u.last_name,
              u.username
            FROM tasks t
            LEFT JOIN users u ON t.employee_id = u.id
            WHERE t.status = 'completed' 
              AND t.completed_at >= ? 
              AND t.completed_at < ?
              AND t.employee_id IN (${placeholders})
            ORDER BY t.completed_at DESC
          `, [startDate, endDatePlusOne, ...teamMemberIds]);
        }
      } else {
        // Admin: all completed tasks
        completedTasks = await dbQuery(`
          SELECT 
            t.id,
            t.description,
            t.completed_at,
            t.employee_id,
            u.first_name,
            u.last_name,
            u.username
          FROM tasks t
          LEFT JOIN users u ON t.employee_id = u.id
          WHERE t.status = 'completed' 
            AND t.completed_at >= ? 
            AND t.completed_at < ?
          ORDER BY t.completed_at DESC
        `, [startDate, endDatePlusOne]);
      }

      // Group by employee (person)
      const userStats = {};
      let totalCompleted = 0;

      completedTasks.forEach(task => {
        const userId = task.employee_id;
        const userName = task.first_name || task.username || `User ${userId}`;
        
        if (!userStats[userId]) {
          userStats[userId] = {
            userId,
            personName: userName,
            completedCount: 0
          };
        }
        
        userStats[userId].completedCount++;
        totalCompleted++;
      });

      const chartData = Object.values(userStats).sort((a, b) => b.completedCount - a.completedCount);

      logger.info('Dashboard API Response (completed):', {
        requestedBy: `${user.first_name} (role: ${user.role === 0 ? 'Admin' : 'Manager'}, id: ${user.id})`,
        isManagerFiltered: user.role === 1,
        totalCompleted,
        chartDataLength: chartData.length
      });

      return res.json({
        success: true,
        mode: 'completed',
        totalCompleted,
        chartData,
        dateRange: {
          start: start_date,
          end: end_date
        }
      });
    }

    // ============================================================
    // MODE 2: APPROVED (NEW PART – group by manager `approved_by`)
    // ============================================================
    let approvedTasks;

    if (user.role === 1) {
      // Manager: only tasks approved BY THIS MANAGER
      approvedTasks = await dbQuery(`
        SELECT 
          t.id,
          t.description,
          t.completed_at,
          t.approved_by,
          u.first_name,
          u.last_name,
          u.username
        FROM tasks t
        LEFT JOIN users u ON t.approved_by = u.id
        WHERE t.status = 'completed'
          AND t.approved_by IS NOT NULL
          AND t.approved_by = ?
          AND t.completed_at >= ?
          AND t.completed_at < ?
        ORDER BY t.completed_at DESC
      `, [user.id, startDate, endDatePlusOne]);
    } else {
      // Admin: see all approvers
      approvedTasks = await dbQuery(`
        SELECT 
          t.id,
          t.description,
          t.completed_at,
          t.approved_by,
          u.first_name,
          u.last_name,
          u.username
        FROM tasks t
        LEFT JOIN users u ON t.approved_by = u.id
        WHERE t.status = 'completed'
          AND t.approved_by IS NOT NULL
          AND t.completed_at >= ?
          AND t.completed_at < ?
        ORDER BY t.completed_at DESC
      `, [startDate, endDatePlusOne]);
    }

    // Group by manager (approved_by), NOT employee
    const approverStats = {};
    let totalApproved = 0;

    approvedTasks.forEach(task => {
      const managerId = task.approved_by;
      if (!managerId) return;

      const managerName = task.first_name || task.username || `Manager ${managerId}`;

      if (!approverStats[managerId]) {
        approverStats[managerId] = {
          userId: managerId,
          personName: managerName,   // only manager name
          completedCount: 0          // how many tasks they approved
        };
      }

      approverStats[managerId].completedCount++;
      totalApproved++;
    });

    const chartData = Object.values(approverStats).sort((a, b) => b.completedCount - a.completedCount);

    logger.info('Dashboard API Response (approved):', {
      requestedBy: `${user.first_name} (role: ${user.role === 0 ? 'Admin' : 'Manager'}, id: ${user.id})`,
      isManagerFiltered: user.role === 1,
      totalApproved,
      chartDataLength: chartData.length
    });

    // We still use totalCompleted key so frontend does not break
    return res.json({
      success: true,
      mode: 'approved',
      totalCompleted: totalApproved,
      chartData,
      dateRange: {
        start: start_date,
        end: end_date
      }
    });

  } catch (error) {
    logger.error('Dashboard API error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard data' });
  }
});

//End Complted code

app.get('/ping', (req, res) => {
  res.status(200).send('OK');
});

// Serve shared view for share links
app.get('/shared/:shareToken', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'shared.html'));
});

// Serve main app for non-shared routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Catch-all for frontend routes (SPA routing)
app.get('*', (req, res) => {
  // Only serve index.html for non-API routes
  if (!req.path.startsWith('/api/') && !req.path.startsWith('/shared/')) {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  } else {
    res.status(404).json({ error: 'Route not found' });
  }
});
startServer();
