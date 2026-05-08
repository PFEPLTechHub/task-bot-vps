// src/scenes/roleManagementScene.js
const { Scenes } = require("telegraf");
const UserModel = require("../models/userModel");
const logger = require("../utils/logger");
const { query } = require("../database/db");

// Helper function to safely edit message text
async function safeEditMessage(ctx, chatId, messageId, text, options = {}) {
  try {
    await ctx.telegram.editMessageText(chatId, messageId, null, text, options);
  } catch (error) {
    // If message is not modified, just ignore the error
    if (error.description && error.description.includes('message is not modified')) {
      logger.debug('Message not modified, ignoring error');
      return;
    }
    // If message to edit not found, send a new message
    if (error.description && error.description.includes('message to edit not found')) {
      logger.debug('Message to edit not found, sending new message');
      const sentMsg = await ctx.reply(text, options);
      // Update session with new message info
      if (ctx.session) {
        ctx.session.originalMessage = {
          chat_id: sentMsg.chat.id,
          message_id: sentMsg.message_id
        };
      }
      return;
    }
    // Re-throw other errors
    throw error;
  }
}

// Commented out - role management now available in web UI
// The entire roleManagementScene is commented out below
/*
function roleManagementScene() {
  const scene = new Scenes.WizardScene(
    "roleManagementScene",
    // Step 0: Show role management options
    async (ctx) => {
      try {
        // Save original message context for future edits
        if (ctx.callbackQuery) {
          ctx.session.originalMessage = {
            chat_id: ctx.callbackQuery.message.chat.id,
            message_id: ctx.callbackQuery.message.message_id
          };
        }

        // Check if user is admin
        const isAdmin = await UserModel.isAdmin(ctx.from.id);
        const isManager = await UserModel.isManager(ctx.from.id);
        if (!isAdmin && !isManager) {
          const message = "🚫 Sorry, only administrators can manage roles.";
          
          if (ctx.session.originalMessage) {
            await safeEditMessage(
              ctx,
              ctx.session.originalMessage.chat_id,
              ctx.session.originalMessage.message_id,
              message,
              {
                parse_mode: "Markdown",
                reply_markup: {
                  inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
                }
              }
            );
          } else {
            const sentMsg = await ctx.reply(message, {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
              }
            });
            
            // Save the sent message for future editing
            ctx.session.originalMessage = {
              chat_id: sentMsg.chat.id,
              message_id: sentMsg.message_id
            };
          }
          
          return await ctx.scene.leave();
        }

        const message = "👥 *Role Management Panel*\n\nPlease select an option:";
        const inlineKeyboard = {
          inline_keyboard: [
            [{ text: "View All Users", callback_data: "view_all_users" }],
            [{ text: "Change User Role", callback_data: "change_user_role" }],
            [{ text: "Back to User Management", callback_data: "action_manage_users" }]
          ]
        };
        
        // Edit message if we have an original message, otherwise send new one
        if (ctx.session.originalMessage) {
          await safeEditMessage(
            ctx,
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            message,
            {
              parse_mode: "Markdown",
              reply_markup: inlineKeyboard
            }
          );
        } else {
          const sentMsg = await ctx.reply(message, {
            parse_mode: "Markdown",
            reply_markup: inlineKeyboard
          });
          
          // Save the sent message for future editing
          ctx.session.originalMessage = {
            chat_id: sentMsg.chat.id,
            message_id: sentMsg.message_id
          };
        }
        
        return ctx.wizard.next();
      } catch (error) {
        logger.error("Error in role management scene (step 0):", error);
        
        const errorMessage = "Sorry, there was an error. Please try again.";
        
        if (ctx.session.originalMessage) {
          await safeEditMessage(
            ctx,
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            errorMessage,
            { 
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
              }
            }
          );
        } else {
          await ctx.reply(errorMessage, {
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          });
        }
        
        return await ctx.scene.leave();
      }
    },
    // ... rest of scene steps would be here
  );

  return scene;
}
*/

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

async function handleManageUsers(ctx) {
  try {
    await ctx.answerCbQuery();
    await cleanupActiveScenes(ctx);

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
      buttons.splice(2, 0, [{ text: "👨‍💼 Invite Manager", callback_data: "action_invite_manager" }]);
      buttons.splice(4, 0, [{ text: "❌ Delete User", callback_data: "action_delete_user" }]);
    }

    await ctx.editMessageText("👥 *User Management*\n\nPlease select an option:", {
      parse_mode: "Markdown",
      reply_markup: { inline_keyboard: buttons }
    });

  } catch (error) {
    logger.error("Error in manage users action:", error);
    await ctx.answerCbQuery("Sorry, there was an error. Please try again.");
  }
}

async function showMainMenu(ctx, user = null) {
  if (!user) {
    user = await UserModel.getUserByTelegramId(ctx.from.id);
    if (!user) {
      return await ctx.reply("You need to register first. Use /start to register.");
    }
  }

  const isTeamLead = await UserModel.isTeamLead(ctx.from.id);
  const isManager = await UserModel.isManager(ctx.from.id);
  const isAdmin = await UserModel.isAdmin(ctx.from.id);
  const buttons = [];

  if (isTeamLead) {
    buttons.push([{ text: "➕ Create Task", callback_data: "action_create_task" }]);
  }
  buttons.push([{ text: "✅ Complete a Task", callback_data: "action_complete" }]);
  buttons.push([{ text: "📋 My Tasks", callback_data: "action_mytasks" }]);
  // if (isTeamLead) {
  //   buttons.push([{ text: "👁️ Show All Tasks", callback_data: "action_show_tasks" }]);
  // }
  // HIDDEN: Generate Reports, Approve/Reject, Manage Users buttons
  // buttons.push([{ text: "📊 Generate Reports", callback_data: "action_view_images" }]);
  // if (isManager) {
  //   buttons.push([{ text: "✅ Approve / ❌ Reject Tasks", callback_data: "action_view" }]);
  // }
  // if (isManager || isAdmin) {
  //   buttons.push([{ text: "👥 Manage Users", callback_data: "action_manage_users" }]);
  // }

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

// Export utility functions that are still used
module.exports = {
  cleanupActiveScenes,
  handleManageUsers,
  showMainMenu
};