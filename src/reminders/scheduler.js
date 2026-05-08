// src/reminders/scheduler.js
const cron = require('node-cron');
const logger = require('../utils/logger');
const UserModel = require('../models/userModel');
const TaskModel = require('../models/taskModel'); // optional, only if it has a pool
const mysql = require('mysql2/promise');
const nodemailer = require('nodemailer');

/* ================ schedule ================ */
/** Run every minute (Asia/Kolkata) */
/** const MANAGER_PDF_CRON = '* * * * *'; */
/** Run every day at 6:30pm (Asia/Kolkata) */
const MANAGER_PDF_CRON = '30 18 * * *';
const CRON_TZ = 'Asia/Kolkata';

const norm   = (s) => String(s || '').toLowerCase().trim();
const squash = (s) => norm(s).replace(/[\s_-]+/g, '');

// 👉 helper: check if a date is "today" in India (Asia/Kolkata)
function isTodayInIndia(date) {
  if (!date) return false;
  const d = new Date(date);
  if (!Number.isFinite(d.getTime())) return false;

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });

  const todayStr = formatter.format(new Date());
  const dateStr  = formatter.format(d);
  return dateStr === todayStr;
}

/* ================ DB ================ */
let fallbackPool = null;

function tryLoadDatabaseModule() {
  const candidates = [
    '../database','../../database','../../../database',
    '../db','../../db',
    '../models/database','../../models/database'
  ];
  for (const p of candidates) {
    try { return require(p); } catch (_) {}
  }
  return null;
}

async function ensureFallbackPool() {
  if (fallbackPool) return fallbackPool;
  const {
    DB_HOST='localhost',
    DB_USER='root',
    DB_PASSWORD='',
    DB_NAME='task_manager',
    DB_PORT='3306',
    DB_CONN_LIMIT='10'
  } = process.env;

  fallbackPool = mysql.createPool({
    host: DB_HOST,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    port: Number(DB_PORT),
    waitForConnections: true,
    connectionLimit: Number(DB_CONN_LIMIT) || 10,
    queueLimit: 0,
    timezone: 'Z',
  });
  logger.info('scheduler.js: created its own MySQL pool from ENV.');
  return fallbackPool;
}

async function getQuery() {
  const Database = tryLoadDatabaseModule();

  if (Database?.pool?.query) {
    return async (sql, params=[]) => (await Database.pool.query(sql, params))[0];
  }
  if (typeof Database?.query === 'function') {
    return async (sql, params=[]) => {
      const res = await Database.query(sql, params);
      return Array.isArray(res) ? (Array.isArray(res[0]) ? res[0] : res) : res;
    };
  }
  if (TaskModel?.pool?.query) {
    return async (sql, params=[]) => (await TaskModel.pool.query(sql, params))[0];
  }
  const pool = await ensureFallbackPool();
  return async (sql, params=[]) => (await pool.query(sql, params))[0];
}

/* ================ Names ================ */
function joinName(first, last, username, email, phone, fallbackId) {
  const full = [first, last].filter(Boolean).join(' ').trim();
  return full || username || email || phone || (fallbackId ? `Employee ${fallbackId}` : 'Employee');
}

async function getManagerRecord(managerId) {
  const q = await getQuery();
  const rows = await q(
    `SELECT id, first_name, last_name, username, email, phone
       FROM users WHERE id=? LIMIT 1`,
    [managerId]
  );
  if (rows && rows[0]) {
    const u = rows[0];
    return {
      id: u.id,
      name: joinName(u.first_name, u.last_name, u.username, u.email, u.phone, u.id),
      email: u.email || null
    };
  }
  return { id: managerId, name: `Manager ${managerId}`, email: null };
}

/* ================ Team & Tasks ================ */
/**
 * Team logic:
 * - Sab users ko users table se load karte hain.
 * - Har user ka "root manager" nikalte hain (manager chain ke top tak).
 * - Jis manager ke liye PDF ban raha hai, uska root = targetRoot.
 * - Jinke root == targetRoot, woh sab ek hi team.
 */
async function getTeamMembersIncludingManager(managerId) {
  const q = await getQuery();

  let rows = [];
  try {
    rows = await q(
      `SELECT id, manager_id, first_name, last_name, username, email, phone
         FROM users`
    );
  } catch (e) {
    logger.error('Error loading users for team:', e);
    return [await getManagerRecord(managerId)];
  }

  const usersMap = new Map();
  (rows || []).forEach(u => {
    usersMap.set(u.id, u);
  });

  function findRoot(id) {
    const visited = new Set();
    let currentId = id;

    while (true) {
      if (visited.has(currentId)) return id; // cycle safety
      visited.add(currentId);

      const u = usersMap.get(currentId);
      if (!u) return id;

      const mid = u.manager_id;
      if (!mid || mid === 0 || mid === currentId) {
        return currentId;
      }
      currentId = mid;
    }
  }

  const targetRoot = findRoot(managerId);

  const team = [];
  const seen = new Set();

  for (const u of rows || []) {
    const root = findRoot(u.id);
    if (root === targetRoot) {
      const id = u.id;
      if (seen.has(id)) continue;
      seen.add(id);
      team.push({
        id,
        name: joinName(u.first_name, u.last_name, u.username, u.email, u.phone, u.id)
      });
    }
  }

  if (!seen.has(managerId)) {
    const u = usersMap.get(managerId);
    if (u) {
      team.unshift({
        id: managerId,
        name: joinName(u.first_name, u.last_name, u.username, u.email, u.phone, u.id)
      });
    } else {
      team.unshift({ id: managerId, name: `Manager ${managerId}` });
    }
  } else {
    const idx = team.findIndex(t => t.id === managerId);
    if (idx > 0) {
      const [mgr] = team.splice(idx, 1);
      team.unshift(mgr);
    }
  }

  return team;
}

// ✅ Basic flags from status (due_date yahan use nahi ho raha)
function classifyTask(row) {
  const s = squash(row.status);
  const completed = ['completed','complete','done','finished','approved'].includes(s);
  const overdueTag = ['overdue','pastdue','late'].includes(s);
  return { completed, overdueTag };
}

