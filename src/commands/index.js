// src/commands/index.js
const UserModel = require("../models/userModel");
const logger = require("../utils/logger");
const TaskModel = require("../models/taskModel");
const imageProcessor = require("../utils/imageProcessor");

// Helper to resolve a user by id, supporting synthetic "No Person" (id 0)
async function getUserOrNoPerson(userId) {
  if (userId === 0) {
    return { id: 0, first_name: 'No Person', username: 'no_person', telegram_id: null };
  }
  return await UserModel.getUserById(userId);
}
const { sendNotification } = require("../utils/notifications");
const { ROLES } = require("../models/userModel");
const { query } = require("../database/db");
const db = require("../database/db"); // ✅ CORRECT

// Helper function to escape Markdown special characters
function escapeMarkdown(text) {
  if (!text) return text;
  return text.replace(/[*_`\[\]()~>#+=|{}!-]/g, '\\$&');
}

// === Single-message helpers for quick task flow ===
async function sendOrEditQuick(ctx, text, options = {}) {
  try {
    if (ctx.session?.quickMessage) {
      const { chat_id, message_id } = ctx.session.quickMessage;
      await ctx.telegram.editMessageText(chat_id, message_id, null, text, options);
    } else {
      const msg = await ctx.reply(text, options);
      ctx.session = ctx.session || {};
      ctx.session.quickMessage = { chat_id: msg.chat.id, message_id: msg.message_id };
    }
  } catch (e) {
    try {
      const msg = await ctx.reply(text, options);
      ctx.session = ctx.session || {};
      ctx.session.quickMessage = { chat_id: msg.chat.id, message_id: msg.message_id };
    } catch (_) {}
  }
}

async function editQuickMarkup(ctx, replyMarkup) {
  if (!ctx.session?.quickMessage) return;
  try {
    const { chat_id, message_id } = ctx.session.quickMessage;
    await ctx.telegram.editMessageReplyMarkup(chat_id, message_id, null, replyMarkup);
  } catch (_) {}
}

// Clean task description by removing TaskManager tag
function cleanTaskDescription(description) {
  if (!description || typeof description !== 'string') return description || '';
  // Remove [TaskManager:ID Stage:ID Task] tag from end of description
  return description.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/g, '').trim() || description;
}

// Escape Markdown special characters while preserving line breaks
function escapeMarkdownPreserveBreaks(text) {
  if (!text) return text;
  return text.replace(/[*_`\[\]()~>#+=|{}!-]/g, '\\$&');
}

// Register all bot commands
function registerCommands(bot) {
  logger.info(`!!! registerCommands() function called - setting up handlers !!!`);

  // Global callback query logger - log ALL button clicks
  bot.on('callback_query', async (ctx, next) => {
    logger.info(`=== CALLBACK QUERY RECEIVED ===`);
    logger.info(`From user: ${ctx.from.id} (${ctx.from.first_name || 'Unknown'})`);
    logger.info(`Callback data: ${ctx.callbackQuery?.data}`);
    logger.info(`Message ID: ${ctx.callbackQuery?.message?.message_id}`);
    return next(); // Continue to specific handlers
  });

  bot.action(/^quick_(approve|reject)_(\d+)$/, async (ctx) => {
  const action = ctx.match[1];
  const approvalId = parseInt(ctx.match[2]);

  console.log("Callback action:", action, "approvalId:", approvalId);
  try {
    // Ensure we have access to imageProcessor
    await ctx.answerCbQuery(); // early answer to avoid timeout

    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    console.log("CurrentUser:", currentUser);

    const approval = await PendingApprovalModel.getApprovalById(approvalId);
    console.log("Approval:", approval);

    if (!approval) {
      await ctx.answerCbQuery("❌ Approval not found or processed.");
      return;
    }

    if (approval.status !== 'pending') {
      await ctx.answerCbQuery("❌ Already processed.");
      return;
    }

    // Update approval status
    await PendingApprovalModel.updateApprovalStatus(
      approvalId,
      action === 'approve' ? 'approved' : 'rejected',
      currentUser.id
    );
    console.log("Approval status updated");

    if (action === 'approve') {
      // ✅ CRITICAL: Update user status to 'active' so they can use the bot
      await UserModel.updateUserStatus(approval.user_id, 'active');
      console.log("User status updated to active");

      // Notify user - wrap in try-catch
      try {
        const approverName = escapeMarkdown(currentUser.first_name);
        await ctx.telegram.sendMessage(
          approval.telegram_id,
          `🎉 *Registration Approved!*\n\n` +
          `Your registration has been approved by ${approverName}.\n\n` +
          `✅ You can now use all bot features. Welcome to the team!`,
          { parse_mode: 'Markdown' }
        );
        console.log("User notified of approval");
      } catch (e) {
        console.error("Error notifying user:", e);
      }

      try {
        const userName = escapeMarkdown(`${approval.first_name} ${approval.last_name || ''}`);
        const username = escapeMarkdown(approval.username || 'N/A');
        const approverName = escapeMarkdown(currentUser.first_name);
        await ctx.editMessageText(
          `✅ *APPROVED*\n\n` +
          `User: ${userName}\n` +
          `Username: @${username}\n` +
          `✅ *Approved by:* ${approverName}\n` +
          `Status: Now active and can use the bot`,
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [[
                { text: "📋 View All Pending", callback_data: "action_review_approvals" }
              ]]
            }
          }
        );
        console.log("Message edited");
      } catch (e) {
        console.error("Error editing message:", e);
      }

      await ctx.answerCbQuery(`✅ ${approval.first_name} approved and activated!`);
      
    } else {
      // ❌ REJECTION: Update user status to 'rejected'
      await UserModel.updateUserStatus(approval.user_id, 'rejected');
      console.log("User status updated to rejected");

      // Notify user of rejection
      try {
        const rejecterName = escapeMarkdown(currentUser.first_name);
        await ctx.telegram.sendMessage(
          approval.telegram_id,
          `❌ *Registration Rejected*\n\n` +
          `Your registration has been rejected by ${rejecterName}.\n\n` +
          `Please contact your manager for more information or to request a new invitation.`,
          { parse_mode: 'Markdown' }
        );
        console.log("User notified of rejection");
      } catch (e) {
        console.error("Error notifying user:", e);
      }

      try {
        const userName = escapeMarkdown(`${approval.first_name} ${approval.last_name || ''}`);
        const username = escapeMarkdown(approval.username || 'N/A');
        const rejecterName = escapeMarkdown(currentUser.first_name);
        await ctx.editMessageText(
          `❌ *REJECTED*\n\n` +
          `User: ${userName}\n` +
          `Username: @${username}\n` +
          `❌ *Rejected by:* ${rejecterName}\n` +
          `Status: Registration denied`,
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [[
                { text: "📋 View All Pending", callback_data: "action_review_approvals" }
              ]]
            }
          }
        );
        console.log("Message edited");
      } catch (e) {
        console.error("Error editing message:", e);
      }

      await ctx.answerCbQuery(`❌ ${approval.first_name} rejected.`);
    }
  } catch (error) {
    console.error("Error in quick approval:", error);
    await ctx.answerCbQuery("❌ Error processing request.");
  }
});
const InvitedUserModel = require('../models/invitedUserModel');
bot.start(async (ctx) => {
  try {
    const telegramUser = ctx.from;
    const payload = ctx.startPayload;
    let role = ROLES.EMPLOYEE;
    let inviterId = null;
    let needsApproval = false;

    // Check if user already exists
    const existingUser = await UserModel.getUserByTelegramId(telegramUser.id);
    if (existingUser) {
      if (existingUser.role === ROLES.ADMIN) {
        return await ctx.reply("✅ You're already an admin and can use all bot features.");
      } else if (existingUser.status === 'pending') {
        return await ctx.reply("⏳ Your registration is pending approval. You'll be notified once approved.\n\nYou cannot use bot features until your registration is approved.");
      } else if (existingUser.status === 'rejected') {
        return await ctx.reply("❌ Your previous registration was rejected. Please contact your manager for a new invitation.");
      } else if (existingUser.status === 'active') {
        return await ctx.reply("✅ You're already registered and can use the bot!");
      }
    }

    // Parse invitation payload
    if (payload) {
      // Special permanent link: newteam → auto-register as active Manager with their own team
      if (payload === 'newteam') {
        // Ask for real name and then create active manager without approvals
        ctx.session.pendingInvite = { payload: 'newteam', role: ROLES.MANAGER, inviterId: null, needsApproval: false };
        ctx.session.awaitingNameForRegistration = true;
        return await ctx.reply("👋 Welcome! Please type your real name (first and last) to register as a Manager and start your own team.");
      }
      const invitation = await InvitationModel.getInvitation(payload);
      
      if (!invitation) {
        return await ctx.reply("❌ Invalid or expired invitation link. Please contact your manager for a new invitation.");
      }

      // Do NOT mark used yet; wait until name is captured and user created
      role = invitation.role;
      inviterId = invitation.inviter_id;
      needsApproval = true;

      // If this invite was created from Admin email flow with stored name, auto-use it and skip asking name
      const invitedRecord = await InvitedUserModel.getByCode(payload);
      if (invitedRecord && (invitedRecord.first_name || invitedRecord.last_name)) {
        try {
          const tempUser = {
            ...telegramUser,
            first_name: invitedRecord.first_name || telegramUser.first_name || 'New User',
            last_name: invitedRecord.last_name || telegramUser.last_name || null
          };
          const userStatus = needsApproval ? 'pending' : 'active';
          const created = await UserModel.createOrUpdateUser(tempUser, role, inviterId, userStatus);
          await InvitationModel.markInvitationAsUsed(payload);
          try { await InvitedUserModel.markJoinedByCode(payload); } catch (_) {}

          // Send approval request (same logic as manual name path)
          if (role === ROLES.MANAGER && needsApproval) {
            const admin = await UserModel.getAdmin();
            const approvalId = await PendingApprovalModel.createPendingApproval(created.id, role, inviterId, 'admin', admin.id);
            const fullName = escapeMarkdown(`${tempUser.first_name}${tempUser.last_name ? ' ' + tempUser.last_name : ''}`);
            const username = escapeMarkdown(telegramUser.username || 'N/A');
            await ctx.telegram.sendMessage(admin.telegram_id,
              `🔔 *New Manager Registration Request*\n\nName: ${fullName}\nUsername: @${username}\nRole: Manager\n\nQuick Action:`,
              { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '✅ Accept', callback_data: `quick_approve_${approvalId}` }, { text: '❌ Reject', callback_data: `quick_reject_${approvalId}` }]] } }
            );
          } else if (role !== ROLES.MANAGER) {
            const approvalId = await PendingApprovalModel.createPendingApproval(created.id, role, inviterId, 'manager', inviterId);
            const manager = await UserModel.getUserById(inviterId);
            if (manager?.telegram_id) {
              const fullName = escapeMarkdown(`${tempUser.first_name}${tempUser.last_name ? ' ' + tempUser.last_name : ''}`);
              const username = escapeMarkdown(telegramUser.username || 'N/A');
              await ctx.telegram.sendMessage(manager.telegram_id,
                `🔔 *New Employee Registration Request*\n\nName: ${fullName}\nUsername: @${username}\nRole: Employee\n\nQuick Action:`,
                { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '✅ Accept', callback_data: `quick_approve_${approvalId}` }, { text: '❌ Reject', callback_data: `quick_reject_${approvalId}` }]] } }
              );
            }
          }

          return await ctx.reply('✅ Thanks! Your registration request has been submitted. You\'ll be notified once approved.');
        } catch (e) {
          console.error('Auto-registration from invited record failed:', e);
          // Fall back to asking for name
        }
      }

      // Default path: ask for name first
      ctx.session.pendingInvite = { payload, role, inviterId, needsApproval };
      ctx.session.awaitingNameForRegistration = true;
      return await ctx.reply("👋 Welcome! Please type your real name (first and last) as you'd like it to appear in the system.");
    } else {
  // No invitation payload - user trying to start without invitation
  return await ctx.reply("❌ You need an invitation link to register. Please contact your manager for an invitation.");
    }

  } catch (error) {
    console.error("Error in /start command:", error);
    await ctx.reply("❌ Something went wrong while registering you. Please try again later.");
  }
});

bot.use(async (ctx, next) => {
  // Skip status check ONLY for:
  // - /start command with invitation payload (new registrations)
  // - Approval-related callback queries
  const isStartWithPayload = ctx.message?.text?.startsWith('/start') && ctx.startPayload;
  const isApprovalCallback = ctx.callbackQuery?.data?.includes('quick_approve') || 
                            ctx.callbackQuery?.data?.includes('quick_reject') ||
                            ctx.callbackQuery?.data?.includes('final_approve') ||
                            ctx.callbackQuery?.data?.includes('final_reject') ||
                            ctx.callbackQuery?.data?.includes('approve_completion_') ||
                            ctx.callbackQuery?.data?.includes('reject_completion_');

  if (ctx.callbackQuery) {
    logger.info(`[MIDDLEWARE] Callback query: ${ctx.callbackQuery.data}`);
    logger.info(`[MIDDLEWARE] isApprovalCallback: ${isApprovalCallback}`);
  }

  if (isStartWithPayload || isApprovalCallback) {
    logger.info(`[MIDDLEWARE] Allowing through - calling next()`);
    return next();
  }

  // Block ALL other interactions until user is approved
  if (ctx.message || ctx.callbackQuery) {
    logger.info(`[MIDDLEWARE] Checking user approval status...`);
    const user = await UserModel.getUserByTelegramId(ctx.from.id);
    
    // Pending invitation flow: capture name first
    if (ctx.session?.awaitingNameForRegistration && ctx.session?.pendingInvite && ctx.message?.text) {
      const name = ctx.message.text.trim();
      if (name.length >= 2) {
        try {
          const { payload, role, inviterId, needsApproval } = ctx.session.pendingInvite;
          const telegramUser = ctx.from;
          // Create user with pending status and captured name
          const userStatus = needsApproval ? 'pending' : 'active';
          const tempUser = { ...telegramUser, first_name: name, last_name: null };
          const created = await UserModel.createOrUpdateUser(tempUser, role, inviterId, userStatus);
          // Mark invite used now (skip for permanent newteam link)
          if (payload && payload !== 'newteam') {
            await InvitationModel.markInvitationAsUsed(payload);
            try { await InvitedUserModel.markJoinedByCode(payload); } catch (_) {}
          }
          // Send approval request immediately (only for invites that require approval)
          if (role === ROLES.MANAGER && needsApproval) {
            const admin = await UserModel.getAdmin();
            const approvalId = await PendingApprovalModel.createPendingApproval(created.id, role, inviterId, 'admin', admin.id);
            const escapedName = escapeMarkdown(name);
            const username = escapeMarkdown(telegramUser.username || 'N/A');
            await ctx.telegram.sendMessage(admin.telegram_id,
              `🔔 *New Manager Registration Request*\n\nName: ${escapedName}\nUsername: @${username}\nRole: Manager\n\nQuick Action:`,
              { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '✅ Accept', callback_data: `quick_approve_${approvalId}` }, { text: '❌ Reject', callback_data: `quick_reject_${approvalId}` }]] } }
            );
          } else if (role !== ROLES.MANAGER) {
            const approvalId = await PendingApprovalModel.createPendingApproval(created.id, role, inviterId, 'manager', inviterId);
            const manager = await UserModel.getUserById(inviterId);
            if (manager?.telegram_id) {
              const escapedName = escapeMarkdown(name);
              const username = escapeMarkdown(telegramUser.username || 'N/A');
              await ctx.telegram.sendMessage(manager.telegram_id,
                `🔔 *New Employee Registration Request*\n\nName: ${escapedName}\nUsername: @${username}\nRole: Employee\n\nQuick Action:`,
                { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '✅ Accept', callback_data: `quick_approve_${approvalId}` }, { text: '❌ Reject', callback_data: `quick_reject_${approvalId}` }]] } }
              );
            }
          }
          ctx.session.awaitingNameForRegistration = false;
          ctx.session.pendingInvite = null;
          return await ctx.reply('✅ Thanks! Your registration has been submitted for approval. You\'ll be notified once approved.');
        } catch (e) {
          console.error('Name capture registration failed:', e);
          return await ctx.reply('❌ Something went wrong capturing your name. Please tap your invitation link again.');
        }
      } else {
        return await ctx.reply('Please send a valid full name.');
      }
    }

    // User doesn't exist at all
    if (!user) {
      return await ctx.reply("❌ You need to register first. Please use the invitation link provided by your manager.");
    }
    
    // Capture display name while pending approval
    if (user.status === 'pending' && ctx.session?.awaitingDisplayName && ctx.message?.text) {
      const name = ctx.message.text.trim();
      if (name.length >= 2) {
        try {
          await UserModel.updateDisplayName(user.id, name);
          ctx.session.awaitingDisplayName = false;
          return await ctx.reply(`✅ Thanks, ${name}! We'll use this name once your registration is approved.`);
        } catch (_) {
          // ignore
        }
      }
    }

    // User exists but is pending approval
    if (user.status === 'pending') {
      return await ctx.reply("⏳ Your registration is still pending approval. Please wait for your manager to approve your request.\n\n🚫 You cannot use any bot features until approved.");
    }
    
    // User was rejected
    if (user.status === 'rejected') {
      return await ctx.reply("❌ Your registration was rejected. Please contact your manager for a new invitation.");
    }
    
    // User is inactive or any other non-active status
    if (user.status !== 'active') {
      return await ctx.reply("❌ Your account is not active. Please contact your manager.");
    }
  }

  return next();
});


