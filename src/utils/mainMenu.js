// src/utils/mainMenu.js
// Centralized main menu utility to ensure consistent menu across all bot interactions

const UserModel = require('../models/userModel');
const logger = require('./logger');
const config = require('../../config');

/**
 * Show the main menu with consistent buttons based on user role
 * @param {Context} ctx - Telegraf context
 * @param {Object} user - User object (optional, will be fetched if not provided)
 */
async function showMainMenu(ctx, user = null) {
  try {
    if (!user) {
      user = await UserModel.getUserByTelegramId(ctx.from.id);
      if (!user) {
        return await ctx.reply("You need to register first. Use /start to register.");
      }
    }

    const isManager = await UserModel.isManager(ctx.from.id);
    const isAdmin = await UserModel.isAdmin(ctx.from.id);
    const buttons = [];

    // External web app button URL
    const tgId = ctx.from?.id;
    const viewUrl = `${config.publicBaseUrl}/index.html?tg_id=${tgId}`;
    
    // Common buttons for all users
    buttons.push([{ text: "➕ Create Task", callback_data: "action_create_task" }]);
    buttons.push([{ text: "✅ Complete a Task", callback_data: "action_complete" }]);
    buttons.push([{ text: "📋 My Tasks", callback_data: "action_mytasks" }]);
    
    // Manager and Admin buttons
    if (isAdmin || isManager) {
      buttons.push([{ text: "📊 Generate Reports", callback_data: "action_view_images" }]);
    }
    
    if (isManager) {
      buttons.push([{ text: "✅ Approve / ❌ Reject Tasks", callback_data: "action_view" }]);
    }
    
    if (isManager || isAdmin) {
      buttons.push([{ text: "👥 Manage Users", callback_data: "action_manage_users" }]);
      buttons.push([{ text: "📦 Bulk Upload", callback_data: "action_bulk_upload" }]);
    }

    // View Tasks button for all users
    buttons.push([{ text: "🌐 View Tasks", url: viewUrl }]);

    const message = `Hello ${user.first_name || "there"}! What would you like to do?`;

    // Try to edit message if it's a callback, otherwise send new message
    if (ctx.callbackQuery) {
      try {
        await ctx.editMessageText(message, {
          reply_markup: {
            inline_keyboard: buttons
          }
        });
      } catch (err) {
        // If edit fails (message is too old or deleted), send new message
        logger.warn("Failed to edit message, sending new one:", err.message);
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
  } catch (err) {
    logger.error("Failed to show main menu:", err);
    await ctx.reply("Error displaying main menu. Please try /start again.");
  }
}

module.exports = {
  showMainMenu
};