async function fetchTasksForAssignees(assigneeIds) {
  if (!assigneeIds.length) return [];
  const q = await getQuery();
  const ph = new Array(assigneeIds.length).fill('?').join(', ');

  // 🔁 UPDATED: remove status/due_date filter so that
  // tasks WITHOUT due_date also come in (they can become pending)
  const rows = await q(
    `
      SELECT
        t.id,
        t.description,
        t.status,
        t.due_date,
        t.completed_at,
        t.created_at,
        COALESCE(t.assignee_user_id, t.employee_id) AS assignee_id
      FROM tasks t
      WHERE
        (t.assignee_user_id IN (${ph}) OR t.employee_id IN (${ph}))
      ORDER BY COALESCE(t.due_date,'9999-12-31'), t.id
    `,
    [...assigneeIds, ...assigneeIds]
  );

  const tasks = [];

  for (const r of rows || []) {
    const cls = classifyTask(r);

    // ✅ Completed today only (India time)
    const completedToday =
      cls.completed &&
      isTodayInIndia(r.completed_at);

    // ✅ Overdue (tumhari definition):
    // "aaj ka task (due_date = today India) jo abhi tak complete nahi hua"
    const overdueTodayPending =
      !cls.completed &&
      isTodayInIndia(r.due_date);

    // ✅ Pending:
    // not completed, not overdue, created today (India)
    // INCLUDING tasks with no due_date
    const pendingToday =
      !cls.completed &&
      !overdueTodayPending &&
      isTodayInIndia(r.created_at);

    // Sirf teen hi allow:
    // 1) aaj complete huye
    // 2) aaj due-date wale pending tasks (overdue)
    // 3) aaj create huye pending tasks (due_date ho ya NA ho)
    if (!completedToday && !overdueTodayPending && !pendingToday) continue;

    tasks.push({
      id: r.id,
      assignee_id: r.assignee_id,
      description: r.description || '',
      status: r.status,
      due_date: r.due_date,
      created_at: r.created_at,   // 👉 store created_at for sorting last 3
      isCompleted: completedToday,
      isOverdue:   overdueTodayPending,
      isPending:   pendingToday
    });
  }

  return tasks;
}