// Helper function to find user by partial name match
async function findUserByPartialName(partialName, currentUser) {
  try {
    // Normalize aliases for "No Person"
    const alias = String(partialName || '').trim().toLowerCase();
    if (alias === 'no_person' || alias === 'no person' || alias === '@no' || alias === '@no person' || alias === 'no' || alias === '@no_person') {
      // Return synthetic No Person user object
      return { id: 0, first_name: 'No Person', username: 'no_person' };
    }

    // Support self references such as @me or @myself
    if (alias === 'me' || alias === '@me' || alias === 'self' || alias === '@self' || alias === 'myself' || alias === '@myself') {
      return currentUser;
    }

    // Support direct manager aliases
    if (alias === 'manager' || alias === '@manager' || alias === 'boss' || alias === '@boss') {
      if (currentUser.manager_id) {
        const managerAlias = await UserModel.getUserById(currentUser.manager_id);
        if (managerAlias) {
          return managerAlias;
        }
      }
    }

    const isAdmin = await UserModel.isAdmin(currentUser.telegram_id);
    const isManager = await UserModel.isManager(currentUser.telegram_id);
    const isEmployee = currentUser.role === ROLES.EMPLOYEE;
    let users = [];
    
    logger.info(`Looking for user: "${partialName}", Current user role: admin=${isAdmin}, manager=${isManager}, employee=${isEmployee}, user_id=${currentUser.id}`);
    
    if (isAdmin) {
      users = await UserModel.getAllUsers();
      logger.info(`Admin access: Found ${users.length} total users`);
    } else if (isManager) {
      // Manager can see their employees and themselves
      const employees = await UserModel.getEmployeesByManagerId(currentUser.id);
      users = [...employees, currentUser]; // Include manager themselves
      logger.info(`Manager access: Found ${employees.length} employees + manager = ${users.length} total users for manager ${currentUser.id}`);
    } else {
      // Employees can assign tasks to themselves and optionally their manager via quick-create
      users = [currentUser];
      if (currentUser.manager_id) {
        const managerUser = await UserModel.getUserById(currentUser.manager_id);
        if (managerUser) {
          users.push(managerUser);
        }
      }
      logger.info(`Employee access: limiting quick assign list to ${users.length} user(s) for user ${currentUser.id}`);
    }

    // Ensure unique users by id
    const uniqueUsersMap = new Map();
    users.forEach(user => {
      if (user && user.id !== undefined && user.id !== null) {
        uniqueUsersMap.set(user.id, user);
      }
    });
    users = Array.from(uniqueUsersMap.values());
    
    // Log all available users for debugging
    logger.info(`Available users:`, users.map(u => ({ id: u.id, first_name: u.first_name, username: u.username })));
    
    const partialLower = partialName.toLowerCase();
    
    // First, try exact match (case insensitive)
    let exactMatch = users.find(user => 
      user.first_name && user.first_name.toLowerCase() === partialLower
    );
    if (exactMatch) {
      logger.info(`Exact match found:`, exactMatch);
      return exactMatch;
    }
    
    // Try partial match (first 2+ characters)
    let partialMatch = users.find(user => 
      user.first_name && user.first_name.toLowerCase().startsWith(partialLower) && partialLower.length >= 2
    );
    if (partialMatch) {
      logger.info(`Partial match found:`, partialMatch);
      return partialMatch;
    }
    
    // Try fuzzy match (contains the partial name)
    let fuzzyMatch = users.find(user => 
      user.first_name && user.first_name.toLowerCase().includes(partialLower)
    );
    if (fuzzyMatch) {
      logger.info(`Fuzzy match found:`, fuzzyMatch);
      return fuzzyMatch;
    }
    
    logger.info(`No match found for "${partialName}"`);
    return null;
  } catch (error) {
    logger.error("Error finding user by partial name:", error);
    return null;
  }
}

// Handle quick task creation from text patterns
async function handleQuickTaskCreation(ctx, currentUser, taskDescription, targetUsername) {
  try {
    // Find the target user
    const targetUser = await findUserByPartialName(targetUsername, currentUser);
    
    if (!targetUser) {
      // Show available employees as buttons
      await showEmployeeSelection(ctx, currentUser, taskDescription, targetUsername);
      return;
    }
    
    const isEmployee = currentUser.role === ROLES.EMPLOYEE;
    const managerId = currentUser.manager_id || null;
    const isAllowedEmployeeTarget = (
      targetUser.id === currentUser.id ||
      targetUser.id === 0 ||
      (managerId !== null && targetUser.id === managerId)
    );
    if (isEmployee && !isAllowedEmployeeTarget) {
      await sendOrEditQuick(ctx, "🚫 You can only create tasks for yourself, your manager, or No Person.");
      return;
    }

    // Check if it's a partial match and suggest confirmation
    const isPartialMatch = targetUser.first_name.toLowerCase() !== targetUsername.toLowerCase();
    
    if (isPartialMatch) {
      // Show detailed confirmation screen
      await showTaskConfirmationScreen(ctx, currentUser, taskDescription, targetUser, true);
    } else {
      // Show detailed confirmation screen for exact match too
      await showTaskConfirmationScreen(ctx, currentUser, taskDescription, targetUser, false);
    }
    
  } catch (error) {
    logger.error("Error in quick task creation:", error);
    await ctx.reply("❌ Error processing task creation. Please try again.");
  }
}