/* ================ PDF (MULTI-PAGE) ================ */
async function buildManagerPdfBuffer(managerId) {
  const manager = await getManagerRecord(managerId);
  const team = await getTeamMembersIncludingManager(managerId);
  const ids  = team.map(t => t.id);
  const tasks = await fetchTasksForAssignees(ids);

  // Group tasks by employee (completed / overdue / pending)
  const byEmp = new Map();
  team.forEach(e => byEmp.set(e.id, { name: e.name, completed: [], overdue: [], pending: [] }));
  tasks.forEach(t => {
    if (!byEmp.has(t.assignee_id)) return;
    const g = byEmp.get(t.assignee_id);
    if (t.isCompleted) g.completed.push(t);
    if (t.isOverdue)   g.overdue.push(t);
    if (t.isPending)   g.pending.push(t);
  });

  // === Summary rows: full counts (including ALL pending tasks) ===
  const summaryRows = [];
  byEmp.forEach((bucket) => {
    const pendingCount   = bucket.pending.length;
    const completedCount = bucket.completed.length;
    const overdueCount   = bucket.overdue.length;
    if (pendingCount || completedCount || overdueCount) {
      summaryRows.push({
        empName: bucket.name,
        pendingCount,
        completedCount,
        overdueCount
      });
    }
  });

  // === Flat rows for tables ===
  const completedRows = [];
  const overdueRows   = [];
  const pendingRows   = [];

  byEmp.forEach((bucket) => {
    const empName = bucket.name;

    // Completed: all (no limit)
    bucket.completed.forEach(task => completedRows.push({ empName, task }));

    // Overdue: all (no limit)
    bucket.overdue.forEach(task   => overdueRows.push({ empName, task }));

    // Pending: ONLY LAST 3 per employee (by created_at / fallback to array order)
    if (bucket.pending && bucket.pending.length) {
      // sort by created_at if available, oldest -> newest
      const sorted = [...bucket.pending].sort((a, b) => {
        const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
        const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
        return ta - tb;
      });
      const startIndex = Math.max(sorted.length - 3, 0);
      const lastThree = sorted.slice(startIndex); // newest 3

      lastThree.forEach(task => pendingRows.push({ empName, task }));
    }
  });

  const PDFDocument = require('pdfkit');
  const chunks = [];
  const doc = new PDFDocument({ size: 'A4', margin: 36, autoFirstPage: true });
  doc.on('data', d => chunks.push(d));
  doc.on('end', () => {});

  const margin  = 36;
  const headerH = 78;
  const footerH = 22;

  const pageW = doc.page.width;
  const pageH = doc.page.height;
  const innerW = pageW - margin * 2;

  /* ---- header (date only, no time) ---- */
  function drawHeader(title) {
    const topY = margin;

    const generatedStr = new Date().toLocaleDateString('en-IN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });

    doc.font('Helvetica-Bold').fontSize(16)
      .text(title, margin, topY, { width: innerW, align: 'center' });
    doc.font('Helvetica').fontSize(11)
      .text(`Manager: ${manager.name}`, { width: innerW, align: 'center' });
    doc.text(`Generated: ${generatedStr}`, { width: innerW, align: 'center' });
  }

  function drawFooter(pageNum) {
    doc.font('Helvetica').fontSize(9).fill('#64748B')
      .text(`Page ${pageNum}`, margin, pageH - footerH, {
        width: innerW, height: footerH - 2, align: 'right', lineBreak: false
      })
      .fill('#000000');
  }

  const dateFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  };

  // === PAGE 1: Summary + Overdue + Completed + Pending (partial) ===
  function drawCombinedPage(summaryRows, overdueRows, completedRows, pendingRows, pageNum) {
    drawHeader('Daily Tasks');

    const pageBodyBottom = pageH - margin - footerH - 12;

    /* --------- 1) SUMMARY TABLE (top) --------- */
    const tableTopY1   = margin + headerH;
    const headerRowH1  = 20;
    const bodyTopY1    = tableTopY1 + headerRowH1;
    const bodyBottomY1 = pageBodyBottom - 260;

    // Name | Pending | Completed | Overdue
    const employeeColW1  = Math.floor(innerW * 0.5);
    const pendingColW1   = Math.floor(innerW * 0.16);
    const completedColW1 = Math.floor(innerW * 0.17);
    const overdueColW1   = innerW - (employeeColW1 + pendingColW1 + completedColW1);

    // Summary title
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827')
      .text('Summary', margin, tableTopY1 - 18, { width: innerW, align: 'left' });

    doc.lineWidth(1).strokeColor('#E5E7EB').fillColor('#F3F4F6');
    doc.rect(margin, tableTopY1, employeeColW1, headerRowH1).fillAndStroke();
    doc.rect(margin + employeeColW1, tableTopY1, pendingColW1, headerRowH1).fillAndStroke();
    doc.rect(margin + employeeColW1 + pendingColW1, tableTopY1, completedColW1, headerRowH1).fillAndStroke();
    doc.rect(margin + employeeColW1 + pendingColW1 + completedColW1, tableTopY1, overdueColW1, headerRowH1).fillAndStroke();

    const headerTextY1 = tableTopY1 + 5;
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827');
    doc.text('Name',    margin + 4,                                   headerTextY1, { width: employeeColW1  - 8, ellipsis: true });
    doc.text('Pending', margin + employeeColW1 + 4,                   headerTextY1, { width: pendingColW1   - 8, ellipsis: true });
    doc.text('Completed', margin + employeeColW1 + pendingColW1 + 4,  headerTextY1, { width: completedColW1 - 8, ellipsis: true });
    doc.text('Overdue', margin + employeeColW1 + pendingColW1 + completedColW1 + 4,
             headerTextY1, { width: overdueColW1 - 8, ellipsis: true });

    doc.font('Helvetica').fontSize(9).fillColor('#111827');

    let y1 = bodyTopY1;
    const padX1 = 4;
    const padY1 = 3;
    let summaryShown = 0;

    if (!summaryRows.length) {
      doc.font('Helvetica-Oblique').fontSize(11).fillColor('#6B7280')
        .text('No tasks to show', margin, bodyTopY1 + 24, {
          width: innerW, align: 'center'
        })
        .fillColor('#111827');
      y1 = bodyTopY1 + 48;
    } else {
      for (const row of summaryRows) {
        const empText       = row.empName;
        const pendingText   = String(row.pendingCount || 0);
        const completedText = String(row.completedCount || 0);
        const overdueText   = String(row.overdueCount || 0);

        const hEmp       = doc.heightOfString(empText,       { width: employeeColW1  - padX1 * 2 });
        const hPending   = doc.heightOfString(pendingText,   { width: pendingColW1   - padX1 * 2 });
        const hCompleted = doc.heightOfString(completedText, { width: completedColW1 - padX1 * 2 });
        const hOverdue   = doc.heightOfString(overdueText,   { width: overdueColW1   - padX1 * 2 });
        const rowH       = Math.max(hEmp, hPending, hCompleted, hOverdue) + padY1 * 2;

        if (y1 + rowH > bodyBottomY1) break;

        doc.strokeColor('#E5E7EB').lineWidth(0.5)
          .moveTo(margin, y1)
          .lineTo(margin + innerW, y1)
          .stroke();
        doc.moveTo(margin, y1 + rowH)
          .lineTo(margin + innerW, y1 + rowH)
          .stroke();

        // vertical lines
        doc.moveTo(margin + employeeColW1, y1)
          .lineTo(margin + employeeColW1, y1 + rowH)
          .stroke();
        doc.moveTo(margin + employeeColW1 + pendingColW1, y1)
          .lineTo(margin + employeeColW1 + pendingColW1, y1 + rowH)
          .stroke();
        doc.moveTo(margin + employeeColW1 + pendingColW1 + completedColW1, y1)
          .lineTo(margin + employeeColW1 + pendingColW1 + completedColW1, y1 + rowH)
          .stroke();

        let cellX = margin + padX1;
        let cellY = y1 + padY1;

        doc.fillColor('#111827').font('Helvetica').fontSize(9);
        // Name
        doc.text(empText, cellX, cellY, {
          width: employeeColW1 - padX1 * 2,
          ellipsis: true
        });

        // Pending
        cellX = margin + employeeColW1 + padX1;
        doc.text(pendingText, cellX, cellY, {
          width: pendingColW1 - padX1 * 2,
          ellipsis: true
        });

        // Completed
        cellX = margin + employeeColW1 + pendingColW1 + padX1;
        doc.text(completedText, cellX, cellY, {
          width: completedColW1 - padX1 * 2,
          ellipsis: true
        });

        // Overdue
        cellX = margin + employeeColW1 + pendingColW1 + completedColW1 + padX1;
        doc.text(overdueText, cellX, cellY, {
          width: overdueColW1 - padX1 * 2,
          ellipsis: true
        });

        y1 += rowH;
        summaryShown++;
      }

      if (summaryRows.length > summaryShown && y1 + 12 <= bodyBottomY1) {
        doc.font('Helvetica-Oblique').fontSize(9).fillColor('#6B7280')
          .text(`+ ${summaryRows.length - summaryShown} more employees…`, margin, y1 + 4, {
            width: innerW, ellipsis: true
          })
          .fillColor('#111827');
        y1 += 24;
      }
    }

    let currentY = y1 + 24;

    /* --------- 2) OVERDUE TASKS TABLE (partial) --------- */
    const employeeColW2 = Math.floor(innerW * 0.18);
    const taskColW2     = Math.floor(innerW * 0.62);
    const dueColW2      = innerW - (employeeColW2 + taskColW2);

    doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827')
      .text('Overdue Tasks', margin, currentY, { width: innerW });

    const tableTopY2   = currentY + 18;
    const headerRowH2  = 20;
    const bodyTopY2    = tableTopY2 + headerRowH2;
    const bodyBottomY2 = pageBodyBottom - 160;

    doc.lineWidth(1).strokeColor('#E5E7EB').fillColor('#F3F4F6');
    doc.rect(margin, tableTopY2, employeeColW2, headerRowH2).fillAndStroke();
    doc.rect(margin + employeeColW2, tableTopY2, taskColW2, headerRowH2).fillAndStroke();
    doc.rect(margin + employeeColW2 + taskColW2, tableTopY2, dueColW2, headerRowH2).fillAndStroke();

    const headerTextY2 = tableTopY2 + 5;
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827');
    doc.text('Name', margin + 4, headerTextY2, { width: employeeColW2 - 8, ellipsis: true });
    doc.text('Task', margin + employeeColW2 + 4, headerTextY2, { width: taskColW2 - 8, ellipsis: true });
    doc.text('Due Date/Time', margin + employeeColW2 + taskColW2 + 4, headerTextY2, { width: dueColW2 - 8, ellipsis: true });

    doc.font('Helvetica').fontSize(9).fillColor('#111827');

    let y2 = bodyTopY2;
    const padX2 = 4;
    const padY2 = 3;
    let overdueShown = 0;
    let overdueNextIndex = 0;

    if (!overdueRows.length) {
      doc.font('Helvetica-Oblique').fontSize(9).fillColor('#6B7280')
        .text('No overdue tasks', margin, bodyTopY2 + 16, {
          width: innerW, align: 'center'
        })
        .fillColor('#111827');
      y2 = bodyTopY2 + 40;
      overdueNextIndex = 0;
    } else {
      for (let i = 0; i < overdueRows.length; i++) {
        const row   = overdueRows[i];
        const desc  = row.task.description || '(no description)';
        const dueVal = row.task.due_date
          ? new Date(row.task.due_date).toLocaleString('en-IN', dateFormatOptions)
          : '—';
        const empText = row.empName;

        const hEmp  = doc.heightOfString(empText, { width: employeeColW2 - padX2 * 2 });
        const hTask = doc.heightOfString(desc,    { width: taskColW2     - padX2 * 2 });
        const hDue  = doc.heightOfString(dueVal,  { width: dueColW2      - padX2 * 2 });
        const rowH  = Math.max(hEmp, hTask, hDue) + padY2 * 2;

        if (y2 + rowH > bodyBottomY2) {
          overdueNextIndex = i; // yahan se next page start hoga
          break;
        }

        doc.strokeColor('#E5E7EB').lineWidth(0.5)
          .moveTo(margin, y2)
          .lineTo(margin + innerW, y2)
          .stroke();
        doc.moveTo(margin, y2 + rowH)
          .lineTo(margin + innerW, y2 + rowH)
          .stroke();

        doc.moveTo(margin + employeeColW2, y2)
          .lineTo(margin + employeeColW2, y2 + rowH)
          .stroke();
        doc.moveTo(margin + employeeColW2 + taskColW2, y2)
          .lineTo(margin + innerW, y2 + rowH)
          .stroke();

        let cellX = margin + padX2;
        let cellY = y2 + padY2;

        doc.fillColor('#111827').font('Helvetica').fontSize(9);
        doc.text(empText, cellX, cellY, {
          width: employeeColW2 - padX2 * 2,
          ellipsis: true
        });

        cellX = margin + employeeColW2 + padX2;
        doc.text(desc, cellX, cellY, {
          width: taskColW2 - padX2 * 2,
          ellipsis: true
        });

        cellX = margin + employeeColW2 + taskColW2 + padX2;
        doc.text(dueVal, cellX, cellY, {
          width: dueColW2 - padX2 * 2,
          ellipsis: true
        });

        y2 += rowH;
        overdueShown++;
        overdueNextIndex = i + 1;
      }

      if (overdueRows.length > overdueShown && y2 + 12 <= bodyBottomY2) {
        doc.font('Helvetica-Oblique').fontSize(9).fillColor('#6B7280')
          .text(`+ ${overdueRows.length - overdueShown} more tasks…`, margin, y2 + 4, {
            width: innerW, ellipsis: true
          })
          .fillColor('#111827');
        y2 += 24;
      }
    }

    currentY = y2 + 24;
    if (currentY > pageBodyBottom - 80) {
      drawFooter(pageNum);
      return { overdueNextIndex, completedNextIndex: 0, pendingNextIndex: 0, pageNum };
    }

    /* --------- 3) COMPLETED TASKS TABLE (partial) --------- */
    // ✅ Only Name + Task (no Due Date column)
    const employeeColW3 = Math.floor(innerW * 0.25);
    const taskColW3     = innerW - employeeColW3;

    doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827')
      .text('Completed Tasks', margin, currentY, { width: innerW });

    const tableTopY3   = currentY + 18;
    const headerRowH3  = 20;
    const bodyTopY3    = tableTopY3 + headerRowH3;
    const bodyBottomY3 = pageBodyBottom - 40;

    doc.lineWidth(1).strokeColor('#E5E7EB').fillColor('#F3F4F6');
    doc.rect(margin, tableTopY3, employeeColW3, headerRowH3).fillAndStroke();
    doc.rect(margin + employeeColW3, tableTopY3, taskColW3, headerRowH3).fillAndStroke();

    const headerTextY3 = tableTopY3 + 5;
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827');
    doc.text('Name', margin + 4, headerTextY3, { width: employeeColW3 - 8, ellipsis: true });
    doc.text('Task', margin + employeeColW3 + 4, headerTextY3, { width: taskColW3 - 8, ellipsis: true });

    doc.font('Helvetica').fontSize(9).fillColor('#111827');

    let y3 = bodyTopY3;
    const padX3 = 4;
    const padY3 = 3;
    let completedShown = 0;
    let completedNextIndex = 0;

    if (!completedRows.length) {
      doc.font('Helvetica-Oblique').fontSize(9).fillColor('#6B7280')
        .text('No completed tasks', margin, bodyTopY3 + 16, {
          width: innerW, align: 'center'
        })
        .fillColor('#111827');
      y3 = bodyTopY3 + 40;
      completedNextIndex = 0;
    } else {
      for (let i = 0; i < completedRows.length; i++) {
        const row   = completedRows[i];
        const desc  = row.task.description || '(no description)';
        const empText = row.empName;

        const hEmp  = doc.heightOfString(empText, { width: employeeColW3 - padX3 * 2 });
        const hTask = doc.heightOfString(desc,    { width: taskColW3     - padX3 * 2 });
        const rowH  = Math.max(hEmp, hTask) + padY3 * 2;

        if (y3 + rowH > bodyBottomY3) {
          completedNextIndex = i;
          break;
        }

        doc.strokeColor('#E5E7EB').lineWidth(0.5)
          .moveTo(margin, y3)
          .lineTo(margin + innerW, y3)
          .stroke();
        doc.moveTo(margin, y3 + rowH)
          .lineTo(margin + innerW, y3 + rowH)
          .stroke();

        doc.moveTo(margin + employeeColW3, y3)
          .lineTo(margin + employeeColW3, y3 + rowH)
          .stroke();

        let cellX = margin + padX3;
        let cellY = y3 + padY3;

        doc.fillColor('#111827').font('Helvetica').fontSize(9);
        doc.text(empText, cellX, cellY, {
          width: employeeColW3 - padX3 * 2,
          ellipsis: true
        });

        cellX = margin + employeeColW3 + padX3;
        doc.text(desc, cellX, cellY, {
          width: taskColW3 - padX3 * 2,
          ellipsis: true
        });

        y3 += rowH;
        completedShown++;
        completedNextIndex = i + 1;
      }

      // 🔧 BUGFIX: bodyBodyBottom → bodyBottomY3 (otherwise crash)
      if (completedRows.length > completedShown && y3 + 12 <= bodyBottomY3) {
        doc.font('Helvetica-Oblique').fontSize(9).fillColor('#6B7280')
          .text(`+ ${completedRows.length - completedShown} more completed tasks…`, margin, y3 + 4, {
            width: innerW, ellipsis: true
          })
          .fillColor('#111827');
        y3 += 24;
      }
    }

    // ---- 4) PENDING TASKS TABLE (last on first page, if space) ----
    let pendingNextIndex = 0;
    currentY = y3 + 24;

    if (currentY <= pageBodyBottom - 40) {
      const employeeColW4 = employeeColW2;
      const taskColW4     = taskColW2;
      const dueColW4      = dueColW2;

      doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827')
        .text('Pending Tasks', margin, currentY, { width: innerW });

      const tableTopY4   = currentY + 18;
      const headerRowH4  = 20;
      const bodyTopY4    = tableTopY4 + headerRowH4;
      const bodyBottomY4 = pageBodyBottom;

      doc.lineWidth(1).strokeColor('#E5E7EB').fillColor('#F3F4F6');
      doc.rect(margin, tableTopY4, employeeColW4, headerRowH4).fillAndStroke();
      doc.rect(margin + employeeColW4, tableTopY4, taskColW4, headerRowH4).fillAndStroke();
      doc.rect(margin + employeeColW4 + taskColW4, tableTopY4, dueColW4, headerRowH4).fillAndStroke();

      const headerTextY4 = tableTopY4 + 5;
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827');
      doc.text('Name', margin + 4, headerTextY4, { width: employeeColW4 - 8, ellipsis: true });
      doc.text('Task', margin + employeeColW4 + 4, headerTextY4, { width: taskColW4 - 8, ellipsis: true });
      doc.text('Due Date/Time', margin + employeeColW4 + taskColW4 + 4, headerTextY4, { width: dueColW4 - 8, ellipsis: true });

      doc.font('Helvetica').fontSize(9).fillColor('#111827');

      let y4 = bodyTopY4;
      const padX4 = 4;
      const padY4 = 3;
      let pendingShown = 0;

      if (!pendingRows.length) {
        doc.font('Helvetica-Oblique').fontSize(9).fillColor('#6B7280')
          .text('No pending tasks', margin, bodyTopY4 + 16, {
            width: innerW, align: 'center'
          })
          .fillColor('#111827');
        pendingNextIndex = 0;
      } else {
        for (let i = 0; i < pendingRows.length; i++) {
          const row   = pendingRows[i];
          const desc  = row.task.description || '(no description)';
          const dueVal = row.task.due_date
            ? new Date(row.task.due_date).toLocaleString('en-IN', dateFormatOptions)
            : '—';
          const empText = row.empName;

          const hEmp  = doc.heightOfString(empText, { width: employeeColW4 - padX4 * 2 });
          const hTask = doc.heightOfString(desc,    { width: taskColW4     - padX4 * 2 });
          const hDue  = doc.heightOfString(dueVal,  { width: dueColW4      - padX4 * 2 });
          const rowH  = Math.max(hEmp, hTask, hDue) + padY4 * 2;

          if (y4 + rowH > bodyBottomY4) {
            pendingNextIndex = i;
            break;
          }

          doc.strokeColor('#E5E7EB').lineWidth(0.5)
            .moveTo(margin, y4)
            .lineTo(margin + innerW, y4)
            .stroke();
          doc.moveTo(margin, y4 + rowH)
            .lineTo(margin + innerW, y4 + rowH)
            .stroke();

          doc.moveTo(margin + employeeColW4, y4)
            .lineTo(margin + employeeColW4, y4 + rowH)
            .stroke();
          doc.moveTo(margin + employeeColW4 + taskColW4, y4)
            .lineTo(margin + employeeColW4 + taskColW4, y4 + rowH)
            .stroke();

          let cellX = margin + padX4;
          let cellY = y4 + padY4;

          doc.fillColor('#111827').font('Helvetica').fontSize(9);
          doc.text(empText, cellX, cellY, {
            width: employeeColW4 - padX4 * 2,
            ellipsis: true
          });

          cellX = margin + employeeColW4 + padX4;
          doc.text(desc, cellX, cellY, {
            width: taskColW4 - padX4 * 2,
            ellipsis: true
          });

          cellX = margin + employeeColW4 + taskColW4 + padX4;
          doc.text(dueVal, cellX, cellY, {
            width: dueColW4 - padX4 * 2,
            ellipsis: true
          });

          y4 += rowH;
          pendingShown++;
          pendingNextIndex = i + 1;
        }

        if (pendingRows.length > pendingShown && y4 + 12 <= bodyBottomY4) {
          doc.font('Helvetica-Oblique').fontSize(9).fillColor('#6B7280')
            .text(`+ ${pendingRows.length - pendingShown} more pending tasks…`, margin, y4 + 4, {
              width: innerW, ellipsis: true
            })
            .fillColor('#111827');
        }
      }
    } else {
      pendingNextIndex = 0;
    }

    drawFooter(pageNum);
    return { overdueNextIndex, completedNextIndex, pendingNextIndex, pageNum };
  }

  // Extra overdue pages (NO HEADER, sirf table + footer)
  function drawOverdueExtraPages(overdueRows, startIndex, pageNum) {
    const employeeColW = Math.floor(innerW * 0.18);
    const taskColW     = Math.floor(innerW * 0.62);
    const dueColW      = innerW - (employeeColW + taskColW);
    const headerRowH   = 20;

    let idx = startIndex;
    while (idx < overdueRows.length) {
      doc.addPage({ size: 'A4', margin: 36 });
      pageNum += 1;

      const pageBodyBottom = pageH - margin - footerH - 12;
      let currentY = margin; // 👈 no big header on extra pages

      doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827')
        .text('Overdue Tasks', margin, currentY, { width: innerW });

      const tableTopY = currentY + 18;
      const bodyTopY  = tableTopY + headerRowH;

      doc.lineWidth(1).strokeColor('#E5E7EB').fillColor('#F3F4F6');
      doc.rect(margin, tableTopY, employeeColW, headerRowH).fillAndStroke();
      doc.rect(margin + employeeColW, tableTopY, taskColW, headerRowH).fillAndStroke();
      doc.rect(margin + employeeColW + taskColW, tableTopY, dueColW, headerRowH).fillAndStroke();

      const headerTextY = tableTopY + 5;
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827');
      doc.text('Name', margin + 4, headerTextY, { width: employeeColW - 8, ellipsis: true });
      doc.text('Task', margin + employeeColW + 4, headerTextY, { width: taskColW - 8, ellipsis: true });
      doc.text('Due Date/Time', margin + employeeColW + taskColW + 4, headerTextY, { width: dueColW - 8, ellipsis: true });

      doc.font('Helvetica').fontSize(9).fillColor('#111827');

      let y = bodyTopY;
      const padX = 4;
      const padY = 3;

      while (idx < overdueRows.length) {
        const row   = overdueRows[idx];
        const desc  = row.task.description || '(no description)';
        const dueVal = row.task.due_date
          ? new Date(row.task.due_date).toLocaleString('en-IN', dateFormatOptions)
          : '—';
        const empText = row.empName;

        const hEmp  = doc.heightOfString(empText, { width: employeeColW - padX * 2 });
        const hTask = doc.heightOfString(desc,    { width: taskColW     - padX * 2 });
        const hDue  = doc.heightOfString(dueVal,  { width: dueColW      - padX * 2 });
        const rowH  = Math.max(hEmp, hTask, hDue) + padY * 2;

        if (y + rowH > pageBodyBottom) break;

        doc.strokeColor('#E5E7EB').lineWidth(0.5)
          .moveTo(margin, y)
          .lineTo(margin + innerW, y)
          .stroke();
        doc.moveTo(margin, y + rowH)
          .lineTo(margin + innerW, y + rowH)
          .stroke();

        doc.moveTo(margin + employeeColW, y)
          .lineTo(margin + employeeColW, y + rowH)
          .stroke();
        doc.moveTo(margin + employeeColW + taskColW, y)
          .lineTo(margin + employeeColW + taskColW, y + rowH)
          .stroke();

        let cellX = margin + padX;
        let cellY = y + padY;

        doc.fillColor('#111827').font('Helvetica').fontSize(9);
        doc.text(empText, cellX, cellY, {
          width: employeeColW - padX * 2,
          ellipsis: true
        });

        cellX = margin + employeeColW + padX;
        doc.text(desc, cellX, cellY, {
          width: taskColW - padX * 2,
          ellipsis: true
        });

        cellX = margin + employeeColW + taskColW + padX;
        doc.text(dueVal, cellX, cellY, {
          width: dueColW - padX * 2,
          ellipsis: true
        });

        y += rowH;
        idx++;
      }

      drawFooter(pageNum);
    }

    return { nextIndex: idx, pageNum };
  }

  // Extra completed pages (NO HEADER, sirf table + footer)
  // ✅ Yahan bhi sirf Name + Task, no Due Date column
  function drawCompletedExtraPages(completedRows, startIndex, pageNum) {
    const employeeColW = Math.floor(innerW * 0.25);
    const taskColW     = innerW - employeeColW;
    const headerRowH   = 20;

    let idx = startIndex;
    while (idx < completedRows.length) {
      doc.addPage({ size: 'A4', margin: 36 });
      pageNum += 1;

      const pageBodyBottom = pageH - margin - footerH - 12;
      let currentY = margin; // 👈 same: no big header

      doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827')
        .text('Completed Tasks', margin, currentY, { width: innerW });

      const tableTopY = currentY + 18;
      const bodyTopY  = tableTopY + headerRowH;

      doc.lineWidth(1).strokeColor('#E5E7EB').fillColor('#F3F4F6');
      doc.rect(margin, tableTopY, employeeColW, headerRowH).fillAndStroke();
      doc.rect(margin + employeeColW, tableTopY, taskColW, headerRowH).fillAndStroke();

      const headerTextY = tableTopY + 5;
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827');
      doc.text('Name', margin + 4, headerTextY, { width: employeeColW - 8, ellipsis: true });
      doc.text('Task', margin + employeeColW + 4, headerTextY, { width: taskColW - 8, ellipsis: true });

      doc.font('Helvetica').fontSize(9).fillColor('#111827');

      let y = bodyTopY;
      const padX = 4;
      const padY = 3;

      while (idx < completedRows.length) {
        const row   = completedRows[idx];
        const desc  = row.task.description || '(no description)';
        const empText = row.empName;

        const hEmp  = doc.heightOfString(empText, { width: employeeColW - padX * 2 });
        const hTask = doc.heightOfString(desc,    { width: taskColW     - padX * 2 });
        const rowH  = Math.max(hEmp, hTask) + padY * 2;

        if (y + rowH > pageBodyBottom) break;

        doc.strokeColor('#E5E7EB').lineWidth(0.5)
          .moveTo(margin, y)
          .lineTo(margin + innerW, y)
          .stroke();
        doc.moveTo(margin, y + rowH)
          .lineTo(margin + innerW, y + rowH)
          .stroke();

        doc.moveTo(margin + employeeColW, y)
          .lineTo(margin + employeeColW, y + rowH)
          .stroke();

        let cellX = margin + padX;
        let cellY = y + padY;

        doc.fillColor('#111827').font('Helvetica').fontSize(9);
        doc.text(empText, cellX, cellY, {
          width: employeeColW - padX * 2,
          ellipsis: true
        });

        cellX = margin + employeeColW + padX;
        doc.text(desc, cellX, cellY, {
          width: taskColW - padX * 2,
          ellipsis: true
        });

        y += rowH;
        idx++;
      }

      drawFooter(pageNum);
    }

    return { nextIndex: idx, pageNum };
  }

  // Extra pending pages (NO HEADER, sirf table + footer) – same style as Overdue table
  function drawPendingExtraPages(pendingRows, startIndex, pageNum) {
    const employeeColW = Math.floor(innerW * 0.18);
    const taskColW     = Math.floor(innerW * 0.62);
    const dueColW      = innerW - (employeeColW + taskColW);
    const headerRowH   = 20;

    let idx = startIndex;
    while (idx < pendingRows.length) {
      doc.addPage({ size: 'A4', margin: 36 });
      pageNum += 1;

      const pageBodyBottom = pageH - margin - footerH - 12;
      let currentY = margin; // 👈 same: no big header

      doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827')
        .text('Pending Tasks', margin, currentY, { width: innerW });

      const tableTopY = currentY + 18;
      const bodyTopY  = tableTopY + headerRowH;

      doc.lineWidth(1).strokeColor('#E5E7EB').fillColor('#F3F4F6');
      doc.rect(margin, tableTopY, employeeColW, headerRowH).fillAndStroke();
      doc.rect(margin + employeeColW, tableTopY, taskColW, headerRowH).fillAndStroke();
      doc.rect(margin + employeeColW + taskColW, tableTopY, dueColW, headerRowH).fillAndStroke();

      const headerTextY = tableTopY + 5;
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827');
      doc.text('Name', margin + 4, headerTextY, { width: employeeColW - 8, ellipsis: true });
      doc.text('Task', margin + employeeColW + 4, headerTextY, { width: taskColW - 8, ellipsis: true });
      doc.text('Due Date/Time', margin + employeeColW + taskColW + 4, headerTextY, { width: dueColW - 8, ellipsis: true });

      doc.font('Helvetica').fontSize(9).fillColor('#111827');

      let y = bodyTopY;
      const padX = 4;
      const padY = 3;

      while (idx < pendingRows.length) {
        const row   = pendingRows[idx];
        const desc  = row.task.description || '(no description)';
        const dueVal = row.task.due_date
          ? new Date(row.task.due_date).toLocaleString('en-IN', dateFormatOptions)
          : '—';
        const empText = row.empName;

        const hEmp  = doc.heightOfString(empText, { width: employeeColW - padX * 2 });
        const hTask = doc.heightOfString(desc,    { width: taskColW     - padX * 2 });
        const hDue  = doc.heightOfString(dueVal,  { width: dueColW      - padX * 2 });
        const rowH  = Math.max(hEmp, hTask, hDue) + padY * 2;

        if (y + rowH > pageBodyBottom) break;

        doc.strokeColor('#E5E7EB').lineWidth(0.5)
          .moveTo(margin, y)
          .lineTo(margin + innerW, y)
          .stroke();
        doc.moveTo(margin, y + rowH)
          .lineTo(margin + innerW, y + rowH)
          .stroke();

        doc.moveTo(margin + employeeColW, y)
          .lineTo(margin + employeeColW, y + rowH)
          .stroke();
        doc.moveTo(margin + employeeColW + taskColW, y)
          .lineTo(margin + employeeColW + taskColW, y + rowH)
          .stroke();

        let cellX = margin + padX;
        let cellY = y + padY;

        doc.fillColor('#111827').font('Helvetica').fontSize(9);
        doc.text(empText, cellX, cellY, {
          width: employeeColW - padX * 2,
          ellipsis: true
        });

        cellX = margin + employeeColW + padX;
        doc.text(desc, cellX, cellY, {
          width: taskColW - padX * 2,
          ellipsis: true
        });

        cellX = margin + employeeColW + taskColW + padX;
        doc.text(dueVal, cellX, cellY, {
          width: dueColW - padX * 2,
          ellipsis: true
        });

        y += rowH;
        idx++;
      }

      drawFooter(pageNum);
    }

    return { nextIndex: idx, pageNum };
  }

  // --- run drawing ---
  let pageNum = 1;
  const firstPageResult = drawCombinedPage(
    summaryRows,
    overdueRows,
    completedRows,
    pendingRows,
    pageNum
  );
  pageNum = firstPageResult.pageNum;

  if (firstPageResult.overdueNextIndex < overdueRows.length) {
    const overdueResult = drawOverdueExtraPages(overdueRows, firstPageResult.overdueNextIndex, pageNum);
    pageNum = overdueResult.pageNum;
  }

  if (firstPageResult.completedNextIndex < completedRows.length) {
    const completedResult = drawCompletedExtraPages(completedRows, firstPageResult.completedNextIndex, pageNum);
    pageNum = completedResult.pageNum;
  }

  // Pending tasks pages (last)
  if (pendingRows.length > firstPageResult.pendingNextIndex) {
    const pendingResult = drawPendingExtraPages(pendingRows, firstPageResult.pendingNextIndex, pageNum);
    pageNum = pendingResult.pageNum;
  }

  doc.end();
  await new Promise(res => doc.on('end', res));
  return Buffer.concat(chunks);
}