// Show employee selection when user not found
async function showEmployeeSelection(ctx, currentUser, taskDescription, notFoundUsername) {
  try {
    // IMPORTANT: Store task description in session for when user selects an employee
    ctx.session.quickTaskData = {
      ...ctx.session.quickTaskData,
      taskDescription: taskDescription
    };
    
    const isAdmin = await UserModel.isAdmin(currentUser.telegram_id);
    const isManager = await UserModel.isManager(currentUser.telegram_id);
    const isEmployee = currentUser.role === ROLES.EMPLOYEE;
    let users = [];
    
    if (isAdmin) {
      users = await UserModel.getAllUsers();
    } else if (isManager) {
      const employees = await UserModel.getEmployeesByManagerId(currentUser.id);
      users = [...employees, currentUser]; // Include manager themselves
    } else if (isEmployee) {
      users = [currentUser];
      if (currentUser.manager_id) {
        const managerUser = await UserModel.getUserById(currentUser.manager_id);
        if (managerUser) {
          users.push(managerUser);
        }
      }
    }
    
    if (users.length === 0) {
      await sendOrEditQuick(ctx, `❌ User "${notFoundUsername}" not found and no employees available.`);
      return;
    }
    
    // Prepend "No Person" to the list
    const withNoPerson = [{ id: 0, first_name: 'No Person' }, ...users];

    // Create buttons for each user (limit to 8 buttons to avoid Telegram limits)
    const userButtons = withNoPerson.slice(0, 8).map(user => [
      { 
        text: `👤 ${user.first_name}`, 
        callback_data: `quick_task_select_user_${user.id}` 
      }
    ]);
    
    // Add cancel button
    userButtons.push([{ text: "❌ Cancel", callback_data: "quick_task_cancel" }]);
    
    const md = (t) => (t || '').replace(/[\\_*`\[\]()~>#+=|{}.!\-]/g, '\\$&');
    const message = `❌ User "${md(notFoundUsername)}" not found.\n\n📝 **Task:** ${md(taskDescription)}\n\n👥 **Available employees:**\nPlease select an employee to assign this task to:`;
    
    await sendOrEditQuick(ctx, message, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: userButtons }
    });
    
  } catch (error) {
    logger.error("Error showing employee selection:", error);
    await sendOrEditQuick(ctx, "❌ Error loading employees. Please try again.");
  }
}

// Show detailed task confirmation screen
async function showTaskConfirmationScreen(ctx, currentUser, taskDescription, targetUser, isPartialMatch) {
  try {
    const assigneeText = targetUser.id === currentUser.id ? 
      `Self-assigned: ${targetUser.first_name}` : 
      `Assign to: ${targetUser.first_name}`;
    
    const matchText = isPartialMatch ? 
      `🤔 Did you mean **${targetUser.first_name}**?\n\n` : '';
    
    // Store the current task data in session to avoid long callback data
    ctx.session.quickTaskData = {
      ...ctx.session.quickTaskData,
      taskDescription: taskDescription,
      targetUserId: targetUser.id,
      targetUserName: targetUser.first_name,
      pendingImageFileId: null
    };
    
    const message = `${matchText}📋 **Task Details**\n\n${assigneeText}\n\n**Description:**\n${taskDescription}`;
    
    await sendOrEditQuick(ctx, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Confirm and Create Task", callback_data: `quick_task_final_confirm_${targetUser.id}` }
          ],
          [
            { text: "📎 Attach Photo", callback_data: "quick_task_attach_photo" },
            { text: "✏️ Edit Details", callback_data: "quick_task_edit" }
          ],
          [
            { text: "↩️ Cancel", callback_data: "quick_task_cancel" }
          ]
        ]
      }
    });
    
  } catch (error) {
    logger.error("Error showing task confirmation screen:", error);
    await sendOrEditQuick(ctx, "❌ Error showing task details. Please try again.");
  }
}

// Handle attach photo in quick task confirmation
bot.action('quick_task_attach_photo', async (ctx) => {
  try {
    await ctx.answerCbQuery();
    // Mark state to expect a photo next
    ctx.session.quickTaskData = ctx.session.quickTaskData || {};
    ctx.session.quickTaskData.awaitingPhoto = true;

    await sendOrEditQuick(ctx, '📸 Please send a photo to attach to this task.', {
      reply_markup: { inline_keyboard: [[{ text: '↩️ Cancel', callback_data: 'quick_task_back' }]] }
    });
  } catch (err) {
    logger.error('Error in quick_task_attach_photo:', err);
    await ctx.answerCbQuery('Error, please try again.');
  }
});

// Capture the next photo for quick task flow
bot.on('photo', async (ctx, next) => {
  try {
    if (!ctx.session?.quickTaskData?.awaitingPhoto) return next();
    const photos = ctx.message.photo;
    const best = photos[photos.length - 1];
    // Just store file_id; server will download when creating
    ctx.session.quickTaskData.pendingImageFileId = best.file_id;
    ctx.session.quickTaskData.awaitingPhoto = false;
    // Refresh the confirmation instead of sending a new message
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    const userId = ctx.session.quickTaskData?.targetUserId;
    const targetUser = await getUserOrNoPerson(userId);
    await showUpdatedTaskConfirmationScreen(ctx, currentUser, ctx.session.quickTaskData?.taskDescription || '', targetUser);
  } catch (err) {
    logger.error('Error capturing quick task photo:', err);
    await sendOrEditQuick(ctx, '❌ Failed to attach photo. Please try again.');
  }
});

// Create task directly without confirmation
async function createQuickTask(ctx, currentUser, taskDescription, targetUser) {
  try {
    // Optional: download photo if user attached one in session
    let imagePath = null;
    let imageThumb = null;
    if (ctx.session?.quickTaskData?.pendingImageFileId) {
      try {
        const resultImg = await imageProcessor.downloadAndProcessTelegramImage(ctx.telegram, ctx.session.quickTaskData.pendingImageFileId);
        imagePath = resultImg.imagePath;
        imageThumb = resultImg.thumbnailPath;
      } catch (e) {
        logger.warn('Quick task image processing failed: ' + e.message);
      }
    }

    // Create the task (with optional image)
    const result = await TaskModel.createTask(
      targetUser.first_name,
      taskDescription,
      null,
      currentUser.id,
      null,
      null,
      [],
      imagePath,
      imageThumb
    );
    
    // Log activity for recent activities
    try {
      const RecentActivityModel = require("../models/recentActivityModel");
      const userName = currentUser.first_name || currentUser.username || 'User';
      await RecentActivityModel.logActivity(
        currentUser.id,
        userName,
        'task_created',
        taskDescription
      );
      logger.info(`Logged telegram quick task creation activity for user ${userName}`);
    } catch (logError) {
      logger.error('Failed to log telegram quick task creation activity:', logError);
    }
    
    if (result) {
      const targetName = escapeMarkdown(targetUser.first_name);
      const cleanedTaskDescription = cleanTaskDescription(taskDescription);
      const escapedTask = escapeMarkdown(cleanedTaskDescription);
      let confirmationMessage = `✅ **Task Created Successfully!**\n\n👤 **Assigned to:** ${targetName}\n\n📝 **Task:** ${escapedTask}`;
      
      if (imagePath) {
        confirmationMessage += `\n\n📷 **Image: Attached**`;
      }
      
      await ctx.reply(confirmationMessage, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: "🏠 Back to Main Menu", callback_data: "action_main_menu" }]
          ]
        }
      });
      
      // Notify the assignee
      try {
        const assignerName = escapeMarkdown(currentUser.first_name || currentUser.username || 'Manager');
        let notificationMessage = `📌 **New Task Assigned**\n\n📝 **Task:** ${escapedTask}\n\n👨‍💼 **Assigned by:** ${assignerName}`;
        
        if (imagePath) {
          notificationMessage += `\n\n📷 **Image: Attached**`;
        }
        
        await ctx.telegram.sendMessage(targetUser.telegram_id, notificationMessage, {
          parse_mode: 'Markdown'
        });
      } catch (notifyError) {
        logger.warn(`Failed to notify user ${targetUser.telegram_id} about new task:`, notifyError.message);
      }
    } else {
      await ctx.reply("❌ Failed to create task. Please try again.");
    }
    
  } catch (error) {
    logger.error("Error creating quick task:", error);
    await ctx.reply("❌ Error creating task. Please try again.");
  }
}

async function cleanupActiveScenes(ctx) {
  // Exit any active scene
  if (ctx.scene && ctx.scene.current) {
    try {
      await ctx.scene.leave();
    } catch (err) {
      logger.debug("No active scene to leave or error leaving scene:", err);
    }
  }
  
  // Reset all session variables related to scene state
  if (ctx.session) {
    delete ctx.session.currentAction;
    delete ctx.session.taskCreationStep;
    delete ctx.session.newTask;
    delete ctx.session.rejectTaskId;
    delete ctx.session.selectedTaskId;
    delete ctx.session.selectedEmployeeId;
    // Add any other action-specific session variables you use
  }
}
// Handle quick task confirmation
bot.action(/^quick_task_confirm_(\d+)_(.+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    const userId = parseInt(ctx.match[1]);
    const taskDescription = decodeURIComponent(ctx.match[2]);
    
    // Get current user
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.reply("❌ User not found.");
    }
    
  // Get target user (support "No Person" id 0)
  let targetUser = await getUserOrNoPerson(userId);
  if (!targetUser) {
    return await ctx.reply("❌ Target user not found.");
  }
    
    // Create the task
    await createQuickTask(ctx, currentUser, taskDescription, targetUser);
    
    // Edit the message to remove buttons
    try {
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
    } catch (editError) {
      // Ignore edit errors
    }
    
  } catch (error) {
    logger.error("Error in quick task confirmation:", error);
    await ctx.answerCbQuery("❌ Error creating task.");
  }
});

// Handle employee selection when user not found
bot.action(/^quick_task_select_user_(\d+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    const userId = parseInt(ctx.match[1]);
    // Read task description from session (set earlier), not from callback data
    const taskDescription = ctx.session.quickTaskData?.taskDescription || '';
    
    // Get current user
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.reply("❌ User not found.");
    }
    
    // Get target user
    const targetUser = await getUserOrNoPerson(userId);
    if (!targetUser) {
      return await ctx.reply("❌ Target user not found.");
    }
    
    // Show task confirmation screen
    await showTaskConfirmationScreen(ctx, currentUser, taskDescription, targetUser, false);
    // Do not clear reply markup here; the confirmation screen now reuses and updates
    // the same message and needs its own buttons to remain visible.
    
  } catch (error) {
    logger.error("Error in employee selection:", error);
    await ctx.answerCbQuery("❌ Error selecting employee.");
  }
});

// Handle final task confirmation (old format - for backward compatibility)
bot.action(/^quick_task_final_confirm_(\d+)_(.+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    const userId = parseInt(ctx.match[1]);
    const taskDescription = decodeURIComponent(ctx.match[2]);
    
    // Get current user
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.reply("❌ User not found.");
    }
    
    // Get target user
    const targetUser = await getUserOrNoPerson(userId);
    if (!targetUser) {
      return await ctx.reply("❌ Target user not found.");
    }
    
    // Create the task
    await createQuickTask(ctx, currentUser, taskDescription, targetUser);
    
    // Edit the message to remove buttons
    try {
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
    } catch (editError) {
      // Ignore edit errors
    }
    
  } catch (error) {
    logger.error("Error in final task confirmation:", error);
    await ctx.answerCbQuery("❌ Error creating task.");
  }
});

// Handle edit task details
bot.action("quick_task_edit", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    // Get current user
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.reply("❌ User not found.");
    }
    
    // Get data from session
    const taskDescription = ctx.session.quickTaskData?.taskDescription;
    const userId = ctx.session.quickTaskData?.targetUserId;
    
    if (!taskDescription || !userId) {
      return await ctx.reply("❌ Task data not found. Please start over.");
    }
    
    // Get target user
    const targetUser = await getUserOrNoPerson(userId);
    if (!targetUser) {
      return await ctx.reply("❌ Target user not found.");
    }
    
    // Show edit options screen
    await showEditOptionsScreen(ctx, currentUser, taskDescription, targetUser);
    
  } catch (error) {
    logger.error("Error in edit task details:", error);
    await ctx.answerCbQuery("❌ Error editing task.");
  }
});

// Show edit options screen
async function showEditOptionsScreen(ctx, currentUser, taskDescription, targetUser) {
  try {
    const assigneeText = targetUser.id === currentUser.id ? 
      `Self-assigned: ${targetUser.first_name}` : 
      `Assign to: ${targetUser.first_name}`;
    
    const message = `✏️ **Edit Task Details**\n\nWhat would you like to edit?`;
    
    await sendOrEditQuick(ctx, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✏️ Edit Description", callback_data: "quick_edit_desc" }
          ],
          [
            { text: "📅 Edit Due Date", callback_data: "quick_edit_date" }
          ],
          [
            { text: "⚙️ Edit Priority", callback_data: "quick_edit_priority" }
          ],
          [
            { text: "🏗️ Edit Project", callback_data: "quick_edit_project" }
          ],
          [
            { text: "← Back to Task Details", callback_data: "quick_task_back" }
          ]
        ]
      }
    });
    
  } catch (error) {
    logger.error("Error showing edit options screen:", error);
    await sendOrEditQuick(ctx, "❌ Error showing edit options. Please try again.");
  }
}

// Handle back to task details
bot.action("quick_task_back", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    // Get data from session
    const userId = ctx.session.quickTaskData?.targetUserId;
    const taskDescription = ctx.session.quickTaskData?.taskDescription;
    
    if (!userId || !taskDescription) {
      return await ctx.reply("❌ Task data not found. Please start over.");
    }
    
    // Get current user
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.reply("❌ User not found.");
    }
    
    // Get target user
    const targetUser = await UserModel.getUserById(userId);
    if (!targetUser) {
      return await ctx.reply("❌ Target user not found.");
    }
    
    // Show task confirmation screen again
    await showTaskConfirmationScreen(ctx, currentUser, taskDescription, targetUser, false);
    
  } catch (error) {
    logger.error("Error going back to task details:", error);
    await ctx.answerCbQuery("❌ Error going back.");
  }
});

// Handle edit description
bot.action("quick_edit_desc", async (ctx) => {
  try {
    await ctx.answerCbQuery("Please send the new description");
    
    // Get data from session
    const userId = ctx.session.quickTaskData?.targetUserId;
    const currentDescription = ctx.session.quickTaskData?.taskDescription;
    
    if (!userId || !currentDescription) {
      return await sendOrEditQuick(ctx, "❌ Task data not found. Please start over.");
    }
    
    // Store the edit context in session
    ctx.session.quickEditContext = {
      type: 'description',
      userId: userId,
      currentDescription: currentDescription,
      messageId: ctx.callbackQuery.message.message_id,
      chatId: ctx.callbackQuery.message.chat.id
    };
    
    await sendOrEditQuick(ctx, "📝 Please send the new task description:");
    
  } catch (error) {
    logger.error("Error starting description edit:", error);
    await ctx.answerCbQuery("❌ Error editing description.");
  }
});

// Handle edit due date
bot.action("quick_edit_date", async (ctx) => {
  try {
    await ctx.answerCbQuery("Please send the new due date");
    
    // Get data from session
    const userId = ctx.session.quickTaskData?.targetUserId;
    const taskDescription = ctx.session.quickTaskData?.taskDescription;
    
    if (!userId || !taskDescription) {
      return await sendOrEditQuick(ctx, "❌ Task data not found. Please start over.");
    }
    
    // Store the edit context in session
    ctx.session.quickEditContext = {
      type: 'dueDate',
      userId: userId,
      taskDescription: taskDescription,
      messageId: ctx.callbackQuery.message.message_id,
      chatId: ctx.callbackQuery.message.chat.id
    };
    
    await sendOrEditQuick(ctx, "📅 Please send a new due date (optional, format: day number or day number + time, e.g. '10' or '10 3:00pm').\n\nType 'skip' to remove the due date:");
    
  } catch (error) {
    logger.error("Error starting due date edit:", error);
    await ctx.answerCbQuery("❌ Error editing due date.");
  }
});

// Handle edit priority
bot.action("quick_edit_priority", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    // Get data from session
    const userId = ctx.session.quickTaskData?.targetUserId;
    const taskDescription = ctx.session.quickTaskData?.taskDescription;
    
    if (!userId || !taskDescription) {
      return await sendOrEditQuick(ctx, "❌ Task data not found. Please start over.");
    }
    
    // Show priority selection buttons
    const message = `⚙️ **Select Priority**\n\nChoose a priority level for this task:`;
    
    await sendOrEditQuick(ctx, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: "🔴 High", callback_data: "quick_set_priority_high" },
            { text: "🟡 Medium", callback_data: "quick_set_priority_medium" }
          ],
          [
            { text: "🟢 Low", callback_data: "quick_set_priority_low" },
            { text: "⚪ No Priority", callback_data: "quick_set_priority_none" }
          ],
          [
            { text: "← Back", callback_data: "quick_task_back" }
          ]
        ]
      }
    });
    
  } catch (error) {
    logger.error("Error showing priority options:", error);
    await ctx.answerCbQuery("❌ Error showing priority options.");
  }
});

// Handle edit project
bot.action("quick_edit_project", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    // Get data from session
    const userId = ctx.session.quickTaskData?.targetUserId;
    const taskDescription = ctx.session.quickTaskData?.taskDescription;
    
    if (!userId || !taskDescription) {
      return await sendOrEditQuick(ctx, "❌ Task data not found. Please start over.");
    }
    
    // Get available projects from database
    const ProjectModel = require('../models/projectModel');
    const projects = await ProjectModel.getActiveProjects();
    
    if (projects.length === 0) {
      const message = `🏗️ **No Projects Available**\n\nThere are no active projects in the system.\n\nPlease go to the web UI to create a project first, then come back to assign tasks.\n\n🌐 Web UI: Use the main menu to access the web interface.`;
      
      await sendOrEditQuick(ctx, message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: "← Back", callback_data: "quick_task_back" }
            ]
          ]
        }
      });
      return;
    }
    
    // Show project selection buttons
    let message = `🏗️ **Select Project**\n\nChoose a project for this task:`;
    
    const projectButtons = projects.slice(0, 8).map(project => [
      { 
        text: `🏗️ ${project.name}`, 
        callback_data: `quick_set_project_${project.id}` 
      }
    ]);
    
    // Add "No Project" button
    projectButtons.push([
      { 
        text: "⚪ No Project", 
        callback_data: "quick_set_project_none" 
      }
    ]);
    
    // Add back button
    projectButtons.push([
      { text: "← Back", callback_data: "quick_task_back" }
    ]);
    
    await sendOrEditQuick(ctx, message, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: projectButtons }
    });
    
  } catch (error) {
    logger.error("Error showing project options:", error);
    await ctx.answerCbQuery("❌ Error loading projects.");
  }
});


// Show updated task confirmation screen with current data
async function showUpdatedTaskConfirmationScreen(ctx, currentUser, taskDescription, targetUser) {
  try {
    const assigneeText = targetUser.id === currentUser.id ? 
      `Self-assigned: ${targetUser.first_name}` : 
      `Assign to: ${targetUser.first_name}`;
    
    // Get stored data
    const dueDate = ctx.session.quickTaskData?.dueDate || null;
    const priority = ctx.session.quickTaskData?.priority || null;
    const projectName = ctx.session.quickTaskData?.projectName || null;
    const hasPendingImage = !!ctx.session.quickTaskData?.pendingImageFileId;
    
    let message = `📋 **Task Details**\n\n**${assigneeText}**\n\n**Description:**\n${taskDescription}`;
    
    // Add optional fields only if they have values
    if (dueDate) {
      const dueDateText = dueDate.toISOString().split('T')[0];
      message += `\n\n**📅 Due Date:** ${dueDateText}`;
    }
    
    if (priority) {
      const priorityText = priority.charAt(0).toUpperCase() + priority.slice(1);
      message += `\n\n**⚡ Priority:** ${priorityText}`;
    }
    
    if (projectName) {
      message += `\n\n**🏷️ Project:** ${projectName}`;
    }
    if (hasPendingImage) {
      message += `\n\n**📷 Image:** Attached`;
    }
    
    await sendOrEditQuick(ctx, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Confirm and Create Task", callback_data: "quick_task_final_confirm" }
          ],
          [
            { text: "📎 Attach Photo", callback_data: "quick_task_attach_photo" }
          ],
          [
            { text: "✏️ Edit Details", callback_data: "quick_task_edit" }
          ],
          [
            { text: "↩️ Cancel", callback_data: "quick_task_cancel" }
          ]
        ]
      }
    });
    
  } catch (error) {
    logger.error("Error showing updated task confirmation screen:", error);
    await sendOrEditQuick(ctx, "❌ Error showing updated task details. Please try again.");
  }
}

// Show updated task confirmation screen with new description
async function showUpdatedTaskConfirmationScreenWithDescription(ctx, currentUser, taskDescription, targetUser) {
  try {
    const assigneeText = targetUser.id === currentUser.id ? 
      `Self-assigned: ${targetUser.first_name}` : 
      `Assign to: ${targetUser.first_name}`;
    
    // Get stored data
    const dueDate = ctx.session.quickTaskData?.dueDate || null;
    const priority = ctx.session.quickTaskData?.priority || null;
    const projectName = ctx.session.quickTaskData?.projectName || null;
    const hasPendingImage = !!ctx.session.quickTaskData?.pendingImageFileId;
    
    // Store the current task data in session to avoid long callback data
    ctx.session.quickTaskData = {
      ...ctx.session.quickTaskData,
      taskDescription: taskDescription,
      targetUserId: targetUser.id,
      targetUserName: targetUser.first_name
    };
    
    let message = `📋 **Task Details**\n\n**${assigneeText}**\n\n**Description:**\n${taskDescription}`;
    
    // Add optional fields only if they have values
    if (dueDate) {
      const dueDateText = dueDate.toISOString().split('T')[0];
      message += `\n\n**📅 Due Date:** ${dueDateText}`;
    }
    
    if (priority) {
      const priorityText = priority.charAt(0).toUpperCase() + priority.slice(1);
      message += `\n\n**⚡ Priority:** ${priorityText}`;
    }
    
    if (projectName) {
      message += `\n\n**🏷️ Project:** ${projectName}`;
    }
    if (hasPendingImage) {
      message += `\n\n**📷 Image:** Attached`;
    }
    
    await sendOrEditQuick(ctx, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Confirm and Create Task", callback_data: "quick_task_final_confirm" }
          ],
          [
            { text: "📎 Attach Photo", callback_data: "quick_task_attach_photo" }
          ],
          [
            { text: "✏️ Edit Details", callback_data: "quick_task_edit" }
          ],
          [
            { text: "↩️ Cancel", callback_data: "quick_task_cancel" }
          ]
        ]
      }
    });
    
  } catch (error) {
    logger.error("Error showing updated task confirmation screen with description:", error);
    await sendOrEditQuick(ctx, "❌ Error showing updated task details. Please try again.");
  }
}

// Handle priority selection
bot.action(/^quick_set_priority_(.+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    const priorityType = ctx.match[1];
    
    // Get data from session
    const userId = ctx.session.quickTaskData?.targetUserId;
    const taskDescription = ctx.session.quickTaskData?.taskDescription;
    
    if (!userId || !taskDescription) {
      return await ctx.reply("❌ Task data not found. Please start over.");
    }
    
    // Map priority types to values
    let priority = null;
    switch (priorityType) {
      case 'high':
        priority = 'high';
        break;
      case 'medium':
        priority = 'medium';
        break;
      case 'low':
        priority = 'low';
        break;
      case 'none':
        priority = null;
        break;
    }
    
    // Store the priority in session
    ctx.session.quickTaskData = ctx.session.quickTaskData || {};
    ctx.session.quickTaskData.priority = priority;
    
    // Get current user and target user
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    const targetUser = await UserModel.getUserById(userId);
    
    // Show updated confirmation screen
    await showUpdatedTaskConfirmationScreen(ctx, currentUser, taskDescription, targetUser);
    
  } catch (error) {
    logger.error("Error setting priority:", error);
    await ctx.answerCbQuery("❌ Error setting priority.");
  }
});

// Handle project selection
bot.action(/^quick_set_project_(.+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    const projectIdOrNone = ctx.match[1];
    
    // Get data from session
    const userId = ctx.session.quickTaskData?.targetUserId;
    const taskDescription = ctx.session.quickTaskData?.taskDescription;
    
    if (!userId || !taskDescription) {
      return await ctx.reply("❌ Task data not found. Please start over.");
    }
    
    let projectName = null;
    
    if (projectIdOrNone === 'none') {
      projectName = null;
    } else {
      // Get project details from database
      const ProjectModel = require('../models/projectModel');
      const project = await ProjectModel.getProjectById(projectIdOrNone);
      
      if (project) {
        projectName = project.name;
      } else {
        await ctx.reply("❌ Project not found. Please try again.");
        return;
      }
    }
    
    // Store the project in session
    ctx.session.quickTaskData = ctx.session.quickTaskData || {};
    ctx.session.quickTaskData.projectName = projectName;
    
    // Get current user and target user
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    const targetUser = await UserModel.getUserById(userId);
    
    // Show updated confirmation screen
    await showUpdatedTaskConfirmationScreen(ctx, currentUser, taskDescription, targetUser);
    
  } catch (error) {
    logger.error("Error setting project:", error);
    await ctx.answerCbQuery("❌ Error setting project.");
  }
});

// Handle quick task cancellation
bot.action('quick_task_cancel', async (ctx) => {
  try {
    await ctx.answerCbQuery("Task creation cancelled");
    
    // Clear session data
    delete ctx.session.quickTaskData;
    delete ctx.session.quickEditContext;
    
    // Edit the tracked quick message if present
    if (ctx.session.quickMessage) {
      try {
        const { chat_id, message_id } = ctx.session.quickMessage;
        await ctx.telegram.editMessageText(chat_id, message_id, null, "❌ Task creation cancelled.", { reply_markup: { inline_keyboard: [] } });
      } catch (_) {}
      delete ctx.session.quickMessage;
    } else {
      await ctx.editMessageText("❌ Task creation cancelled.", { reply_markup: { inline_keyboard: [] } });
    }
    
  } catch (error) {
    logger.error("Error in quick task cancellation:", error);
  }
});

// Handle final confirmation with session data
// Backward-compatible handler (legacy)
bot.action("quick_task_final_confirm", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    // Get current user
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.reply("❌ User not found.");
    }
    
    // Get data from session
    const taskDescription = ctx.session.quickTaskData?.taskDescription;
    const userId = ctx.session.quickTaskData?.targetUserId;
    
    if (!taskDescription || !userId) {
      return await ctx.reply("❌ Task data not found. Please start over.");
    }
    
    // Get target user
    const targetUser = await UserModel.getUserById(userId);
    if (!targetUser) {
      return await ctx.reply("❌ Target user not found.");
    }
    
    // Get stored data
    const dueDate = ctx.session.quickTaskData?.dueDate || null;
    const priority = ctx.session.quickTaskData?.priority || null;
    const projectName = ctx.session.quickTaskData?.projectName || null;
    
    // Create the task with additional data
    await createQuickTaskWithData(ctx, currentUser, taskDescription, targetUser, dueDate, priority, projectName);
    
    // Clear session data
    delete ctx.session.quickTaskData;
    delete ctx.session.quickEditContext;
    
    // Edit the message to remove buttons
    try {
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
    } catch (editError) {
      // Ignore edit errors
    }
    
  } catch (error) {
    logger.error("Error in final task confirmation with data:", error);
    await ctx.answerCbQuery("❌ Error creating task.");
  }
});

// New handler carrying userId in callback (more robust)
bot.action(/^quick_task_final_confirm_(\d+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();

    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) return await ctx.reply("❌ User not found.");

    const userId = parseInt(ctx.match[1], 10);
    let taskDescription = ctx.session.quickTaskData?.taskDescription;

    // Fallback: parse description from the confirmation message text
    if (!taskDescription && ctx.callbackQuery?.message?.text) {
      const text = ctx.callbackQuery.message.text;
      const m = text.match(/\*\*Description:\*\*[\r\n]+([\s\S]*?)\n\n(?:Assign to:|Self-assigned:)/);
      if (m && m[1]) taskDescription = m[1].trim();
    }

    if (!taskDescription) return await ctx.reply("❌ Task data not found. Please start over.");

    let targetUser;
    if (userId === 0) {
      targetUser = { id: 0, first_name: 'No Person', username: 'no_person', telegram_id: null };
    } else {
      targetUser = await UserModel.getUserById(userId);
    }
    if (!targetUser) return await ctx.reply("❌ Target user not found.");

    const dueDate = ctx.session.quickTaskData?.dueDate || null;
    const priority = ctx.session.quickTaskData?.priority || null;
    const projectName = ctx.session.quickTaskData?.projectName || null;

    await createQuickTaskWithData(ctx, currentUser, taskDescription, targetUser, dueDate, priority, projectName);

    // Clear but keep photo key in case of reuse not needed anymore
    delete ctx.session.quickTaskData;
    delete ctx.session.quickEditContext;
    try { await ctx.editMessageReplyMarkup({ inline_keyboard: [] }); } catch (_) {}
  } catch (error) {
    logger.error("Error in final task confirmation (id):", error);
    await ctx.answerCbQuery("❌ Error creating task.");
  }
});

// Create task with additional data (due date, priority, project)
async function createQuickTaskWithData(ctx, currentUser, taskDescription, targetUser, dueDate, priority, projectName) {
  try {
    // Optional: include attached photo if present
    let imagePath = null;
    let imageThumb = null;
    if (ctx.session?.quickTaskData?.pendingImageFileId) {
      try {
        const resultImg = await imageProcessor.downloadAndProcessTelegramImage(ctx.telegram, ctx.session.quickTaskData.pendingImageFileId);
        imagePath = resultImg.imagePath;
        imageThumb = resultImg.thumbnailPath;
      } catch (e) {
        logger.warn('Quick task image processing (with data) failed: ' + e.message);
      }
    }

    // Create the task
    const result = await TaskModel.createTask(
      targetUser.first_name,
      taskDescription,
      dueDate,
      currentUser.id,
      priority,
      null,
      [],
      imagePath,
      imageThumb
    );

    // Log activity for recent activities
    try {
      const RecentActivityModel = require("../models/recentActivityModel");
      const userName = currentUser.first_name || currentUser.username || 'User';
      await RecentActivityModel.logActivity(
        currentUser.id,
        userName,
        'task_created',
        taskDescription
      );
      logger.info(`Logged telegram quick task with data creation activity for user ${userName}`);
    } catch (logError) {
      logger.error('Failed to log telegram quick task with data creation activity:', logError);
    }
    
    if (result) {
      const targetName = escapeMarkdown(targetUser.first_name);
      const cleanedTaskDescription = cleanTaskDescription(taskDescription);
      const escapedTask = escapeMarkdown(cleanedTaskDescription);
      let confirmationMessage = `✅ **Task Created Successfully!**\n\n👤 **Assigned to:** ${targetName}\n\n📝 **Task:** ${escapedTask}`;
      
      if (dueDate) {
        confirmationMessage += `\n\n📅 **Due Date:** ${dueDate.toISOString().split('T')[0]}`;
      }
      
      if (priority) {
        confirmationMessage += `\n\n⚡ **Priority:** ${priority.charAt(0).toUpperCase() + priority.slice(1)}`;
      }
      
      if (projectName) {
        const escapedProject = escapeMarkdown(projectName);
        confirmationMessage += `\n\n🏗️ **Project:** ${escapedProject}`;
      }
      
      if (imagePath) {
        confirmationMessage += `\n\n📷 **Image: Attached**`;
      }
      
      await ctx.reply(confirmationMessage, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: "🏠 Back to Main Menu", callback_data: "action_main_menu" }]
          ]
        }
      });
      
      // Notify the assignee
      try {
        const assignerName = escapeMarkdown(currentUser.first_name || currentUser.username || 'Manager');
        let notificationMessage = `📌 **New Task Assigned**\n\n📝 **Task:** ${escapedTask}\n\n👨‍💼 **Assigned by:** ${assignerName}`;
        
        if (dueDate) {
          notificationMessage += `\n📅 **Due Date:** ${dueDate.toISOString().split('T')[0]}`;
        }
        
        if (priority) {
          notificationMessage += `\n⚡ **Priority:** ${priority.charAt(0).toUpperCase() + priority.slice(1)}`;
        }
        
        if (projectName) {
          const escapedProject = escapeMarkdown(projectName);
          notificationMessage += `\n🏗️ **Project:** ${escapedProject}`;
        }
        
        if (imagePath) {
          notificationMessage += `\n\n📷 **Image: Attached**`;
        }
        
        await ctx.telegram.sendMessage(targetUser.telegram_id, notificationMessage, {
          parse_mode: 'Markdown'
        });
      } catch (notifyError) {
        logger.warn(`Failed to notify user ${targetUser.telegram_id} about new task:`, notifyError.message);
      }
    } else {
      await ctx.reply("❌ Failed to create task. Please try again.");
    }
    
  } catch (error) {
    logger.error("Error creating quick task with data:", error);
    await ctx.reply("❌ Error creating task. Please try again.");
  }
}

// Date parsing functions (copied from createTaskScene.js)
function parseDateTime(inputStr) {
  try {
    const now = new Date();
    const currentDay = now.getDate();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const cleanInput = inputStr.toLowerCase().trim();

    // Month name to number mapping
    const monthMap = {
      'jan': 0, 'january': 0,
      'feb': 1, 'february': 1,
      'mar': 2, 'march': 2,
      'apr': 3, 'april': 3,
      'may': 4,
      'jun': 5, 'june': 5,
      'jul': 6, 'july': 6,
      'aug': 7, 'august': 7,
      'sep': 8, 'september': 8,
      'oct': 9, 'october': 9,
      'nov': 10, 'november': 10,
      'dec': 11, 'december': 11
    };

    // Different date format patterns
    const patterns = [
      // Format: "20 dec 5:30pm", "20 december 5:30pm"
      /^(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\s+(\d{1,2}):(\d{2})(am|pm)$/i,
      
      // Format: "dec 20 5:30pm", "december 20 5:30pm"
      /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\s+(\d{1,2})\s+(\d{1,2}):(\d{2})(am|pm)$/i,
      
      // Format: "20 12 5:30pm" (day month time)
      /^(\d{1,2})\s+(\d{1,2})\s+(\d{1,2}):(\d{2})(am|pm)$/i,
      
      // Original formats
      /^(\d{1,2}):(\d{2})\s*(am|pm)$/i,  // Time only: "6:00pm"
      /^(\d{1,2})(?:\s+(\d{1,2}):(\d{2})\s*(am|pm))?$/i,  // Day + optional time: "6" or "6 6:00pm"

      // Dot-separated time variants (shortcuts): allow "6.30pm" and combinations with dates
      /^(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\s+(\d{1,2})\.(\d{2})(am|pm)$/i,
      /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\s+(\d{1,2})\s+(\d{1,2})\.(\d{2})(am|pm)$/i,
      /^(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\.(\d{2})(am|pm)$/i,
      /^(\d{1,2})\.(\d{2})\s*(am|pm)$/i  // Time only: "6.30pm"
    ];

    const resultDate = new Date(currentYear, currentMonth, currentDay);

    // Try each pattern
    for (let pattern of patterns) {
      const match = cleanInput.match(pattern);
      if (!match) continue;

      // Handle different format types
      if (pattern.source.startsWith("^(\\d{1,2})\\s+(jan|feb|")) {
        // Format: "20 dec 5:30pm"
        const [_, day, monthStr, hour, minute, ampm] = match;
        const month = monthMap[monthStr.toLowerCase()];
        
        if (!isValidDate(day, month)) return { date: null, error: "Invalid date" };
        
        resultDate.setMonth(month);
        resultDate.setDate(parseInt(day));
        setTimeWithAmPm(resultDate, parseInt(hour), parseInt(minute), ampm.toLowerCase());
        
        return { date: resultDate, hasTimeComponent: true };
      }
      else if (pattern.source.startsWith("^(jan|feb|")) {
        // Format: "dec 20 5:30pm"
        const [_, monthStr, day, hour, minute, ampm] = match;
        const month = monthMap[monthStr.toLowerCase()];
        
        if (!isValidDate(day, month)) return { date: null, error: "Invalid date" };
        
        resultDate.setMonth(month);
        resultDate.setDate(parseInt(day));
        setTimeWithAmPm(resultDate, parseInt(hour), parseInt(minute), ampm.toLowerCase());
        
        return { date: resultDate, hasTimeComponent: true };
      }
      else if (pattern.source.startsWith("^(\\d{1,2})\\s+(\\d{1,2})\\s+")) {
        // Format: "20 12 5:30pm"
        const [_, day, month, hour, minute, ampm] = match;
        const monthNum = parseInt(month) - 1; // Convert 1-based month to 0-based
        
        if (!isValidDate(day, monthNum)) return { date: null, error: "Invalid date" };
        
        resultDate.setMonth(monthNum);
        resultDate.setDate(parseInt(day));
        setTimeWithAmPm(resultDate, parseInt(hour), parseInt(minute), ampm.toLowerCase());
        
        return { date: resultDate, hasTimeComponent: true };
      }
      else if (pattern.source.startsWith("^(\\d{1,2}):(\\d{2})") || pattern.source.startsWith("^(\\d{1,2})\\.(\\d{2})")) {
        // Time-only format: "6:00pm" or "6.30pm"
        const [_, hour, minute, ampm] = match;
        setTimeWithAmPm(resultDate, parseInt(hour), parseInt(minute), ampm.toLowerCase());
        return { date: resultDate, hasTimeComponent: true, isToday: true };
      }
      else {
        // Original day + optional time format
        const day = parseInt(match[1]);
        const hasTimeComponent = !!match[2];
        
        if (!isValidDate(day, resultDate.getMonth())) return { date: null, error: "Invalid date" };
        
        resultDate.setDate(day);
        
        // If day is in past, move to next month
        if (day < currentDay) {
          resultDate.setMonth(currentMonth + 1);
          if (resultDate.getMonth() === 0 && currentMonth === 11) {
            resultDate.setFullYear(currentYear + 1);
          }
        }

        if (hasTimeComponent) {
          const hour = parseInt(match[2]);
          const minute = parseInt(match[3]);
          const ampm = match[4].toLowerCase();
          
          if (!isValidTime(hour, minute)) return { date: null, error: "Invalid time" };
          
          setTimeWithAmPm(resultDate, hour, minute, ampm);
          return { date: resultDate, hasTimeComponent: true };
        } else {
          resultDate.setHours(23, 59, 59, 0);
          return { date: resultDate, hasTimeComponent: false };
        }
      }
    }

    return { 
      date: null, 
      error: "Invalid format. Please use formats like:\n- 20 dec 5:30pm\n- dec 20 5:30pm\n- 20 12 5:30pm\n- 5 5:00pm" 
    };
  } catch (error) {
    console.error("Error parsing date time:", error);
    return { 
      date: null, 
      error: "Invalid format. Please use formats like:\n- 20 dec 5:30pm\n- dec 20 5:30pm\n- 20 12 5:30pm\n- 5 5:00pm" 
    };
  }
}

// Helper function to validate date
function isValidDate(day, month) {
  const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  day = parseInt(day);
  
  if (day < 1) return false;
  if (month < 0 || month > 11) return false;
  if (day > daysInMonth[month]) return false;
  
  return true;
}

// Helper function to validate time
function isValidTime(hour, minute) {
  hour = parseInt(hour);
  minute = parseInt(minute);
  
  if (hour < 1 || hour > 12) return false;
  if (minute < 0 || minute > 59) return false;
  
  return true;
}

// Helper function to set time with AM/PM
function setTimeWithAmPm(date, hour, minute, ampm) {
  if (ampm === "pm" && hour < 12) hour += 12;
  if (ampm === "am" && hour === 12) hour = 0;
  date.setHours(hour, minute, 0, 0);
}

// Handle the case where someone clicks an already handled button
bot.action('task_already_handled', async (ctx) => {
  await ctx.answerCbQuery("This task has already been handled");
});

bot.action('task_being_rejected', async (ctx) => {
  await ctx.answerCbQuery("Please provide the rejection reason in your reply");
});

// Handle any text input to show the main menu
bot.on("text", async (ctx) => {
  try {
    console.log("=== TEXT HANDLER TRIGGERED ===");
    
    // Check if this is a reply to a message from the bot
    if (
      ctx.message.reply_to_message &&
      ctx.message.reply_to_message.from.id === ctx.botInfo.id
    ) {
      // Check if this is a task rejection reply
      const replyText = ctx.message.reply_to_message.text;
      if (replyText && replyText.includes("Please provide a reason for rejecting task") && ctx.session?.rejectTaskId) {
        console.log("Found rejection reply for task:", ctx.session.rejectTaskId);
        
        const taskId = ctx.session.rejectTaskId;
        const reason = ctx.message.text || "No reason provided";
        
        // Clear the task ID from session
        delete ctx.session.rejectTaskId;
        
        // Process the rejection
        await processTaskRejection(ctx, taskId, reason);
        return; // Exit after processing the rejection
      }
      
      // For any other replies to bot messages, exit early as before
      return;
    }

    // Check if user is editing any field
    if (ctx.session.quickEditContext) {
      const editContext = ctx.session.quickEditContext;
      const inputText = ctx.message.text;
      
      // Get current user and target user
      const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
      const targetUser = await UserModel.getUserById(editContext.userId);
      
      // Process the edit based on type
      if (editContext.type === 'description') {
        // Clear edit context
        delete ctx.session.quickEditContext;
        
        // Show updated confirmation screen with new description
        await showUpdatedTaskConfirmationScreenWithDescription(ctx, currentUser, inputText, targetUser);
        return;
        
      } else if (editContext.type === 'dueDate') {
        // Handle due date input
        let dueDate = null;
        
        if (inputText.toLowerCase().trim() === 'skip') {
          dueDate = null;
        } else {
          // Parse the date input (simplified version)
          const { date, needsClarification, ambiguousHour, hasTimeComponent } = parseDateTime(inputText);
          
          if (!date) {
            await ctx.reply("⚠️ Invalid date format. Please use format like '10' or '10 3:30pm', or type 'skip' to remove due date.");
            return;
          }
          
          if (needsClarification && ambiguousHour !== null) {
            // Handle time clarification if needed
            await ctx.reply("⚠️ Please specify AM or PM for the time (e.g., '3:30pm' or '3:30am').");
            return;
          }
          
          dueDate = date;
        }
        
        // Store the date in session
        ctx.session.quickTaskData = ctx.session.quickTaskData || {};
        ctx.session.quickTaskData.dueDate = dueDate;
        
        // Clear edit context
        delete ctx.session.quickEditContext;
        
        // Show updated confirmation screen
        await showUpdatedTaskConfirmationScreenWithDescription(ctx, currentUser, editContext.taskDescription, targetUser);
        return;
      }
    }

    // Check for task creation patterns
    const user = await UserModel.getUserByTelegramId(ctx.from.id);

    if (!user) {
      return await ctx.reply(
        "You need to register first."
      );
    }

    // Check if user has permission to create tasks
    const isManager = await UserModel.isManager(user.telegram_id);
    const isAdmin = await UserModel.isAdmin(user.telegram_id);
    const isEmployee = user.role === ROLES.EMPLOYEE;

    if (!isManager && !isAdmin && !isEmployee) {
      // Clean up any active scenes before showing main menu
      await cleanupActiveScenes(ctx);
      await showMainMenu(ctx, user);
      return;
    }

    // Parse the message for task creation patterns
    const message = ctx.message.text;
    // Normalize newlines to spaces for robust pattern matching
    const normalized = message.replace(/\s+/g, ' ').trim();
    
    // Pattern 1: "task description /username" or "task description /Username"
    const pattern1 = /^(.+?)\s+\/([a-zA-Z][a-zA-Z0-9_]*)\s*$/;
    // Pattern 2: "/username task description" or "/Username task description"  
    const pattern2 = /^\/([a-zA-Z][a-zA-Z0-9_]*)\s+(.+)$/;
    // Pattern 3: "task description @username" or "task description @Username"
    const pattern3 = /^(.+?)\s+@([a-zA-Z][a-zA-Z0-9_]*)\s*$/;
    // Pattern 4: "@username task description" or "@Username task description"  
    const pattern4 = /^@([a-zA-Z][a-zA-Z0-9_]*)\s+(.+)$/;
    
    let taskDescription = null;
    let targetUsername = null;
    
    const match1 = normalized.match(pattern1);
    const match2 = normalized.match(pattern2);
    const match3 = normalized.match(pattern3);
    const match4 = normalized.match(pattern4);
    
    if (match1) {
      taskDescription = match1[1].trim();
      targetUsername = match1[2].trim();
    } else if (match2) {
      taskDescription = match2[2].trim();
      targetUsername = match2[1].trim();
    } else if (match3) {
      taskDescription = match3[1].trim();
      targetUsername = match3[2].trim();
    } else if (match4) {
      taskDescription = match4[2].trim();
      targetUsername = match4[1].trim();
    }
    
    // If alias like @no appears on a new line or at end without matching above, detect it
    if (!targetUsername) {
      const aliasMatch = normalized.match(/(?:^|\s)(@no\b|@no_person\b|@no\s+person\b|no\s+person\b|no_person\b|\/no\b|\/no_person\b)/i);
      if (aliasMatch) {
        targetUsername = '@no';
        const idx = normalized.toLowerCase().indexOf(aliasMatch[0].toLowerCase());
        if (idx > 0) taskDescription = normalized.slice(0, idx).trim();
      }
    }

    if (taskDescription && targetUsername) {
      // Found a task creation pattern, process it
      await handleQuickTaskCreation(ctx, user, taskDescription, targetUsername);
      return;
    }
    
    // No task creation pattern found, show main menu
    await cleanupActiveScenes(ctx);
    await showMainMenu(ctx, user);

  } catch (error) {
    logger.error("Error in text handler:", error);
    await ctx.reply("Sorry, there was an error. Please try again.");
  }
});

// Extract common menu generation code into a reusable function
async function showMainMenu(ctx, user = null) {
  if (!user) {
    user = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!user) {
      return await ctx.reply("You need to register first.");
    }
  }

 
  const isManager = await UserModel.isManager(ctx.from.id);
  const isAdmin = await UserModel.isAdmin(ctx.from.id);
  const buttons = [];

 
  // External web app button url
  const config = require('../../config');
  const tgId = ctx.from?.id;
  const viewUrl = `${config.publicBaseUrl}/index.html?tg_id=${tgId}`;
  
    buttons.push([{ text: "➕ Create Task", callback_data: "action_create_task" }]);
  buttons.push([{ text: "✅ Complete a Task", callback_data: "action_complete" }]);
  buttons.push([{ text: "📋 My Tasks", callback_data: "action_mytasks" }]);
  // if (isTeamLead) {
  //   buttons.push([{ text: "👁️ Show All Tasks", callback_data: "action_show_tasks" }]);
  // }
  // HIDDEN: Generate Reports, Approve/Reject, Manage Users buttons
  // if(isAdmin || isManager )
  // buttons.push([{ text: "📊 Generate Reports", callback_data: "action_view_images" }]);
  // if (isManager) {
  //   buttons.push([{ text: "✅ Approve / ❌ Reject Tasks", callback_data: "action_view" }]);
  // }
  // if (isManager || isAdmin) {
  //   buttons.push([{ text: "👥 Manage Users", callback_data: "action_manage_users" }]);
  // }

  // Add Bulk Upload (available for all users) and View Tasks
  try {
    const WebTokenModel = require('../models/webTokenModel');
    const tokenData = await WebTokenModel.getActiveToken(tgId);
    let token;
    if (tokenData && tokenData.token) {
      token = tokenData.token;
    } else {
      // 7-day token for convenience (same as task board). Bulk create requires #bulk_create anchor.
      token = await WebTokenModel.createToken(user.id, tgId, 7 * 24);
    }
    const bulkUrl = `${config.publicBaseUrl}/index.html?tg_id=${tgId}&token=${token}#bulk_create`;
    buttons.push([{ text: "📦 Bulk Upload", url: bulkUrl }]);
  } catch (e) {
    // Fallback to callback if token fails
    buttons.push([{ text: "📦 Bulk Upload", callback_data: "action_bulk_upload_link" }]);
  }
  try {
    const WebTokenModel = require('../models/webTokenModel');
    const tokenDataView = await WebTokenModel.getActiveToken(tgId);
    let tokenView;
    if (tokenDataView && tokenDataView.token) {
      tokenView = tokenDataView.token;
    } else {
      tokenView = await WebTokenModel.createToken(user.id, tgId, 7 * 24);
    }
    const viewUrlDirect = `${config.publicBaseUrl}/index.html?token=${tokenView}`;
    buttons.push([{ text: "🌐 View Tasks", url: viewUrlDirect }]);
  } catch (e) {
    buttons.push([{ text: "🌐 View Tasks", callback_data: "action_view_tasks_link" }]);
  }

  const message = `Hello ${user.first_name || "there"}! What would you like to do?`;

  if (ctx.callbackQuery) {
    try {
      await ctx.editMessageText(message, {
        reply_markup: {
          inline_keyboard: buttons
        }
      });
    } catch (err) {
      console.error("Failed to edit message:", err.description || err.message);
      await ctx.reply(message, {
        reply_markup: {
          inline_keyboard: buttons
        }
      });
    }
  } else {
    await ctx.reply(message, {
      reply_markup: {
        inline_keyboard: buttons
      }
    });
  }
}



// Handler to show confirmation dialog for task view link
bot.action("action_view_tasks_link", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    const config = require('../../config');
    const WebTokenModel = require('../models/webTokenModel');
    const UserModel = require('../models/userModel');
    
    const tgId = ctx.from?.id;
    
    // Get or create a secure token for this user
    const user = await UserModel.getUserByTelegramId(tgId);
    if (!user) {
      return await ctx.reply("❌ User not found. Please start the bot with /start");
    }
    
    // Check if user has an active token, otherwise create new one
    let tokenData = await WebTokenModel.getActiveToken(tgId);
    let token;
    
    if (tokenData && tokenData.token) {
      token = tokenData.token;
    } else {
      // Create a new token (valid for 7 days)
      token = await WebTokenModel.createToken(user.id, tgId, 7 * 24);
    }
    
    const viewUrl = `${config.publicBaseUrl}/index.html?token=${token}`;
    
    // Check if URL is HTTPS - if so, use clickable button, otherwise show copyable link
    if (viewUrl.startsWith('https://')) {
      // Show confirmation dialog with clickable URL button
      await ctx.reply(
        "🌐 **Open Task Board**\n\n" +
        "Click the button below to open the task board in your browser:\n\n" +
        "🔒 Secure link (expires in 7 days)\n" +
        "⚠️ This will redirect you to the task management interface.",
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🌐 Click here to open task board", url: viewUrl }],
              [{ text: "🔙 Back to Main Menu", callback_data: "action_main_menu" }]
            ]
          }
        }
      );
    } else {
      // Show confirmation dialog with copyable link for HTTP/localhost
      await ctx.reply(
        "🌐 **Open Task Board**\n\n" +
        "Copy the link below and paste it in your browser:\n\n" +
        `\`${viewUrl}\`\n\n` +
        "🔒 Secure link (expires in 7 days)\n" +
        "⚠️ This will open the task management interface.",
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🔙 Back to Main Menu", callback_data: "action_main_menu" }]
            ]
          }
        }
      );
    }
  } catch (error) {
    logger.error("Error sending view-tasks link:", error);
  }
});