/* ================ “Press Start” helper ================ */
async function notifyPressStart(bot, manager, botUsername, groupChatId, channelUsername) {
  const deepLink = `https://t.me/${botUsername}?start=manager_${manager.id}`;
  const name = manager.name || manager.full_name || `Manager ${manager.id}`;
  const text = `🔔 ${name}, please open @${botUsername} and press *Start* so you can receive your PDF.\nQuick link: ${deepLink}`;
  try {
    if (groupChatId) await bot.telegram.sendMessage(groupChatId, text, { parse_mode: 'Markdown' });
    else if (channelUsername) await bot.telegram.sendMessage(channelUsername, text, { parse_mode: 'Markdown' });
    else logger.warn(`Share this link with manager ${manager.id}: ${deepLink}`);
  } catch (e) { logger.error(`Failed to post Start instruction:`, e); }
}

/* ================ Email helper (nodemailer) ================ */
/**
 * Environment variables used:
 *  - SMTP_HOST
 *  - SMTP_PORT
 *  - SMTP_USER
 *  - SMTP_PASS
 *  - SMTP_SECURE ('true' or 'false')
 *  - EMAIL_FROM (optional, defaults to no-reply@<SMTP_HOST>)
 */
let _transporter = null;
function getMailer() {
  if (_transporter) return _transporter;

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const secure = (process.env.SMTP_SECURE === 'true');
  const from = process.env.EMAIL_FROM || (host ? `no-reply@${host.replace(/^smtp\./,'')}` : 'no-reply@example.com');

  if (!host || !user || !pass) {
    logger.warn('SMTP not configured. Skipping email sends. Set SMTP_HOST/SMTP_USER/SMTP_PASS in env.');
    return null;
  }

  _transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    // tls: { rejectUnauthorized: false } // uncomment for local/self-signed testing if needed
  });

  // quick verify (non-blocking)
  _transporter.verify().then(() => {
    logger.info('SMTP transporter verified');
  }).catch(err => {
    logger.warn('SMTP transporter verification failed:', err && err.message ? err.message : err);
  });

  _transporter._defaultFrom = from;
  return _transporter;
}