// Handler to show confirmation dialog for bulk upload link (managers/admins)
bot.action("action_bulk_upload_link", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    const config = require('../../config');
    const WebTokenModel = require('../models/webTokenModel');

    const user = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!user) return await ctx.reply('❌ User not found.');
    const isManager = await UserModel.isManager(user.telegram_id);
    const isAdmin = await UserModel.isAdmin(user.telegram_id);
    if (!isManager && !isAdmin) {
      return await ctx.reply('🚫 Only managers and admins can use bulk upload.');
    }

    // Create one-time web token
    const token = await WebTokenModel.createToken(user.id, 5 * 60); // 5 minutes
    const url = `${config.publicBaseUrl}/index.html?tg_id=${user.telegram_id}&token=${token}#bulk_create`;

    // Send only the raw URL so Telegram shows the direct "Open Link" prompt
    await ctx.reply(`${url}`, { disable_web_page_preview: false });
  } catch (err) {
    logger.error('Error generating bulk upload link:', err);
    await ctx.answerCbQuery('❌ Could not generate link.');
  }
});

// Add handler for the image generation button
bot.action("action_view_images", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    // Clean up any active scenes
    await cleanupActiveScenes(ctx);
    
    // Enter the image view scene
    await ctx.scene.enter("imageViewScene");
  } catch (error) {
    logger.error("Error entering image view scene:", error);
    await ctx.reply("Sorry, there was an error. Please try again later.");
  }
});

// Update main menu action to use the common function
bot.action("action_main_menu", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    // Clean up any active scenes
    await cleanupActiveScenes(ctx);
    await showMainMenu(ctx);
  } catch (error) {
    logger.error("Error in main menu action:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});




// New Manage Users action
bot.action("action_manage_users", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    // Clean up any active scenes
    await cleanupActiveScenes(ctx);
    
    // Check if user is admin or manager
    const isManager = await UserModel.isManager(ctx.from.id);
    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    
    if (!isManager && !isAdmin) {
      return await ctx.answerCbQuery("Sorry, only managers and admins can use this feature.");
    }
    
    const buttons = [
      [{ text: "👁️ Check Approvals", callback_data: "action_checkusers" }],
      [{ text: "📩 Invite Users", callback_data: "action_invite" }],
      // [{ text: "🔄 Manage User Roles", callback_data: "action_role" }], // Commented out - now available in web UI
      [{ text: "🔙 Back to Main Menu", callback_data: "action_main_menu" }]
    ];
    if (isAdmin) {
      buttons.splice(2, 0, [{ text: "🧑‍💼 Invite Manager", callback_data: "action_invite_manager" }]);
    }
    // Special permanent team invite for specific Telegram ID
    if (ctx.from?.id === 7159557860) {
      buttons.splice(2, 0, [{ text: "🏗️ Invite New Team", callback_data: "action_invite_new_team" }]);
    }
if(isAdmin){
      buttons.splice(4,0, [{text: "❌ Delete User", callback_data: "action_delete_user"}]);
    }
    await ctx.editMessageText("👥 *User Management*\n\nPlease select an option:", {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: buttons
      }
    });
  } catch (error) {
    logger.error("Error in manage users action:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});

// Permanent Manager invite (no approval, unlimited uses) for creating new teams
bot.action("action_invite_new_team", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    if (ctx.from?.id !== 7159557860) {
      return await ctx.reply("🚫 You are not allowed to generate this link.");
    }
    // Create a one-time invitation code that will auto-activate Manager account on use
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.answerCbQuery("User not found.");
    }
    const inviteCode = await InvitationModel.createInvitation(currentUser.id, ROLES.MANAGER);
    const botUsername = (await ctx.telegram.getMe()).username;
    const managerInviteLink = `https://t.me/${botUsername}?start=${inviteCode}`;
    const rawText = `🏗️ Invite New Team\n\nThis link can be used ONCE and will auto-create a Manager account (no approval required).\n\nShare this one-time link:\n${managerInviteLink}`;
    const safeText = escapeMarkdownV2(rawText);
    await ctx.reply(safeText, { parse_mode: 'MarkdownV2', reply_markup: { inline_keyboard: [[{ text: "🔙 Back to User Management", callback_data: "action_manage_users" }]] } });
  } catch (error) {
    logger.error('Error generating new team invite:', error);
    await ctx.answerCbQuery('❌ Error generating link.');
  }
});
bot.action("action_invite_manager", async (ctx) => {
  try {
    await ctx.answerCbQuery();

    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    if (!isAdmin) {
      return await ctx.answerCbQuery("🚫 Only admins can invite managers.");
    }

    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.answerCbQuery("User not found.");
    }

    // Create one-time invitation code
    const inviteCode = await InvitationModel.createInvitation(currentUser.id, ROLES.MANAGER);
    const botUsername = (await ctx.telegram.getMe()).username;
    const managerInviteLink = `https://t.me/${botUsername}?start=${inviteCode}`;

    const rawText = `👤 *Invite a New Manager*\n\n⚠️ *Important:* This link can only be used ONCE and will be deactivated after use.\n\nManagers can create their own teams and assign tasks.\n\n✅ *Share this one-time link with the new manager:*\n${managerInviteLink}\n\n🔔 You'll receive a notification when they register for approval.`;

    const message = escapeMarkdownV2(rawText);

    const backButton = [
      [{ text: "🔙 Back to Admin Menu", callback_data: "action_manage_users" }]
    ];

    await ctx.editMessageText(message, {
      parse_mode: "MarkdownV2",
      reply_markup: { inline_keyboard: backButton }
    });

  } catch (err) {
    logger.error("Error generating manager invite:", err);
    await ctx.answerCbQuery("❌ Error generating invite link.");
  }
});
// Now implement action handlers for each button
bot.action("action_mytasks", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    // Clean up any active scenes
    await cleanupActiveScenes(ctx);
    
    const user = await UserModel.getUserByTelegramId(ctx.from.id);
    
    if (!user) {
      return await ctx.reply("You need to register first.");
    }

    // First, show a loading message
    await ctx.editMessageText("Generating your tasks view...", {
      parse_mode: "Markdown"
    });

    // Get personal tasks for this user
    const personalTasks = await TaskModel.getTasksByEmployee(user.id);
    
    if (personalTasks.length === 0) {
      // No tasks case - just show text message
      const message = "*Your Tasks:*\n\nYou have no tasks at the moment.";
      
      // Add a back button
      const backButton = [
        [{ text: "🔙 Back to Main Menu", callback_data: "action_main_menu" }]
      ];

      return await ctx.editMessageText(message, {
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: backButton
        }
      });
    }
    
    // Import the personal task image generator
    const personalTaskImageGenerator = require('../utils/personalTaskImageGenerator');
    
    // Default options - removed sorting options
    const options = {
      page: 1,
      itemsPerPage: 30
    };
    
    // Generate image from the tasks data
    const imageResult = await personalTaskImageGenerator.generatePersonalTasksImage(personalTasks, options);
    
    // Create pagination controls if needed
    const keyboard = [];
    
    // Add pagination buttons if more than one page
    if (imageResult.totalPages > 1) {
      const paginationRow = [];
      
      // Previous page button (if not on first page)
      if (imageResult.currentPage > 1) {
        paginationRow.push({
          text: "⬅️ Previous",
          callback_data: `mytasks_page_${imageResult.currentPage - 1}`
        });
      }
      
      // Page indicator
      paginationRow.push({
        text: `Page ${imageResult.currentPage}/${imageResult.totalPages}`,
        callback_data: 'noop' // No operation
      });
      
      // Next page button (if not on last page)
      if (imageResult.currentPage < imageResult.totalPages) {
        paginationRow.push({
          text: "Next ➡️",
          callback_data: `mytasks_page_${imageResult.currentPage + 1}`
        });
      }
      
      keyboard.push(paginationRow);
    }
    
    // Add a back button in the last row - removed sorting buttons
    keyboard.push([
      { text: "🔙 Back to Main Menu", callback_data: "action_main_menu" }
    ]);
    
    // Send the image with caption and buttons
    await ctx.replyWithPhoto(
      { source: imageResult.buffer },
      {
        caption: `Your tasks (${personalTasks.length} total)`,
        reply_markup: {
          inline_keyboard: keyboard
        }
      }
    );
    
    // Delete the original message
    await ctx.deleteMessage();
    
  } catch (error) {
    logger.error("Error in mytasks action:", error);
    await ctx.reply("Sorry, there was an error generating your tasks view. Please try again.");
  }
});
// DEPRECATED: Task approval is no longer required - kept for backward compatibility
bot.action(/approve_task_creation_(\d+)/, async (ctx) => {
  try {
    // Extract task ID from the callback data
    const taskId = parseInt(ctx.match[1], 10);
    console.log(`Processing task approval for task ID: ${taskId}`);
    
    // Check if user is a manager
    const isManager = await UserModel.isManager(ctx.from.id);

    if (!isManager) {
      return await ctx.answerCbQuery("🚫 Sorry, only managers can approve tasks.");
    }

    // Get task details with employee information
    const task = await TaskModel.getTaskWithManagerInfo(taskId);
    console.log("Task details retrieved:", task);

    // Check if task was found
    if (!task) {
      return await ctx.answerCbQuery(`Task with ID ${taskId} not found.`);
    }

    if (task.status !== "pending_approval") {
      return await ctx.answerCbQuery(`Task "${task.description}" is not pending approval.`);
    }

    // Get the manager's user ID (not Telegram ID)
    const manager = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!manager) {
      return await ctx.answerCbQuery("Error: Manager record not found in database.");
    }

    // Update task status to 'pending' and store the manager ID who approved it
    await TaskModel.updateTaskStatusAndApprover(taskId, "pending", manager.id);
    console.log(`Task ${taskId} status updated to pending`);

    // Update the inline keyboard to show it's been approved
    await ctx.editMessageReplyMarkup({
      inline_keyboard: [
        [
          {
            text: "✅ Task Approved",
            callback_data: "task_already_handled"
          } 
        ]
      ]
    });

    // Send confirmation to manager
    const truncatedDescription = task.description.length > 150 ? task.description.substring(0, 147) + '...' : task.description;
    await ctx.answerCbQuery(`✅ You have approved task "${truncatedDescription}"`);

    // Enhanced employee notification logic
    console.log("Attempting to notify employee...");
    console.log("Task employee details:", {
      employee_telegram_id: task.employee_telegram_id,
      employee_name: task.employee_name,
      employee_id: task.employee_id
    });

    if (task.employee_telegram_id) {
      // Format due date properly, handle null/undefined dates
      const dueDateText = task.due_date ? new Date(task.due_date).toLocaleString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }) : 'No due date';
      
      const notificationMessage = `
✅ *Task Approved*

Your task request has been approved by ${manager.first_name || "your manager"}:

📝 *Task:* ${escapeMarkdownPreserveBreaks(cleanTaskDescription(task.description))}

📅 *Due:* ${dueDateText}

The task has been added to your pending tasks list. You can start working on it now.`;

      try {
        console.log("Sending notification to employee:", task.employee_telegram_id);
        await ctx.telegram.sendMessage(
          task.employee_telegram_id,
          notificationMessage,
          { parse_mode: "Markdown" }
        );
        console.log("Notification sent successfully");
      } catch (notifError) {
        console.error("Error sending notification:", notifError);
        await ctx.reply(
          `⚠️ Task approved, but could not notify employee (ID: ${task.employee_telegram_id}). They may have blocked the bot or not started it.`
        );
      }
    } else {
      console.log("No employee telegram_id found for notification");
      await ctx.reply(
        `⚠️ Task approved, but could not notify employee - no Telegram ID found. Please ensure the employee has started the bot.`
      );
    }
  } catch (error) {
    console.error("Error in approve task creation callback:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});

// DEPRECATED: Task approval is no longer required - kept for backward compatibility
bot.action(/reject_task_creation_(\d+)/, async (ctx) => {
  try {
    // Extract task ID from the callback data
    const taskId = parseInt(ctx.match[1], 10);
    
    // Check if user is a manager
    const isManager = await UserModel.isManager(ctx.from.id);

    if (!isManager) {
      return await ctx.answerCbQuery("🚫 Sorry, only managers can reject tasks.");
    }

    // Get task details with employee information
    const task = await TaskModel.getTaskWithManagerInfo(taskId);

    // Check if task was found
    if (!task) {
      return await ctx.answerCbQuery(`Task with ID ${taskId} not found.`);
    }

    if (task.status !== "pending_approval") {
      return await ctx.answerCbQuery(`Task "${task.description}" is not pending approval.`);
    }

    // Get the manager's user ID (not Telegram ID)
    const manager = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!manager) {
      return await ctx.answerCbQuery("Error: Manager record not found in database.");
    }

    // Update task status to 'rejected' and store the manager ID who rejected it - clear completion data so user can resubmit
    await TaskModel.updateTaskStatusAndApprover(taskId, "rejected", manager.id, null, null, null);

    // Update the inline keyboard to show it's been rejected
    await ctx.editMessageReplyMarkup({
      inline_keyboard: [
        [
          {
            text: "❌ Task Rejected",
            callback_data: "task_already_handled"
          } 
        ]
      ]
    });

    // Send confirmation to manager
    await ctx.answerCbQuery(`❌ You have rejected task "${task.description}"`);

    // Add a message below the original message confirming the rejection
    await ctx.reply(`❌ You have rejected task "${task.description}".`);

    // Notify employee
    if (task && task.employee_telegram_id) {
      // Format due date properly, handle null/undefined dates
      const dueDateText = task.due_date ? new Date(task.due_date).toLocaleString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }) : 'No due date';
      
      const notificationMessage = `
❌ *Task Rejected*

Your task request has been rejected by ${manager.first_name || "your manager"}:

📝 *Task:* ${escapeMarkdownPreserveBreaks(cleanTaskDescription(task.description))}

📅 *Due:* ${dueDateText}

Please discuss with your manager for more details or create a new task request.`;

      const success = await sendNotification(
        ctx.telegram,
        task.employee_telegram_id,
        notificationMessage
      );

      if (!success) {
        logger.warn(`Notification failed for user ${task.employee_telegram_id}`);
        await ctx.reply(
          `⚠️ Task rejected, but the employee could not be notified. They may have blocked the bot or not started it.`
        );
      }
    }
  } catch (error) {
    logger.error("Error in reject task creation callback:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});

// Handle pagination for my tasks
bot.action(/^mytasks_page_(\d+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    // Extract page number from the callback data
    const page = parseInt(ctx.match[1]);
    
    const user = await UserModel.getUserByTelegramId(ctx.from.id);
    const personalTasks = await TaskModel.getTasksByEmployee(user.id);
    
    // Import the personal task image generator
    const personalTaskImageGenerator = require('../utils/personalTaskImageGenerator');
    
    // Generate new image for the requested page - removed sorting options
    const options = {
      page,
      itemsPerPage: 30
    };
    
    const imageResult = await personalTaskImageGenerator.generatePersonalTasksImage(personalTasks, options);
    
    // Create pagination controls if needed
    const keyboard = [];
    
    // Add pagination buttons if more than one page
    if (imageResult.totalPages > 1) {
      const paginationRow = [];
      
      // Previous page button (if not on first page)
      if (imageResult.currentPage > 1) {
        paginationRow.push({
          text: "⬅️ Previous",
          callback_data: `mytasks_page_${imageResult.currentPage - 1}`
        });
      }
      
      // Page indicator
      paginationRow.push({
        text: `Page ${imageResult.currentPage}/${imageResult.totalPages}`,
        callback_data: 'noop' // No operation
      });
      
      // Next page button (if not on last page)
      if (imageResult.currentPage < imageResult.totalPages) {
        paginationRow.push({
          text: "Next ➡️",
          callback_data: `mytasks_page_${imageResult.currentPage + 1}`
        });
      }
      
      keyboard.push(paginationRow);
    }
    
    // Add a back button in the last row - removed sorting buttons
    keyboard.push([
      { text: "🔙 Back to Main Menu", callback_data: "action_main_menu" }
    ]);
    
    // Update the image with caption and buttons
    await ctx.editMessageMedia(
      {
        type: 'photo',
        media: { source: imageResult.buffer },
        caption: `Your tasks (${personalTasks.length} total)`
      },
      {
        reply_markup: {
          inline_keyboard: keyboard
        }
      }
    );
    
  } catch (error) {
    logger.error("Error in mytasks pagination:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});

// Handle sorting for my tasks
bot.action(/^mytasks_sort_(.+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    // Extract sort field from the callback data
    const sortField = ctx.match[1];
    
    // Toggle direction if sorting by the same field again
    let orderDir = 'asc';
    if (ctx.session.myTasksOrderBy === sortField) {
      orderDir = ctx.session.myTasksOrderDir === 'asc' ? 'desc' : 'asc';
    }
    
    // Store sort preference in session
    ctx.session.myTasksOrderBy = sortField;
    ctx.session.myTasksOrderDir = orderDir;
    
    const user = await UserModel.getUserByTelegramId(ctx.from.id);
    const personalTasks = await TaskModel.getTasksByEmployee(user.id);
    
    // Import the personal task image generator
    const personalTaskImageGenerator = require('../utils/personalTaskImageGenerator');
    
    // Generate new image with the requested sorting
    const options = {
      page: 1, // Reset to first page on sort change
      itemsPerPage: 30,
      orderBy: sortField,
      orderDir
    };
    
    const imageResult = await personalTaskImageGenerator.generatePersonalTasksImage(personalTasks, options);
    
    // Create pagination controls if needed
    const keyboard = [];
    
    // Add pagination buttons if more than one page
    if (imageResult.totalPages > 1) {
      const paginationRow = [];
      
      // Previous page button (if not on first page)
      if (imageResult.currentPage > 1) {
        paginationRow.push({
          text: "⬅️ Previous",
          callback_data: `mytasks_page_${imageResult.currentPage - 1}`
        });
      }
      
      // Page indicator
      paginationRow.push({
        text: `Page ${imageResult.currentPage}/${imageResult.totalPages}`,
        callback_data: 'noop' // No operation
      });
      
      // Next page button (if not on last page)
      if (imageResult.currentPage < imageResult.totalPages) {
        paginationRow.push({
          text: "Next ➡️",
          callback_data: `mytasks_page_${imageResult.currentPage + 1}`
        });
      }
      
      keyboard.push(paginationRow);
    }
    
    // Add sorting options in a row
    keyboard.push([
      { text: "Sort by Status", callback_data: "mytasks_sort_status" },
      { text: "Sort by Due Date", callback_data: "mytasks_sort_due_date" }
    ]);
    
    // Add a back button in the last row
    keyboard.push([
      { text: "🔙 Back to Main Menu", callback_data: "action_main_menu" }
    ]);
    
    // Update the image with caption and buttons
    await ctx.editMessageMedia(
      {
        type: 'photo',
        media: { source: imageResult.buffer },
        caption: `Your tasks (${personalTasks.length} total)`
      },
      {
        reply_markup: {
          inline_keyboard: keyboard
        }
      }
    );
    
  } catch (error) {
    logger.error("Error in mytasks sorting:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});

bot.action("action_complete", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    // Clean up any active scenes
    await cleanupActiveScenes(ctx);
    
    if (!ctx.session) ctx.session = {};
    ctx.session.currentAction = "action_complete";
    // Start the complete task scene
    await ctx.scene.enter("completeTaskScene");
  } catch (error) {
    logger.error("Error in complete action:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});
bot.action("action_create_task", async (ctx) => {
  console.log("✅ Global action_create_task triggered");

  try {
    if (!ctx || !ctx.from) {
      console.error("❌ Context or ctx.from is undefined.");
      return;
    }

    console.log("🔍 Answering callback query...");
    await ctx.answerCbQuery();

    console.log("🧹 Cleaning up active scenes...");
    await cleanupActiveScenes(ctx);

    console.log("🔍 Fetching user info from DB...");
    const user = await UserModel.getUserByTelegramId(ctx.from.id);
    
    if (!user) {
      console.warn("❌ User not found in DB for Telegram ID:", ctx.from.id);
      return await ctx.answerCbQuery(
        "❌ User not found. Please restart the bot with /start."
      );
    }

    console.log("👤 User found:", user);

    if (!ctx.session) {
      console.log("⚠️ ctx.session was undefined. Initializing...");
      ctx.session = {};
    }

    ctx.session.currentAction = "action_create_task";
    console.log("📌 Set currentAction in session:", ctx.session.currentAction);

    if (user.role !== UserModel.ROLES.ADMIN && user.role !== UserModel.ROLES.MANAGER && user.role !== UserModel.ROLES.TEAM_LEAD && user.role !== UserModel.ROLES.EMPLOYEE) {
      console.warn("🚫 User role not allowed to create task:", user.role);
      return await ctx.answerCbQuery(
        "🚫 Sorry, only employees and managers can create tasks."
      );
    }

    console.log("✅ Role check passed (employee or manager)");

    console.log("🚪 Attempting to enter createTaskScene...");
    await ctx.scene.enter("createTaskScene");
    console.log("🎉 Successfully entered createTaskScene!");

  } catch (error) {
    console.error("❌ Error in create task action:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});

bot.action("action_projects", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    // Clean up any active scenes
    await cleanupActiveScenes(ctx);
    
    // Check if user is manager or admin
    const isManager = await UserModel.isManager(ctx.from.id);
    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    
    if (!isManager && !isAdmin) {
      return await ctx.answerCbQuery("🚫 Sorry, only managers and admins can manage projects.");
    }
    
    // Enter the project scene
    await ctx.scene.enter("projectScene");
  } catch (error) {
    logger.error("Error in projects action:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});


bot.action("action_show_tasks", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    // Clean up any active scenes
    await cleanupActiveScenes(ctx);
    
    const isTeamLead = await UserModel.isTeamLead(ctx.from.id);

    if (!isTeamLead) {
      return await ctx.answerCbQuery(
        "🚫 Sorry, only team leads, managers, and admins can view all tasks."
      );
    }

    // Start the show tasks scene
    await ctx.scene.enter("showTasksScene");
  } catch (error) {
    logger.error("Error in show tasks action:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});
bot.action(/^approve_task_(\d+)$/, async (ctx) => {
  try {
    logger.info(`=== APPROVE TASK CALLBACK TRIGGERED ===`);
    logger.info(`Callback data: ${ctx.callbackQuery?.data}`);
    logger.info(`Match: ${JSON.stringify(ctx.match)}`);
    
    // Extract task ID from the callback data
    const taskId = parseInt(ctx.match[1], 10);
    logger.info(`Task ID from callback: ${taskId}`);
    
    // Get task details with employee information first
    const task = await TaskModel.getTaskWithManagerInfo(taskId);

    // Check if task was found
    if (!task) {
      await ctx.answerCbQuery(`Task with ID ${taskId} not found.`);
      try {
        await ctx.editMessageText("❌ This task is no longer available or has been deleted.");
      } catch (e) {
        logger.warn('Could not edit message:', e.message);
      }
      return;
    }

    // Check if user has permission to approve
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.answerCbQuery("🚫 User not found in database.");
    }

    const isManager = await UserModel.isManager(ctx.from.id);
    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    const isCreator = task.creator_user_id === currentUser.id;
    const managesAssignee = await UserModel.isManagerOf(currentUser.id, task.employee_id);

    // Debug logging
    logger.info(`Approval authorization check for task ${taskId}:`);
    logger.info(`  Current user ID: ${currentUser.id}, Telegram ID: ${ctx.from.id}`);
    logger.info(`  Task creator_user_id: ${task.creator_user_id}`);
    logger.info(`  Task employee_id: ${task.employee_id}`);
    logger.info(`  isManager: ${isManager}, isAdmin: ${isAdmin}, isCreator: ${isCreator}, managesAssignee: ${managesAssignee}`);

    // Allow approval if user is manager, admin, creator, or manages the assignee
    if (!isManager && !isAdmin && !isCreator && !managesAssignee) {
      logger.warn(`User ${currentUser.id} denied permission to approve task ${taskId}`);
      return await ctx.answerCbQuery("🚫 Sorry, you don't have permission to approve this task.");
    }

    logger.info(`User ${currentUser.id} authorized to approve task ${taskId}`);

    if (task.status !== "pending_approval") {
      await ctx.answerCbQuery(`This task has already been ${task.status === 'completed' ? 'completed' : 'processed'}.`);
      // Update the message to show current status
      const statusEmoji = task.status === 'completed' ? '✅' : 
                         task.status === 'overdue' ? '🔴' : 
                         task.status === 'in_progress' ? '🔄' : 
                         task.status === 'pending' ? '⏸️' : '📝';
      const statusText = task.status === 'completed' ? 'Completed' : 
                        task.status === 'overdue' ? 'Overdue' : 
                        task.status === 'in_progress' ? 'In Progress' : 
                        task.status === 'pending' ? 'Pending' : 
                        task.status.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
      try {
        await ctx.editMessageText(
          `${statusEmoji} *Task Already ${statusText}*\n\nThis task has already been processed and is no longer pending approval.\n\n📝 *Task:* ${escapeMarkdownPreserveBreaks(cleanTaskDescription(task.description))}`,
          { parse_mode: 'Markdown' }
        );
      } catch (e) {
        logger.warn('Could not edit message:', e.message);
      }
      return;
    }

    // Mark task as completed and store the approver ID
    // Preserve employee's completion reply and image if present on the task record
    // Fetch latest pending fields from DB (some flows may have stored them prior to approval)
    try {
      const pendingTask = await TaskModel.getTaskById(taskId);
      await TaskModel.updateTaskStatusAndApprover(
        taskId,
        "completed",
        currentUser.id,
        pendingTask?.completion_reply || null,
        pendingTask?.completion_image_path || null,
        pendingTask?.completion_image_thumbnail_path || null
      );
    } catch (e) {
      await TaskModel.updateTaskStatusAndApprover(taskId, "completed", currentUser.id);
    }

    // Update the inline keyboard to show it's been approved
    await ctx.editMessageReplyMarkup({
      inline_keyboard: [
        [
          {
            text: "✅ Completed",
            callback_data: "task_already_handled"
          } 
        ]
      ]
    });

    // Send confirmation to manager
    const truncatedDescription = task.description.length > 150 ? task.description.substring(0, 147) + '...' : task.description;
    await ctx.answerCbQuery(`✅ You have approved task "${truncatedDescription}"`);

    // Notify employee
    if (task && task.employee_telegram_id) {
      logger.info(`Employee Telegram ID found: ${task.employee_telegram_id}`);
      
      const notificationMessage = `
✅ *Task Approved and Completed*

Great job! Your task "${task.description}" has been reviewed and approved by ${ctx.from.first_name || "your manager"}.

The task is now marked as complete.`;

      logger.debug(`Sending notification message: ${notificationMessage}`);

      const success = await sendNotification(
        ctx.telegram,
        task.employee_telegram_id,
        notificationMessage
      );

      if (!success) {
        logger.warn(`Notification failed for user ${task.employee_telegram_id}`);
        await ctx.reply(
          `⚠️ Task "${task.description}" approved, but the employee could not be notified. They may have blocked the bot or not started it.`
        );
      } else {
        logger.info(`Notification sent successfully to ${task.employee_telegram_id}`);
      }
    } else {
      // Fallback logic for notifying the employee (same as in the original code)
      logger.warn(`No employee Telegram ID found for task ID ${taskId}, employee_id: ${task?.employee_id}`);
      
      if (task && task.employee_id) {
        logger.info(`Attempting to fetch employee telegram_id directly using employee_id: ${task.employee_id}`);
        
        try {
          const employee = await UserModel.getUserById(task.employee_id);
          
          if (employee && employee.telegram_id) {
            const employeeTelegramId = employee.telegram_id;
            logger.info(`Found employee Telegram ID through direct query: ${employeeTelegramId}`);
            
            const notificationMessage = `
✅ *Task Approved and Completed*

Great job! Your task "${task.description}" has been reviewed and approved by ${ctx.from.first_name || "your manager"}.

The task is now marked as complete.`;

            const success = await sendNotification(
              ctx.telegram,
              employeeTelegramId,
              notificationMessage
            );
            
            if (success) {
              logger.info(`Notification sent successfully to ${employeeTelegramId} (fallback method)`);
            } else {
              logger.warn(`Notification failed for user ${employeeTelegramId} (fallback method)`);
              await ctx.reply(
                `⚠️ Task "${task.description}" approved, but the employee could not be notified. They may have blocked the bot or not started it.`
              );
            }
          } else {
            logger.warn(`No telegram_id found for employee ID ${task.employee_id}`);
            await ctx.reply(
              `⚠️ Note: Employee for task "${task.description}" has no Telegram ID registered in the system.`
            );
          }
        } catch (err) {
          logger.error(`Error fetching employee data: ${err.message}`);
        }
      }
    }
  } catch (error) {
    logger.error("Error in approve task callback:", error);
    await ctx.answerCbQuery("Sorry, there was an error approving the task. Please try again.");
  }
});

bot.action("action_checkusers", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    await cleanupActiveScenes(ctx);

    const isManager = await UserModel.isManager(ctx.from.id);
    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    const isTeamLead = await UserModel.isTeamLead(ctx.from.id);

    if (!isManager && !isTeamLead && !isAdmin) {
      return await ctx.answerCbQuery("Sorry, only team leads, managers, and admins can use this feature.");
    }

    // 🔁 Redirect by calling the shared handler
    await handleReviewApprovals(ctx);

  } catch (error) {
    logger.error("Error in checkusers redirecting to review approvals:", error);
    await ctx.answerCbQuery("Error redirecting to review approvals.");
  }
});


async function handleReviewApprovals(ctx) {
  const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
  const isAdmin = await UserModel.isAdmin(ctx.from.id);
  const isManager = await UserModel.isManager(ctx.from.id);

  let pendingApprovals = [];
  if (isAdmin) {
    pendingApprovals = await PendingApprovalModel.getPendingApprovals(currentUser.id, 'admin');
  } else if (isManager) {
    pendingApprovals = await PendingApprovalModel.getPendingApprovals(currentUser.id, 'manager');
  }

  if (pendingApprovals.length === 0) {
    return await ctx.editMessageText("No pending approvals found.", {
      reply_markup: {
        inline_keyboard: [[{ text: "🔙 Back", callback_data: "action_manage_users" }]]
      }
    });
  }

  const roleMap = {
    0: "Admin",
    1: "Manager",
    2: "Employee"
  };

  const buttons = pendingApprovals.map(approval => {
    const roleName = roleMap[approval.role] || "Unknown Role";
    return [{
      text: `👤 ${approval.first_name} ${approval.last_name || ''} (${roleName})`,
      callback_data: `approve_user_${approval.id}`
    }];
  });

  buttons.push([{ text: "🔙 Back", callback_data: "action_manage_users" }]);

  await ctx.editMessageText("Select a user to approve or reject:", {
    reply_markup: { inline_keyboard: buttons }
  });
}


bot.action(/^approve_task_(.+)$/, async (ctx) => {
    try {
      logger.info(`=== APPROVE TASK (CREATION) CALLBACK TRIGGERED ===`);
      logger.info(`Callback data: ${ctx.callbackQuery?.data}`);
      logger.info(`Match: ${JSON.stringify(ctx.match)}`);
      logger.info(`Request ID: ${ctx.match[1]}`);
      
      await ctx.answerCbQuery();
      const requestId = ctx.match[1];
      
      // Get the pending request data
      if (!global.pendingTaskRequests || !global.pendingTaskRequests.has(requestId)) {
        await ctx.editMessageText(
          "❌ This task request is no longer valid or has already been processed.",
          {
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
        return;
      }

      const taskData = global.pendingTaskRequests.get(requestId);
      
      // Create the task
      const task = await TaskModel.createTask(
        taskData.employeeName,
        taskData.taskDescription,
        taskData.dueDate,
        taskData.employeeId  // The employee becomes the creator
      );

      // Format the date for display
      const formattedDate = taskData.dueDate ? 
        formatDate(taskData.dueDate, taskData.hasTimeComponent) : 
        "Not specified";

      // Update manager's message
      await ctx.editMessageText(
        `✅ **Task Request Approved**\n\nYou have approved the task request from ${taskData.employeeName}.\n\n📝 **Task:** ${taskData.taskDescription}\n📅 **Due:** ${formattedDate}\n\nThe task has been created and the employee has been notified.`,
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
          }
        }
      );

      // Notify the employee
      const employee = await UserModel.getUserById(taskData.employeeId);
      if (employee && employee.telegram_id) {
        const employeeNotification = `
✅ **Task Request Approved!**

Your manager has approved your task request:

📝 **Task:** ${taskData.taskDescription}
📅 **Due:** ${formattedDate}

The task has been added to your task list.
        `;

        await sendNotification(
          ctx.telegram,
          employee.telegram_id,
          employeeNotification
        );
      }

      // Clean up the pending request
      global.pendingTaskRequests.delete(requestId);

    } catch (error) {
      logger.error("Error approving task request:", error);
      await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
    }
  });
function formatDate(date, hasTimeComponent = true) {
    // Check if date is undefined or null
    if (!date) {
      return "Not specified";
    }
    
    try {
      // If there's no time component specified, only show the date
      if (!hasTimeComponent) {
        return date.toLocaleString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric'
        });
      }
      
      // Format date as "Month DD, YYYY at HH:MM AM/PM"
      return date.toLocaleString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      });
    } catch (error) {
      logger.error("Error formatting date:", error);
      return "Invalid date format";
    }
  }
  // Handler for task rejection

  // Handler for discussing task with employee
  bot.action(/^discuss_task_(.+)$/, async (ctx) => {
    try {
      await ctx.answerCbQuery();
      const requestId = ctx.match[1];
      
      // Get the pending request data
      if (!global.pendingTaskRequests || !global.pendingTaskRequests.has(requestId)) {
        await ctx.editMessageText(
          "❌ This task request is no longer valid or has already been processed.",
          {
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
        return;
      }

      const taskData = global.pendingTaskRequests.get(requestId);

      // Update manager's message
      await ctx.editMessageText(
        `💬 **Task Discussion**\n\nTask request from ${taskData.employeeName} is pending discussion.\n\n📝 **Task:** ${taskData.taskDescription}\n\nPlease discuss this task with the employee directly. You can approve or reject it later.`,
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [
              [
                { text: "✅ Approve Now", callback_data: `approve_task_${requestId}` },
                { text: "❌ Reject Now", callback_data: `reject_task_${requestId}` }
              ],
              [{ text: "Back to Main Menu", callback_data: "action_main_menu" }]
            ]
          }
        }
      );

      // Notify the employee
      const employee = await UserModel.getUserById(taskData.employeeId);
      if (employee && employee.telegram_id) {
        const employeeNotification = `
💬 **Manager wants to discuss your task request**

Your manager wants to discuss your task request with you:

📝 **Task:** ${taskData.taskDescription}

Please reach out to your manager to discuss the details.
        `;

        await sendNotification(
          ctx.telegram,
          employee.telegram_id,
          employeeNotification
        );
      }

    } catch (error) {
      logger.error("Error setting task for discussion:", error);
      await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
    }
  });


// Utility to escape MarkdownV2 special characters
function escapeMarkdownV2(text) {
  return text.replace(/([_*\[\]()~`>#+\-=|{}!\\])/g, '\\$1');
}

// Action handler
bot.action("action_invite", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    await cleanupActiveScenes(ctx);
    
    const isManager = await UserModel.isManager(ctx.from.id);
    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    if (!isManager && !isAdmin) {
      return await ctx.answerCbQuery("🚫 Sorry, only managers and admins can invite new employees.");
    }
    
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.answerCbQuery("User data not found.");
    }
    
    // Create one-time invitation code
    const inviteCode = await InvitationModel.createInvitation(currentUser.id, ROLES.EMPLOYEE);
    const botUsername = (await ctx.telegram.getMe()).username;
    const startLink = `https://t.me/${botUsername}?start=${inviteCode}`;
    
    const rawText = `📱 *Invite New Employees*

⚠️ *Important:* This link can only be used ONCE and will be deactivated after use.

To receive task notifications, employees must start the bot first.

✅ *Share this one-time link with your team member:*
${startLink}

🔔 You'll receive a notification when they register for approval.`;

    const message = escapeMarkdownV2(rawText);
    
    const backButton = [
      [{ text: "🔙 Back to User Management", callback_data: "action_manage_users" }]
    ];
    
    await ctx.editMessageText(message, {
      parse_mode: "MarkdownV2",
      reply_markup: {
        inline_keyboard: backButton
      }
    });
    
  } catch (error) {
    console.error("Error in invite action:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});






// Commented out - role management now available in web UI
// bot.action("action_role", async (ctx) => {
//   try {
//     await ctx.answerCbQuery();
//     // Clean up any active scenes
//     await cleanupActiveScenes(ctx);
//     
//     // Check if user is admin
//     const isAdmin = await UserModel.isAdmin(ctx.from.id);
//     const isManager = await UserModel.isManager(ctx.from.id);

//     if (!isAdmin && !isManager) {
//       return await ctx.answerCbQuery(
//         "🚫 Sorry, only managers and administrators can manage roles."
//       );
//     }

//     // Start the role management scene
//     await ctx.scene.enter("roleManagementScene");
//   } catch (error) {
//     logger.error("Error in role action:", error);
//     await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
//   }
// });


bot.action("action_delete_user", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    // Clean up any active scenes
    await cleanupActiveScenes(ctx);
    
    // Check if user is admin or manager
    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    const isManager = await UserModel.isManager(ctx.from.id);
    
    if (!isAdmin && !isManager) {
      return await ctx.answerCbQuery(
        "🚫 Sorry, only managers and administrators can delete users."
      );
    }

    // Enter the delete user scene
    await ctx.scene.enter("deleteUserScene");
  } catch (error) {
    logger.error("Error in delete user action:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
});
// Handler for viewing tasks pending approval
bot.action("action_view", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    // Clean up any active scenes
    await cleanupActiveScenes(ctx);
    
    // Check if user is a manager
    const isManager = await UserModel.isManager(ctx.from.id);
    
    if (!isManager) {
      return await ctx.reply("🚫 Sorry, only managers can access this menu.");
    }
    
    // Get all tasks pending approval
    const pendingTasks = await TaskModel.getTasksByStatus("pending_approval");
    
    if (!pendingTasks || pendingTasks.length === 0) {
      return await ctx.editMessageText("No tasks are currently pending approval.", {
        reply_markup: {
          inline_keyboard: [
            [{ text: "🔙 Back to Main Menu", callback_data: "action_main_menu" }]
          ]
        }
      });
    }
    
    // Create a message with all pending tasks
    let message = "📋 *Tasks Pending Approval*\n\n";
    
    // Create an inline keyboard with approve/reject buttons for each task
    const inlineKeyboard = [];
    
    // Add each task to the message and create buttons for each
    for (let i = 0; i < pendingTasks.length; i++) {
      const task = pendingTasks[i];
      
      // Add task details to message (escape special characters to prevent Markdown parsing errors)
      message += `*Task ${i+1}:* ${escapeMarkdownPreserveBreaks(task.description)}\n` +
        `*Employee:* ${escapeMarkdown(task.employee_first_name || 'Unknown')}\n` +
        `*Due Date:* ${task.due_date ? new Date(task.due_date).toLocaleDateString() : 'No due date'}\n\n`;
      
      // Add approve/reject buttons for this task
      inlineKeyboard.push([
        { text: `✅ Approve #${i+1}`, callback_data: `approve_task_${task.id}` },
        { text: `❌ Reject #${i+1}`, callback_data: `reject_task_${task.id}` }
      ]);
    }
    
    // Add back button at the end
    inlineKeyboard.push([
      { text: "🔙 Back to Main Menu", callback_data: "action_main_menu" }
    ]);
    
    // Update the message with all tasks and buttons
    await ctx.editMessageText(message, {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: inlineKeyboard
      }
    });
    
  } catch (error) {
    logger.error("Error in view tasks action:", error);
    await ctx.reply("Sorry, there was an error loading tasks. Please try again.");
  }
});



bot.action(/^reject_task_(\d+)$/, async (ctx) => {
  try {
    
    // Extract task ID from the callback data
    logger.info("=== REJECT TASK CALLBACK TRIGGERED ===");
    logger.info(`Callback data: ${ctx.callbackQuery?.data}`);
    logger.info(`Match: ${JSON.stringify(ctx.match)}`);
    // Extract task ID from the callback data
    const taskId = parseInt(ctx.match[1], 10);
    logger.info(`Task ID from callback: ${taskId}`);
    
    // Initialize session if it doesn't exist
    ctx.session = ctx.session || {};
    console.log("Current session before update:", JSON.stringify(ctx.session, null, 2));
    
    // Store the task ID in the user's session
    ctx.session.rejectTaskId = taskId;
    console.log("Updated session:", JSON.stringify(ctx.session, null, 2));
    
    // Get task details first
    const task = await TaskModel.getTaskById(taskId);
    
    if (!task) {
      await ctx.answerCbQuery(`Task with ID ${taskId} not found.`);
      try {
        await ctx.editMessageText("❌ This task is no longer available or has been deleted.");
      } catch (e) {
        logger.warn('Could not edit message:', e.message);
      }
      return;
    }

    // Check if user has permission to reject
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!currentUser) {
      return await ctx.answerCbQuery("🚫 User not found in database.");
    }

    const isManager = await UserModel.isManager(ctx.from.id);
    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    const isCreator = task.creator_user_id === currentUser.id;
    const managesAssignee = await UserModel.isManagerOf(currentUser.id, task.employee_id);

    // Debug logging
    logger.info(`Rejection authorization check for task ${taskId}:`);
    logger.info(`  Current user ID: ${currentUser.id}, Telegram ID: ${ctx.from.id}`);
    logger.info(`  Task creator_user_id: ${task.creator_user_id}`);
    logger.info(`  Task employee_id: ${task.employee_id}`);
    logger.info(`  isManager: ${isManager}, isAdmin: ${isAdmin}, isCreator: ${isCreator}, managesAssignee: ${managesAssignee}`);

    // Allow rejection if user is manager, admin, creator, or manages the assignee
    if (!isManager && !isAdmin && !isCreator && !managesAssignee) {
      logger.warn(`User ${currentUser.id} denied permission to reject task ${taskId}`);
      return await ctx.answerCbQuery("🚫 Sorry, you don't have permission to reject this task.");
    }

    logger.info(`User ${currentUser.id} authorized to reject task ${taskId}`);
    
    // Check if task status is pending_approval
    if (task.status !== "pending_approval") {
      await ctx.answerCbQuery(`This task has already been ${task.status === 'completed' ? 'completed' : 'processed'}.`);
      // Update the message to show current status
      const statusEmoji = task.status === 'completed' ? '✅' : 
                         task.status === 'overdue' ? '🔴' : 
                         task.status === 'in_progress' ? '🔄' : 
                         task.status === 'pending' ? '⏸️' : '📝';
      const statusText = task.status === 'completed' ? 'Completed' : 
                        task.status === 'overdue' ? 'Overdue' : 
                        task.status === 'in_progress' ? 'In Progress' : 
                        task.status === 'pending' ? 'Pending' : 
                        task.status.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
      try {
        await ctx.editMessageText(
          `${statusEmoji} *Task Already ${statusText}*\n\nThis task has already been processed and is no longer pending approval.\n\n📝 *Task:* ${escapeMarkdownPreserveBreaks(cleanTaskDescription(task.description))}`,
          { parse_mode: 'Markdown' }
        );
      } catch (e) {
        logger.warn('Could not edit message:', e.message);
      }
      return;
    }

    // Update the message to indicate the task is being rejected
    await ctx.editMessageReplyMarkup({
      inline_keyboard: [
        [
          {
            text: "❌ Rejection in progress...",
            callback_data: "task_being_rejected"
          }
        ]
      ]
    });

    // Store the task ID in the user's session
    ctx.session = ctx.session || {};
    ctx.session.rejectTaskId = taskId;
    
    // Ask for rejection reason with force reply
    await ctx.reply(
      `Please provide a reason for rejecting task "${task.description}". Reply with your reason.`,
      { reply_markup: { force_reply: true } }
    );
    
    // Answer the callback query
    await ctx.answerCbQuery("Please provide a rejection reason in your next message");
    
  } catch (error) {
    logger.error("Error in reject task callback:", error);
    await ctx.answerCbQuery("Sorry, there was an error processing your request. Please try again.");
  }
});
// New action to review pending approvals
bot.action("action_review_approvals", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    await handleReviewApprovals(ctx);
  } catch (error) {
    logger.error("Error in review approvals:", error);
    await ctx.answerCbQuery("Error loading approvals.");
  }
});

 bot.action(/^reject_task_(.+)$/, async (ctx) => {
    try {
      await ctx.answerCbQuery();
      const requestId = ctx.match[1];
      
      // Get the pending request data
      if (!global.pendingTaskRequests || !global.pendingTaskRequests.has(requestId)) {
        await ctx.editMessageText(
          "❌ This task request is no longer valid or has already been processed.",
          {
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
        return;
      }

      const taskData = global.pendingTaskRequests.get(requestId);

      // Update manager's message
      await ctx.editMessageText(
        `❌ **Task Request Rejected**\n\nYou have rejected the task request from ${taskData.employeeName}.\n\n📝 **Task:** ${taskData.taskDescription}\n\nThe employee has been notified of the rejection.`,
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
          }
        }
      );

      // Notify the employee
      const employee = await UserModel.getUserById(taskData.employeeId);
      if (employee && employee.telegram_id) {
        const employeeNotification = `
❌ **Task Request Rejected**

Your manager has rejected your task request:

📝 **Task:** ${taskData.taskDescription}

You can create a new task request or discuss with your manager for more details.
        `;

        await sendNotification(
          ctx.telegram,
          employee.telegram_id,
          employeeNotification
        );
      }

      // Clean up the pending request
      global.pendingTaskRequests.delete(requestId);

    } catch (error) {
      logger.error("Error rejecting task request:", error);
      await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
    }
  });

// Handle individual approval review
bot.action(/^approve_user_(\d+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    const approvalId = parseInt(ctx.match[1]);
    const approval = await PendingApprovalModel.getApprovalById(approvalId);
    
    if (!approval) {
      return await ctx.answerCbQuery("Approval not found.");
    }

    // Role mapping
    const roleMap = {
      0: "Admin",
      1: "Manager",
      2: "Employee"
    };

    const roleName = roleMap[approval.role] || "Unknown Role";

    const message = `👤 *User Approval Request*\n\n` +
                   `Name: ${approval.first_name} ${approval.last_name || ''}\n` +
                   `Role: ${roleName}\n` +
                   `Requested: ${new Date(approval.created_at).toLocaleDateString()}\n\n` +
                   `What would you like to do?`;

    const buttons = [
      [
        { text: "✅ Approve", callback_data: `final_approve_${approvalId}` },
        { text: "❌ Reject", callback_data: `final_reject_${approvalId}` }
      ],
      [{ text: "🔙 Back", callback_data: "action_review_approvals" }]
    ];

    await ctx.editMessageText(message, {
      parse_mode: "Markdown",
      reply_markup: { inline_keyboard: buttons }
    });

  } catch (error) {
    logger.error("Error in approve user:", error);
    await ctx.answerCbQuery("Error loading user details.");
  }
});


bot.action(/^final_(approve|reject)_(\d+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    const action = ctx.match[1]; // 'approve' or 'reject'
    const approvalId = parseInt(ctx.match[2]);
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    
    const approval = await PendingApprovalModel.getApprovalById(approvalId);
    if (!approval) {
      return await ctx.answerCbQuery("Approval not found.");
    }

    // Update approval status
    await PendingApprovalModel.updateApprovalStatus(approvalId, action === 'approve' ? 'approved' : 'rejected', currentUser.id);
    
    if (action === 'approve') {
      // Update user status to active
      await UserModel.updateUserStatus(approval.user_id, 'active');
      // If display name not set during pending phase, ask now once
      const approvedUser = await UserModel.findById(approval.user_id);
      if (!approvedUser?.first_name || approvedUser.first_name.trim().length < 2) {
        await ctx.telegram.sendMessage(approval.telegram_id,
          `You're approved! Before you start, please reply with your real name (first and last) as you'd like it to appear.`
        );
      }
      
      // Notify the user
      await ctx.telegram.sendMessage(approval.telegram_id, 
        `You have been successfully registered. You can start using the bot now.`
      );
      
      await ctx.editMessageText(`✅ User ${approval.first_name} has been approved successfully!`, {
        reply_markup: {
          inline_keyboard: [[{ text: "🔙 Back to Approvals", callback_data: "action_review_approvals" }]]
        }
      });
    } else {
      // Notify the user about rejection
      await ctx.telegram.sendMessage(approval.telegram_id,
        `❌ Sorry, your registration request has been rejected. Please contact your administrator for more information.`
      );
      
      await ctx.editMessageText(`❌ User ${approval.first_name} has been rejected.`, {
        reply_markup: {
          inline_keyboard: [[{ text: "🔙 Back to Approvals", callback_data: "action_review_approvals" }]]
        }
      });
    }

  } catch (error) {
    logger.error("Error in final approval:", error);
    await ctx.answerCbQuery("Error processing approval.");
  }
});
bot.action("action_review_approvals", async (ctx) => {
  try {
    await ctx.answerCbQuery();
    
    const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);
    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    const isManager = await UserModel.isManager(ctx.from.id);
    
    let pendingApprovals = [];
    if (isAdmin) {
      pendingApprovals = await PendingApprovalModel.getPendingApprovals(currentUser.id, 'admin');
    } else if (isManager) {
      pendingApprovals = await PendingApprovalModel.getPendingApprovals(currentUser.id, 'manager');
    }

    if (pendingApprovals.length === 0) {
      return await ctx.editMessageText("No pending approvals found.", {
        reply_markup: {
          inline_keyboard: [[{ text: "🔙 Back", callback_data: "action_checkusers" }]]
        }
      });
    }

    const buttons = pendingApprovals.map(approval => [
      { 
        text: `👤 ${approval.first_name} ${approval.last_name || ''} (${approval.role})`, 
        callback_data: `approve_user_${approval.id}` 
      }
    ]);
    
    buttons.push([{ text: "🔙 Back", callback_data: "action_checkusers" }]);

    await ctx.editMessageText("Select a user to approve or reject:", {
      reply_markup: { inline_keyboard: buttons }
    });

  } catch (error) {
    logger.error("Error in review approvals:", error);
    await ctx.answerCbQuery("Error loading approvals.");
  }
});

async function processTaskRejection(ctx, taskId, reason) {
  console.log(`Starting processTaskRejection for task ${taskId}`);
  try {
    // Get task details
    console.log("Fetching task details");
    const task = await TaskModel.getTaskById(taskId);
    
    if (!task) {
      console.log(`Task with ID ${taskId} not found`);
      return await ctx.reply(`Task with ID ${taskId} not found.`);
    }
    
    console.log("Task found:", JSON.stringify(task, null, 2));
    
    // Get employee details
    console.log("Fetching employee details");
    const employee = await UserModel.findById(task.employee_id);
    console.log("Employee found:", employee ? "yes" : "no");

    // Get manager details
    console.log("Fetching manager details");
    const manager = await UserModel.getUserByTelegramId(ctx.from.id);
    console.log("Manager found:", manager ? "yes" : "no");
    
    // Update task status back to pending
    console.log("Updating task status to pending");
    const statusUpdateResult = await TaskModel.updateTaskStatus(taskId, "pending");
    console.log("Status update result:", statusUpdateResult);

    // Notify employee about rejection
    if (employee && employee.telegram_id) {
      console.log(`Sending notification to employee ${employee.telegram_id}`);
      const rejectionMessage = `
❌ *Task Completion Rejected*

📝 *Task:* ${escapeMarkdownPreserveBreaks(cleanTaskDescription(task.description))}
❌ *Rejected by:* ${manager?.first_name || manager?.username || "Manager"}
Reason: ${reason}

Your task has been returned to "pending" status. Please address the feedback and resubmit when ready.
      `;

      await sendNotification(
        ctx.telegram,
        employee.telegram_id,
        rejectionMessage
      );
      console.log("Employee notification sent");
    } else {
      console.log("Could not notify employee - missing information");
    }

    // Confirmation to manager
    console.log("Sending confirmation to manager");
    await ctx.reply(
      `✅ Task "${task.description}" has been rejected. Employee has been notified.`
    );
    console.log("Confirmation sent to manager");
  } catch (error) {
    console.error("Error processing task rejection:", error);
    await ctx.reply(
      "Sorry, there was an error rejecting the task. Please try again."
    );
  }
}

  // Handle task completion approval from Telegram - using simple regex without anchors
  logger.info(`!!! REGISTERING main approve_completion handler`);
  bot.action(/approve_completion_(\d+)/, async (ctx) => {
    try {
      logger.info(`=== APPROVE COMPLETION HANDLER TRIGGERED ===`);
      logger.info(`Callback data: ${ctx.callbackQuery?.data}`);
      logger.info(`Task ID: ${ctx.match[1]}`);
      logger.info(`User: ${ctx.from.id} (${ctx.from.first_name || 'Unknown'})`);
      
      await ctx.answerCbQuery();
      const taskId = ctx.match[1];
      
      // Get the task data
      const task = await TaskModel.getTaskById(taskId);
      logger.info(`Task retrieved: ${task ? 'Yes' : 'No'}`);
      if (task) {
        logger.info(`Task status: ${task.status}, creator_user_id: ${task.creator_user_id}, employee_id: ${task.employee_id}`);
      }
      
      if (!task) {
        await ctx.editMessageText(
          "❌ This task is no longer valid or has already been processed.",
          {
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
        return;
      }

      if (task.status !== 'pending_approval') {
        await ctx.editMessageText(
          "❌ This task has already been processed or is no longer pending approval.",
          {
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
        return;
      }

      // Get the user who clicked the button
      const actor = await UserModel.getUserByTelegramId(ctx.from.id);
      if (!actor) {
        await ctx.answerCbQuery("❌ You are not authorised to approve this task.", { show_alert: true });
        return;
      }

      const isAdmin = actor.role === UserModel.ROLES.ADMIN;
      const isManager = actor.role === UserModel.ROLES.MANAGER;
      const isCreator = task.creator_user_id === actor.id;
      const managesAssignee = await UserModel.isManagerOf(actor.id, task.employee_id);

      logger.info(`Authorization check for completion approval:`);
      logger.info(`  Actor ID: ${actor.id}, Role: ${actor.role}`);
      logger.info(`  isAdmin: ${isAdmin}, isManager: ${isManager}, isCreator: ${isCreator}, managesAssignee: ${managesAssignee}`);
      logger.info(`  Task creator_user_id: ${task.creator_user_id}, Actor ID: ${actor.id}, Match: ${task.creator_user_id === actor.id}`);

      if (!isCreator && !isAdmin && !isManager && !managesAssignee) {
        logger.warn(`Authorization FAILED for user ${actor.id} to approve task ${taskId}`);
        await ctx.answerCbQuery("❌ You are not authorised to approve this task.", { show_alert: true });
        return;
      }

      logger.info(`Authorization PASSED for user ${actor.id} to approve task ${taskId}`);

      // Update task to completed status
      await TaskModel.updateTaskStatusAndApprover(
        taskId, 
        'completed', 
        actor.id, 
        task.completion_reply, 
        task.completion_image_path, 
        task.completion_image_thumbnail_path
      );

      // Log activity
      try {
        const RecentActivityModel = require("../models/recentActivityModel");
        const userName = actor.first_name || actor.username || 'User';
        await RecentActivityModel.logActivity(
          actor.id,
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
          const actorName = escapeMarkdown(actor.first_name || actor.username);
          const message = `✅ *Task Completion Approved*

📝 *Task:* ${escapeMarkdownPreserveBreaks(cleanTaskDescription(task.description))}
✅ *Approved by:* ${actorName}
📌 *Status:* Completed

Great work! Your task has been approved and marked as completed.`;

          await ctx.telegram.sendMessage(employee.telegram_id, message, { parse_mode: 'Markdown' });
        }
      } catch (notificationError) {
        logger.error('Failed to notify employee about completion approval:', notificationError);
      }

      // Update the manager's message
      const employeeName = escapeMarkdown(task.employee_name || 'Employee');
      const completionReply = escapeMarkdown(task.completion_reply);
      await ctx.editMessageText(
        `✅ **Task Completion Approved**\n\nYou have approved the task completion from ${employeeName}.\n\n📝 **Task:** ${escapeMarkdownPreserveBreaks(task.description)}\n\n💬 **Employee Reply:** ${completionReply}\n\nThe employee has been notified of the approval.`,
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
          }
        }
      );

    } catch (error) {
      logger.error('Error approving task completion:', error);
      await ctx.answerCbQuery("❌ Error approving task completion. Please try again.", { show_alert: true });
    }
  });

  // Handle task completion rejection from Telegram - using simple regex without anchors
  logger.info(`!!! REGISTERING main reject_completion handler`);
  bot.action(/reject_completion_(\d+)/, async (ctx) => {
    try {
      logger.info(`=== REJECT COMPLETION HANDLER TRIGGERED ===`);
      logger.info(`Callback data: ${ctx.callbackQuery?.data}`);
      logger.info(`Task ID: ${ctx.match[1]}`);
      logger.info(`User: ${ctx.from.id} (${ctx.from.first_name || 'Unknown'})`);
      
      await ctx.answerCbQuery();
      const taskId = ctx.match[1];
      
      // Get the task data
      const task = await TaskModel.getTaskById(taskId);
      logger.info(`Task retrieved: ${task ? 'Yes' : 'No'}`);
      if (task) {
        logger.info(`Task status: ${task.status}, creator_user_id: ${task.creator_user_id}, employee_id: ${task.employee_id}`);
      }
      
      if (!task) {
        await ctx.editMessageText(
          "❌ This task is no longer valid or has already been processed.",
          {
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
        return;
      }

      if (task.status !== 'pending_approval') {
        await ctx.editMessageText(
          "❌ This task has already been processed or is no longer pending approval.",
          {
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
        return;
      }

      // Get the manager who clicked the button
      const actor = await UserModel.getUserByTelegramId(ctx.from.id);
      if (!actor) {
        await ctx.answerCbQuery("❌ You are not authorised to reject this task.", { show_alert: true });
        return;
      }

      const isAdmin = actor.role === UserModel.ROLES.ADMIN;
      const isManager = actor.role === UserModel.ROLES.MANAGER;
      const isCreator = task.creator_user_id === actor.id;
      const managesAssignee = await UserModel.isManagerOf(actor.id, task.employee_id);

      logger.info(`Authorization check for completion rejection:`);
      logger.info(`  Actor ID: ${actor.id}, Role: ${actor.role}`);
      logger.info(`  isAdmin: ${isAdmin}, isManager: ${isManager}, isCreator: ${isCreator}, managesAssignee: ${managesAssignee}`);
      logger.info(`  Task creator_user_id: ${task.creator_user_id}, Actor ID: ${actor.id}, Match: ${task.creator_user_id === actor.id}`);

      if (!isCreator && !isAdmin && !isManager && !managesAssignee) {
        logger.warn(`Authorization FAILED for user ${actor.id} to reject task ${taskId}`);
        await ctx.answerCbQuery("❌ You are not authorised to reject this task.", { show_alert: true });
        return;
      }

      logger.info(`Authorization PASSED for user ${actor.id} to reject task ${taskId}`);

      // Update task back to pending status (rejected)
      await TaskModel.updateTaskStatusAndApprover(
        taskId, 
        'rejected', 
        actor.id, 
        task.completion_reply, 
        task.completion_image_path, 
        task.completion_image_thumbnail_path
      );

      // Log activity
      try {
        const RecentActivityModel = require("../models/recentActivityModel");
        const userName = actor.first_name || actor.username || 'User';
        await RecentActivityModel.logActivity(
          actor.id,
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
          
          const actorName = escapeMarkdown(actor.first_name || actor.username);
          const message = `❌ *Task Completion Needs Changes*

📝 *Task:* ${escapeMarkdownPreserveBreaks(cleanTaskDescription(task.description))}
❌ *Rejected by:* ${actorName}
📌 *Status:* ${taskStatus} (needs revision)

Please review your completion and resubmit for approval.`;

          await ctx.telegram.sendMessage(employee.telegram_id, message, { parse_mode: 'Markdown' });
        }
      } catch (notificationError) {
        logger.error('Failed to notify employee about completion rejection:', notificationError);
      }

      // Update the manager's message
      const employeeName = escapeMarkdown(task.employee_name || 'Employee');
      const completionReply = escapeMarkdown(task.completion_reply);
      await ctx.editMessageText(
        `❌ **Task Completion Rejected**\n\nYou have rejected the task completion from ${employeeName}.\n\n📝 **Task:** ${escapeMarkdownPreserveBreaks(task.description)}\n\n💬 **Employee Reply:** ${completionReply}\n\nThe employee has been notified and can resubmit for approval.`,
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
          }
        }
      );

    } catch (error) {
      logger.error('Error rejecting task completion:', error);
      await ctx.answerCbQuery("❌ Error rejecting task completion. Please try again.", { show_alert: true });
    }
  });
}

// Database models for invitation links and pending approvals
class InvitationModel {
  static generateUniqueCode() {
    return (
      Math.random().toString(36).substring(2, 10) +
      Math.random().toString(36).substring(2, 10)
    );
  }

  static async createInvitation(inviterId, role, expiresAt = null) {
    const inviteCode = this.generateUniqueCode();
    const query = `
      INSERT INTO invitations (invite_code, inviter_id, role, expires_at, is_used, created_at)
      VALUES (?, ?, ?, ?, false, NOW())
    `;
    await db.query(query, [inviteCode, inviterId, role, expiresAt]);
    return inviteCode;
  }

  static async getInvitation(inviteCode) {
    const query = `
      SELECT * FROM invitations 
      WHERE invite_code = ? AND is_used = false 
      AND (expires_at IS NULL OR expires_at > NOW())
    `;
    const results = await db.query(query, [inviteCode]);
    return results[0] || null;
  }

  static async markInvitationAsUsed(inviteCode) {
    const query = `
      UPDATE invitations 
      SET is_used = true, used_at = NOW() 
      WHERE invite_code = ?
    `;
    await db.query(query, [inviteCode]);
  }
}

class PendingApprovalModel {
  static async createPendingApproval(userId, role, inviterId, approverType, approverId) {
  const sql = `
    INSERT INTO pending_approvals (user_id, role, inviter_id, approver_type, approver_id, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'pending', CURRENT_TIMESTAMP)
  `;
  const result = await query(sql, [userId, role, inviterId, approverType, approverId]);
  return result.insertId; // No destructuring here
}

  static async getPendingApprovals(approverId, approverType) {
  const sql = `
    SELECT pa.*, u.first_name, u.last_name, u.username, u.telegram_id
    FROM pending_approvals pa
    JOIN users u ON pa.user_id = u.id
    WHERE pa.approver_id = ? AND pa.approver_type = ? AND pa.status = 'pending'
    ORDER BY pa.created_at DESC
  `;
  const results = await query(sql, [approverId, approverType]);
  return results;
}

    static async updateApprovalStatus(approvalId, status, approverId) {
  const sql = `
    UPDATE pending_approvals 
    SET status = ?, approved_by = ?, approved_at = NOW()
    WHERE id = ?
  `;
  await query(sql, [status, approverId, approvalId]);
}

  static async getApprovalById(approvalId) {
  const sql = `
    SELECT pa.*, u.first_name, u.last_name, u.username, u.telegram_id
    FROM pending_approvals pa
    JOIN users u ON pa.user_id = u.id
    WHERE pa.id = ?
  `;
  const results = await query(sql, [approvalId]);
  return results.length ? results[0] : null;
}
}

module.exports = {
  registerCommands,
};