async function sendEmailWithPdf(manager, pdfBuffer, filename = 'daily_tasks.pdf') {
  const transporter = getMailer();
  if (!transporter) {
    logger.warn(`Skipping email to ${manager.email || '(no email)'} — mailer not configured.`);
    return false;
  }
  if (!manager.email) {
    logger.warn(`Manager ${manager.id} has no email address; skipping email.`);
    return false;
  }

  const from = transporter._defaultFrom || process.env.EMAIL_FROM || 'no-reply@example.com';
  const subject = `Daily team report — ${new Date().toLocaleDateString('en-IN')}`;
  const text = `Hello ${manager.name || 'Manager'},\n\nAttached is your daily team task report.\n\nRegards,\nYour Task App`;

  const mailOpts = {
    from,
    to: manager.email,
    subject,
    text,
    attachments: [
      {
        filename,
        content: pdfBuffer,
        contentType: 'application/pdf'
      }
    ]
  };

  try {
    const res = await transporter.sendMail(mailOpts);
    logger.info(`Email sent to ${manager.email} (manager ${manager.id}) — messageId=${res.messageId || 'unknown'}`);
    return true;
  } catch (e) {
    logger.error(`Failed to send email to ${manager.email} (manager ${manager.id}):`, e && e.message ? e.message : e);
    return false;
  }
}

/* ================ Job (daily) ================ */
function scheduleManagerDailyPdf(bot) {
  cron.schedule(
    MANAGER_PDF_CRON,
    async () => {
      logger.info('Running manager PDF job (scheduled, Asia/Kolkata)…');
      const botUsername = process.env.BOT_USERNAME || 'your_bot';
      const groupChatId = process.env.MANAGERS_GROUP_CHAT_ID;
      const channelUsername = process.env.MANAGERS_CHANNEL_USERNAME;

      let telegramSent = 0;
      let emailSent = 0;
      try {
        const managers = (await (UserModel.getAllManagers
          ? UserModel.getAllManagers()
          : (UserModel.getManagers ? UserModel.getManagers() : []))) || [];

        for (const m of managers) {
          // m is expected to include id, telegram_id, email, first_name/username etc.
          const managerRecord = {
            id: m.id,
            telegram_id: m.telegram_id || m.telegramId || null,
            email: m.email || null,
            name: m.name || m.first_name || m.username || null
          };

          if (!managerRecord.telegram_id && !managerRecord.email) {
            logger.warn(`Manager ${managerRecord.id} has no telegram_id and no email. Skipping and prompting to press Start.`);
            await notifyPressStart(bot, managerRecord, botUsername, groupChatId, channelUsername);
            continue;
          }

          try {
            const pdf = await buildManagerPdfBuffer(managerRecord.id);

            // Try sending via Telegram if available
            if (managerRecord.telegram_id) {
              try {
                await bot.telegram.sendDocument(managerRecord.telegram_id, { source: pdf, filename: 'daily_tasks.pdf' });
                telegramSent++;
              } catch (err) {
                if (String(err?.message || '').includes('chat not found')) {
                  logger.warn(`DM blocked: manager ${managerRecord.id} (${managerRecord.telegram_id}) hasn’t pressed Start with @${botUsername}.`);
                  await notifyPressStart(bot, managerRecord, botUsername, groupChatId, channelUsername);
                } else {
                  logger.error(`Failed to send PDF to manager ${managerRecord.id} via Telegram:`, err);
                }
              }
            }

            // Try sending via Email if available
            if (managerRecord.email) {
              try {
                const ok = await sendEmailWithPdf({ id: managerRecord.id, email: managerRecord.email, name: managerRecord.name }, pdf, `daily_tasks_manager_${managerRecord.id}.pdf`);
                if (ok) emailSent++;
              } catch (e) {
                logger.error(`Error sending email to manager ${managerRecord.id} (${managerRecord.email}):`, e);
              }
            }

          } catch (err) {
            logger.error(`Failed to build/send PDF for manager ${managerRecord.id}:`, err);
          }
        }

        logger.info(`PDF distribution complete — telegram: ${telegramSent}, email: ${emailSent}, managers total: ${Array.isArray(managers) ? managers.length : 0}.`);
      } catch (e) {
        logger.error('Manager PDF job failed:', e);
      }
    },
    { timezone: CRON_TZ }
  );
}

/* ================ Day Update Reminder Job ================ */
// Run every day at 1:00 PM (Asia/Kolkata) - 30 minutes before the afternoon window closes
const DAY_UPDATE_REMINDER_CRON = '0 13 * * *'; // 1:00 PM IST

function scheduleDayUpdateReminder(bot) {
  cron.schedule(
    DAY_UPDATE_REMINDER_CRON,
    async () => {
      logger.info('Running day update reminder job (scheduled, Asia/Kolkata)…');
      
      let sent = 0;
      let skipped = 0;
      let errors = 0;
      
      try {
        // Get all employees
        const employees = await (UserModel.getAllEmployees ? UserModel.getAllEmployees() : []);
        logger.info(`Day update reminder: Found ${employees.length} employees`);
        
        // Log all employees for debugging
        const employeeTelegramIds = employees.map(e => e.telegram_id || 'NO_TELEGRAM_ID');
        logger.info(`Day update reminder: Employee Telegram IDs: ${JSON.stringify(employeeTelegramIds)}`);
        
        // Check specifically for Shayan (Telegram ID 8084535814)
        const shayan = employees.find(e => e.telegram_id === '8084535814' || parseInt(e.telegram_id) === 8084535814);
        if (shayan) {
          logger.info(`Day update reminder: Found Shayan in employee list - ID: ${shayan.id}, Telegram ID: ${shayan.telegram_id}, Name: ${shayan.first_name}`);
        } else {
          logger.warn(`Day update reminder: Shayan (Telegram ID 8084535814) NOT found in employee list!`);
        }
        
        for (const employee of employees || []) {
          const telegramId = employee.telegram_id || employee.telegramId;
          
          // Skip if no telegram_id
          if (!telegramId) {
            logger.warn(`Day update reminder: Skipping employee ${employee.id} (${employee.first_name || employee.username}) - no telegram_id`);
            skipped++;
            continue;
          }
          
          // Convert to string for consistent comparison
          const tgIdStr = String(telegramId).trim();
          const targetId = '8084535814';
          
          // Log specifically for Shayan
          if (tgIdStr === targetId) {
            logger.info(`Day update reminder: Processing Shayan - Telegram ID: ${tgIdStr}, Name: ${employee.first_name || employee.username}`);
          }
          
          try {
            const message = `⏳ Day Update Reminder\n\nPlease submit your update for 1:00–2:30 PM.`;
            
            await bot.telegram.sendMessage(telegramId, message);
            sent++;
            
            if (tgIdStr === targetId) {
              logger.info(`Day update reminder: ✅ Successfully sent to Shayan (Telegram ID: ${tgIdStr})`);
            }
          } catch (err) {
            errors++;
            const errorMsg = String(err?.message || '').toLowerCase();
            
            if (tgIdStr === targetId) {
              logger.error(`Day update reminder: ❌ Failed to send to Shayan (Telegram ID: ${tgIdStr}): ${err.message}`);
            }
            
            if (errorMsg.includes('chat not found') || errorMsg.includes('bot was blocked')) {
              logger.warn(`Day update reminder: Employee ${employee.id} (${employee.first_name || employee.username}, Telegram ID: ${telegramId}) has blocked the bot or hasn't started it`);
            } else {
              logger.error(`Day update reminder: Failed to send to employee ${employee.id} (Telegram ID: ${telegramId}):`, err);
            }
          }
        }
        
        logger.info(`Day update reminder complete — sent: ${sent}, skipped: ${skipped}, errors: ${errors}, total employees: ${employees.length}`);
      } catch (e) {
        logger.error('Day update reminder job failed:', e);
      }
    },
    { timezone: CRON_TZ }
  );
}

/* ================ Export ================ */
function scheduleAllReminders(bot) {
  logger.info('Manager PDF job scheduled for every day at 6:30pm (Asia/Kolkata)');
  logger.info('Day update reminder job scheduled for every day at 1:00pm (Asia/Kolkata)');
  scheduleManagerDailyPdf(bot);
  scheduleDayUpdateReminder(bot);
}

module.exports = { scheduleAllReminders };
