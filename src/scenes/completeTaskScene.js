const { Scenes } = require("telegraf");
const UserModel = require("../models/userModel");
const TaskModel = require("../models/taskModel");
const logger = require("../utils/logger");
const imageProcessor = require("../utils/imageProcessor");

// Escape Markdown special characters for Telegram parse_mode: 'Markdown'
function escapeMarkdown(text) {
  if (!text) return '';
  return String(text).replace(/[\\_*`\[\]()~>#+=|{}!\-]/g, '\\$&');
}

// Escape Markdown special characters while preserving line breaks
function escapeMarkdownPreserveBreaks(text) {
  if (!text) return '';
  return String(text).replace(/[\\_*`\[\]()~>#+=|{}!\-]/g, '\\$&');
}

function completeTaskScene() {
  // Create the scene with proper callback handling
  const scene = new Scenes.WizardScene(
    "completeTaskScene",
    // Step 1: Display tasks with inline buttons
    async (ctx) => {
      try {
        // Initialize scene state to prevent issues
        ctx.scene.state.waitingForReply = false;
        ctx.scene.state.completionReply = null;
        ctx.scene.state.waitingForImage = false;
        ctx.scene.state.completionImagePath = null;
        ctx.scene.state.completionImageThumb = null;
        
        // Save original message context for future edits
        if (ctx.callbackQuery) {
          ctx.session.originalMessage = {
            chat_id: ctx.callbackQuery.message.chat.id,
            message_id: ctx.callbackQuery.message.message_id
          };
        }
        
        // Get current user
        const user = await UserModel.getUserByTelegramId(ctx.from.id);

        if (!user) {
          // Use original message if available
          if (ctx.session.originalMessage) {
            await ctx.telegram.editMessageText(
              ctx.session.originalMessage.chat_id,
              ctx.session.originalMessage.message_id,
              null,
              "Error: User not found. Please restart the bot with /start.",
              { parse_mode: "Markdown" }
            );
          } else {
            await ctx.reply("Error: User not found. Please restart the bot with /start.");
          }
          return await ctx.scene.leave();
        }

        // Get user's tasks
        const tasks = await TaskModel.getTasksByEmployee(user.id);

        // Filter only pending, in_progress and overdue tasks
        const pendingTasks = tasks.filter(
          (task) => task.status === "pending" || task.status === "in_progress" || task.status === "overdue"
        );

        if (pendingTasks.length === 0) {
          const message = "You have no pending or in progress tasks to complete.";
          
          // Edit original message if available, otherwise send new one
          if (ctx.session.originalMessage) {
            await ctx.telegram.editMessageText(
              ctx.session.originalMessage.chat_id,
              ctx.session.originalMessage.message_id,
              null,
              message,
              { 
                parse_mode: "Markdown",
                reply_markup: {
                  inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
                }
              }
            );
          } else {
            await ctx.reply(message, {
              reply_markup: {
                inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
              }
            });
          }
          return await ctx.scene.leave();
        }

        // Store user info in scene state
        ctx.scene.state.employeeId = user.id;
        ctx.scene.state.employeeName = user.first_name || user.username;
        
        // Create a single message with keyboard for all tasks
        const taskButtons = pendingTasks.map(task => {
          const dueDate = new Date(task.due_date);
          const formattedDate = dueDate.toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
          
          // Add project indicator if task belongs to a project
          const projectIndicator = task.project_id ? "🏗️ " : "";
          const buttonText = `${projectIndicator}${task.description} (Due: ${formattedDate})`;
          
          return [{
            text: buttonText,
            callback_data: `complete_task_${task.id}`
          }];
        });
        
        // Add cancel button at the bottom
        taskButtons.push([{
          text: "Cancel",
          callback_data: "cancel_completion"
        }]);
        
        const message = "Select a task to mark as complete:";
        
        // Edit message if we have an original message, otherwise send new one
        if (ctx.session.originalMessage) {
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            message,
            {
              parse_mode: "Markdown",
              reply_markup: { inline_keyboard: taskButtons }
            }
          );
        } else {
          const sentMsg = await ctx.reply(message, {
            parse_mode: "Markdown",
            reply_markup: { inline_keyboard: taskButtons }
          });
          
          // Save the sent message for future editing
          ctx.session.originalMessage = {
            chat_id: sentMsg.chat.id,
            message_id: sentMsg.message_id
          };
        }
        
        return ctx.wizard.next();
      } catch (error) {
        logger.error("Error in complete task scene:", error);
        
        const errorMessage = "Sorry, there was an error. Please try again.";
        
        // Edit original message if available, otherwise send new one
        if (ctx.session.originalMessage) {
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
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
    
    // Step 2: Handle chosen task and confirmation
    async (ctx) => {
      // If it's not a callback, ignore (we only expect button presses)
      if (!ctx.callbackQuery) {
        await ctx.reply("Please use the provided buttons to select a task.");
        return; // Stay in current step
      }
      // Reset any previous processed-callback tracking to avoid extra taps
      ctx.session.processedCallbacks = [];

      const callbackData = ctx.callbackQuery.data;
      
      logger.info(`Processing callback: ${ctx.callbackQuery.id}, data: ${callbackData}`);
      
      if (callbackData === "cancel_completion") {
        try {
          await ctx.answerCbQuery("Canceled", { show_alert: false });
          await ctx.scene.leave();
          await new Promise(resolve => setTimeout(resolve, 100)); // Brief delay for scene cleanup
          return await showMainMenu(ctx);
        } catch (error) {
          logger.error("Error in cancel_completion callback:", error);
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            "❌ Error canceling task. Please try again.",
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
              }
            }
          );
          return await ctx.scene.leave();
        }
      } else if (callbackData.startsWith("complete_task_")) {
        const taskId = callbackData.split("_")[2];
        
        try {
          await ctx.answerCbQuery("Processing your request...", { show_alert: false });
          
          // Get task information
          const task = await TaskModel.getTaskById(taskId);
          
          if (!task) {
            await ctx.telegram.editMessageText(
              ctx.session.originalMessage.chat_id,
              ctx.session.originalMessage.message_id,
              null,
              "Task not found. Please try again.",
              {
                parse_mode: "Markdown",
                reply_markup: {
                  inline_keyboard: [[{ text: "Back", callback_data: "back_to_tasks" }]]
                }
              }
            );
            return; // Stay in current step
          }
          
          ctx.scene.state.taskId = taskId;
          ctx.scene.state.taskName = task.description;
          
          // Format due date
          const dueDate = task.due_date ? new Date(task.due_date).toLocaleString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
          }) : null;
          
          // Get project information if exists
          let projectInfo = '';
          if (task.project_id) {
            try {
              const ProjectModel = require('../models/projectModel');
              const project = await ProjectModel.getProjectById(task.project_id);
              if (project) {
                projectInfo = `\n🏗️ Project: ${project.name}`;
              }
            } catch (error) {
              logger.error("Error fetching project info:", error);
            }
          }
          
          // Build task details message (escape markdown special chars)
          const escapeMd = (t) => (t || '').replace(/[\\_*`\[\]()~>#+=|{}.!\-]/g, '\\$&');
          let taskDetails = `📝 *Task Completion*

📝 *Task:* ${escapeMd(task.description)}`;

          // Add due date if exists
          if (dueDate) {
            taskDetails += `\n📅 *Due Date:* ${dueDate}`;
          }
          
          // Add priority if exists
          if (task.priority) {
            taskDetails += `\n⚡ *Priority:* ${escapeMd(task.priority)}`;
          }
          
          // Add project if exists
          if (projectInfo) {
            taskDetails += projectInfo;
          }
          
          taskDetails += `\n\nPlease type your completion reply/comment now. (Required)

Include what was accomplished, issues encountered, or any important notes.`;
          
          // Show reply option step
          const replyMessage = taskDetails;
          
          // Directly prompt for reply input (no Add Reply button)
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            replyMessage,
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [
                  [
                    { text: "❌ Cancel", callback_data: "cancel_completion" }
                  ],
                  [
                    { text: "Back to Task List", callback_data: "back_to_tasks" }
                  ]
                ]
              }
            }
          );
          // Move to next step expecting text reply
          ctx.scene.state.waitingForReply = true;
          return ctx.wizard.next();
        } catch (error) {
          logger.error("Error processing task selection:", error);
          
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            "Sorry, there was an error. Please try again.",
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
              }
            }
          );
          
          return await ctx.scene.leave();
        }
      } else if (callbackData === "action_main_menu") {
        try {
          await ctx.answerCbQuery();
          await ctx.scene.leave();
          return await ctx.scene.enter("mainMenuScene");
        } catch (error) {
          logger.error("Error in action_main_menu callback:", error);
          return await ctx.scene.leave();
        }
      } else if (callbackData === "back_to_tasks") {
        try {
          await ctx.answerCbQuery();
          return ctx.wizard.back();
        } catch (error) {
          logger.error("Error in back_to_tasks callback:", error);
          return await ctx.scene.leave();
        }
      } else {
        await ctx.answerCbQuery("Invalid action", { show_alert: true });
        return; // Stay in current step
      }
    },
    
    // Step 3: Handle reply input or skip
    async (ctx) => {
      // This step now waits for user's text reply directly after task selection.
      // update may not be a callback (same update as previous step). In that case,
      // quietly return and wait for either a callback or the user's text.
      if (!ctx.callbackQuery && !(ctx.message && ctx.message.text)) {
        return; // Wait for next update (user text or a callback)
      }
      
      // If user typed a reply, capture and move to confirmation
      if (ctx.message && ctx.message.text && ctx.scene.state.waitingForReply) {
        const replyText = ctx.message.text.trim();
        if (replyText.length < 1) {
          await ctx.reply("Please provide a reply or use the cancel button.");
          return;
        }
        if (replyText.length > 500) {
          await ctx.reply("Reply is too long. Please keep it under 500 characters or use the cancel button.");
          return;
        }

        ctx.scene.state.completionReply = replyText;
        ctx.scene.state.waitingForReply = false;

        const photoStatus = ctx.scene.state.completionImagePath ? "✅ Photo attached" : "No photo";
        const confirmMessage = `✅ *Final Confirmation*\n\n📝 *Task:* "${escapeMarkdown(ctx.scene.state.taskName)}"\n\n💬 *Reply:* "${escapeMarkdown(replyText)}"\n\n📷 *Photo:* ${photoStatus}\n\nYou can complete the task now or attach a photo first.`;

        await ctx.telegram.editMessageText(
          ctx.session.originalMessage.chat_id,
          ctx.session.originalMessage.message_id,
          null,
          confirmMessage,
          {
            parse_mode: "Markdown",
            reply_markup: {
              inline_keyboard: [
                [{ text: "✅ Complete Task", callback_data: "confirm_complete" }],
                [
                  { text: "📎 Attach Photo", callback_data: "attach_photo" },
                  { text: "✏️ Edit Reply", callback_data: "edit_reply" }
                ],
                [{ text: "❌ Cancel", callback_data: "cancel_completion" }]
              ]
            }
          }
        );
        return ctx.wizard.next();
      }

      // Reset processed callback ids for this step to avoid requiring double clicks
      // Some clients resend callback IDs; clearing here ensures first click is honored
      ctx.session.processedCallbacks = [];

      if (ctx.callbackQuery && ctx.callbackQuery.data === "attach_photo") {
        try {
          await ctx.answerCbQuery();
          ctx.scene.state.waitingForImage = true;
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            `📸 *Attach a Photo (Optional)*\n\nSend a photo to attach to this task completion.\n\n📝 *Task:* "${escapeMarkdown(ctx.scene.state.taskName)}"\n\n💬 *Reply:* "${escapeMarkdown(ctx.scene.state.completionReply || '—')}"`,
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "🔙 Back to Confirmation", callback_data: "back_to_confirm" }],
                  [{ text: "❌ Cancel", callback_data: "cancel_completion" }]
                ]
              }
            }
          );
          return;
        } catch (e) {
          logger.error('Error navigating to photo step:', e);
          return await ctx.scene.leave();
        }
      }

      // Normalize callback data for the rest of this step
      const cb = ctx.callbackQuery ? ctx.callbackQuery.data : null;

      if (cb === "skip_reply") {
        try {
          await ctx.answerCbQuery();
          ctx.scene.state.completionReply = null;
          return await handleTaskCompletion(ctx);
        } catch (error) {
          logger.error("Error in skip_reply callback:", error);
          return await ctx.scene.leave();
        }
      } else if (cb === "attach_photo") {
        try {
          await ctx.answerCbQuery();
          ctx.scene.state.waitingForImage = true;
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            `📸 *Attach a Photo (Optional)*\n\nSend a photo to attach to this task completion.\n\n📝 *Task:* "${escapeMarkdown(ctx.scene.state.taskName)}"\n\n💬 *Reply:* "${escapeMarkdown(ctx.scene.state.completionReply || '—')}"`,
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "🔙 Back to Confirmation", callback_data: "back_to_confirm" }],
                  [{ text: "❌ Cancel", callback_data: "cancel_completion" }]
                ]
              }
            }
          );
          return;
        } catch (e) {
          logger.error('Error navigating to photo step:', e);
          return await ctx.scene.leave();
        }
      } else if (cb === "skip_photo") {
        try {
          await ctx.answerCbQuery();
          ctx.scene.state.completionImagePath = null;
          ctx.scene.state.completionImageThumb = null;
          return await handleTaskCompletion(ctx);
        } catch (error) {
          logger.error("Error in skip_photo callback:", error);
          return await ctx.scene.leave();
        }
      } else if (cb === "cancel_completion") {
        try {
          await ctx.answerCbQuery("Canceled", { show_alert: false });
          await ctx.scene.leave();
          await new Promise(resolve => setTimeout(resolve, 100));
          return await showMainMenu(ctx);
        } catch (error) {
          logger.error("Error in cancel_completion callback:", error);
          return await ctx.scene.leave();
        }
      } else if (cb === "back_to_tasks") {
        try {
          await ctx.answerCbQuery();
          return ctx.wizard.back();
        } catch (error) {
          logger.error("Error in back_to_tasks callback:", error);
          return await ctx.scene.leave();
        }
      } else {
        // Do not consume unrecognized callbacks here; allow later handlers (e.g., confirm_complete)
        // If this was a stray callback, just ignore without returning.
      }
    },
    
    // Step 4: Handle reply text input and final confirmation
    async (ctx) => {
      // Handle text input for reply
      if (ctx.message && ctx.message.text && ctx.scene.state.waitingForReply) {
        const replyText = ctx.message.text.trim();
        
        if (replyText.length < 1) {
          await ctx.reply("Please provide a reply or use the cancel button.");
          return;
        }
        
        if (replyText.length > 500) {
          await ctx.reply("Reply is too long. Please keep it under 500 characters or use the cancel button.");
          return;
        }
        
        // Store the reply
        ctx.scene.state.completionReply = replyText;
        ctx.scene.state.waitingForReply = false;
        
        // Show confirmation with reply and option to attach photo
        const photoStatus = ctx.scene.state.completionImagePath ? "✅ Photo attached" : "No photo";
        const confirmMessage = `✅ *Final Confirmation*\n\n📝 *Task:* "${escapeMarkdown(ctx.scene.state.taskName)}"\n\n💬 *Reply:* "${escapeMarkdown(replyText)}"\n\n📷 *Photo:* ${photoStatus}\n\nYou can complete the task now or attach a photo first.`;
        
        await ctx.telegram.editMessageText(
          ctx.session.originalMessage.chat_id,
          ctx.session.originalMessage.message_id,
          null,
          confirmMessage,
          {
            parse_mode: "Markdown",
            reply_markup: {
              inline_keyboard: [
                [{ text: "✅ Complete Task", callback_data: "confirm_complete" }],
                [
                  { text: "📎 Attach Photo", callback_data: "attach_photo" },
                  { text: "✏️ Edit Reply", callback_data: "edit_reply" }
                ],
                [{ text: "❌ Cancel", callback_data: "cancel_completion" }]
              ]
            }
          }
        );
        
        return;
      }
      
      // Handle callback actions
      if (!ctx.callbackQuery) {
        await ctx.reply("Please use the provided buttons or send a text reply.");
        return;
      }
      
      const callbackData = ctx.callbackQuery.data;
      
      // Prevent duplicate callback processing
      if (ctx.session.processedCallbacks?.includes(ctx.callbackQuery.id)) {
        await ctx.answerCbQuery();
        return;
      }
      ctx.session.processedCallbacks = ctx.session.processedCallbacks || [];
      ctx.session.processedCallbacks.push(ctx.callbackQuery.id);
      
      if (callbackData === "edit_reply") {
        try {
          await ctx.answerCbQuery();
          ctx.scene.state.waitingForReply = true;
          
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            `✏️ *Edit Reply*

Current reply: "${ctx.scene.state.completionReply}"

Please type your new reply:`,
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "❌ Cancel", callback_data: "cancel_completion" }]
                ]
              }
            }
          );
          
          return;
        } catch (error) {
          logger.error("Error in edit_reply callback:", error);
          return await ctx.scene.leave();
        }
      } else if (callbackData === "back_to_confirm") {
        try {
          await ctx.answerCbQuery();
          ctx.scene.state.waitingForImage = false;
          const photoStatus = ctx.scene.state.completionImagePath ? "✅ Photo attached" : "No photo";
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            `✅ *Final Confirmation*\n\n📝 *Task:* "${escapeMarkdown(ctx.scene.state.taskName)}"\n\n💬 *Reply:* "${escapeMarkdown(ctx.scene.state.completionReply || '—')}"\n\n📷 *Photo:* ${photoStatus}\n\nYou can complete the task now or attach a photo first.`,
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "✅ Complete Task", callback_data: "confirm_complete" }],
                  [
                    { text: "📎 Attach Photo", callback_data: "attach_photo" },
                    { text: "✏️ Edit Reply", callback_data: "edit_reply" }
                  ],
                  [{ text: "❌ Cancel", callback_data: "cancel_completion" }]
                ]
              }
            }
          );
          return;
        } catch (error) {
          logger.error("Error in back_to_confirm callback:", error);
          return await ctx.scene.leave();
        }
      } else if (callbackData === "attach_photo") {
        try {
          await ctx.answerCbQuery();
          ctx.scene.state.waitingForImage = true;
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            `📸 *Attach a Photo (Optional)*\n\nSend a photo to attach to this task completion.\n\n📝 *Task:* "${escapeMarkdown(ctx.scene.state.taskName)}"\n\n💬 *Reply:* "${escapeMarkdown(ctx.scene.state.completionReply || '—')}"`,
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [
                  [{ text: "🔙 Back to Confirmation", callback_data: "back_to_confirm" }],
                  [{ text: "❌ Cancel", callback_data: "cancel_completion" }]
                ]
              }
            }
          );
          return;
        } catch (e) {
          logger.error('Error navigating to photo step from confirmation:', e);
          return await ctx.scene.leave();
        }
      } else if (callbackData === "confirm_complete") {
        try {
          await handleTaskCompletion(ctx);
          return await ctx.scene.leave();
        } catch (error) {
          logger.error("Error in confirm_complete callback:", error);
          return await ctx.scene.leave();
        }
      } else if (callbackData === "cancel_completion") {
        try {
          await ctx.answerCbQuery("Canceled", { show_alert: false });
          await ctx.scene.leave();
          await new Promise(resolve => setTimeout(resolve, 100));
          return await showMainMenu(ctx);
        } catch (error) {
          logger.error("Error in cancel_completion callback:", error);
          return await ctx.scene.leave();
        }
      } else {
        await ctx.answerCbQuery("Invalid action", { show_alert: true });
        return;
      }
    },
    
    // Step 5: Handle final confirmation and task completion (legacy step, now unused)
    async (ctx) => {
      // If it's not a callback, ignore (we only expect button presses)
      if (!ctx.callbackQuery) {
        await ctx.reply("Please use the provided buttons.");
        return; // Stay in current step
      }
      
      const callbackData = ctx.callbackQuery.data;
      
      // Prevent duplicate callback processing
      if (ctx.session.processedCallbacks?.includes(ctx.callbackQuery.id)) {
        await ctx.answerCbQuery(); // Acknowledge to clear loading state
        return; // Ignore duplicate
      }
      ctx.session.processedCallbacks = ctx.session.processedCallbacks || [];
      ctx.session.processedCallbacks.push(ctx.callbackQuery.id);
      
      logger.info(`Processing callback: ${ctx.callbackQuery.id}, data: ${callbackData}`);
      
      if (callbackData === "cancel_completion") {
        try {
          await ctx.answerCbQuery("Canceled", { show_alert: false });
          await ctx.scene.leave();
          await new Promise(resolve => setTimeout(resolve, 100)); // Brief delay for scene cleanup
          return await showMainMenu(ctx);
        } catch (error) {
          logger.error("Error in cancel_completion callback:", error);
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            "❌ Error canceling task. Please try again.",
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
              }
            }
          );
          return await ctx.scene.leave();
        }
      } else if (callbackData === "confirm_complete") {
        try {
          await handleTaskCompletion(ctx);
          return await ctx.scene.leave();
        } catch (error) {
          logger.error("Error in confirm_complete callback:", error);
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            "❌ Error processing task completion. Please try again.",
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
              }
            }
          );
          return await ctx.scene.leave();
        }
      } else if (callbackData === "back_to_tasks") {
        try {
          await ctx.answerCbQuery();
          return ctx.wizard.back();
        } catch (error) {
          logger.error("Error in back_to_tasks callback:", error);
          return await ctx.scene.leave();
        }
      } else if (callbackData === "action_main_menu") {
        try {
          await ctx.answerCbQuery();
          await ctx.scene.leave();
          return await ctx.scene.enter("mainMenuScene");
        } catch (error) {
          logger.error("Error in action_main_menu callback:", error);
          return await ctx.scene.leave();
        }
      } else {
        await ctx.answerCbQuery("Invalid action", { show_alert: true });
        return; // Stay in current step
      }
    }
  );

  // Helper function to handle task completion logic
  async function handleTaskCompletion(ctx) {
    try {
      const taskId = ctx.scene.state.taskId;
      const taskName = ctx.scene.state.taskName;
      
      // Answer the callback query to clear the loading state
      const truncatedTaskName = taskName.length > 150 ? taskName.substring(0, 147) + '...' : taskName;
      await ctx.answerCbQuery(`Processing completion for: ${truncatedTaskName}`, { show_alert: false });

      // Get task with manager info first to check if it's a self-assigned manager task
      const taskWithManager = await TaskModel.getTaskWithManagerInfo(taskId);
      
      // Get current user
      const currentUser = await UserModel.getUserByTelegramId(ctx.from.id);

      // Check if this is an admin completing their own task
      const isAdminSelfTask = currentUser?.role === UserModel.ROLES.ADMIN && // Is admin
                             taskWithManager?.employee_id === currentUser.id && // Is their own task
                             taskWithManager?.assigned_by === currentUser.id; // They assigned it

      // Check if this is a manager completing their own task (either self-assigned or assigned by employee)
      const isManagerSelfTask = currentUser?.role === UserModel.ROLES.MANAGER && // Is manager
                               taskWithManager?.employee_id === currentUser.id; // Is assigned to them

      if (isAdminSelfTask || isManagerSelfTask) {
        // Directly complete the task without approval for both admin and manager self-tasks
        await TaskModel.updateTaskStatusAndApprover(
          taskId,
          "completed",
          currentUser.id,
          ctx.scene.state.completionReply,
          ctx.scene.state.completionImagePath || null,
          ctx.scene.state.completionImageThumb || null
        );
        
        // If this is a manager completing a task assigned by an employee, notify the employee
        if (isManagerSelfTask && taskWithManager?.assigned_by !== currentUser.id) {
          try {
            const assigner = await UserModel.getUserById(taskWithManager.assigned_by);
            if (assigner?.telegram_id) {
              const replyText = ctx.scene.state.completionReply ? `\n💬 *Reply:* ${escapeMarkdown(ctx.scene.state.completionReply)}` : '';
              const imageNotice = ctx.scene.state.completionImagePath ? `\n\n📷 Image attached — open the Web UI to view it.` : '';
              
              const notificationMessage = `
✅ *Task Completed by Manager*

📝 *Task:* ${escapeMarkdown(taskName)}${replyText}${imageNotice}

The manager has completed the task you assigned to them.`;

              await ctx.telegram.sendMessage(assigner.telegram_id, notificationMessage, { parse_mode: 'Markdown' });
            }
          } catch (notificationError) {
            logger.error('Failed to notify employee about manager task completion:', notificationError);
          }
        }
        
        // Update the original message
        await ctx.telegram.editMessageText(
          ctx.session.originalMessage.chat_id,
          ctx.session.originalMessage.message_id,
          null,
          `✅ Task "${taskName}" has been marked as complete!`,
          {
            parse_mode: "Markdown",
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
        
        return await ctx.scene.leave();
      }

      // For all other cases, continue with the existing approval flow
      // Persist employee's completion reply/image now, and mark as pending_approval
      await TaskModel.updateTaskFields(taskId, {
        status: "pending_approval",
        completion_reply: ctx.scene.state.completionReply || null,
        completion_image_path: ctx.scene.state.completionImagePath || null,
        completion_image_thumbnail_path: ctx.scene.state.completionImageThumb || null
      });

      let managerNotified = false;

      // First try to notify the task's assigned manager
      if (taskWithManager?.manager_telegram_id && taskWithManager.manager_telegram_id !== ctx.from.id) {
        const replyText = ctx.scene.state.completionReply ? `\n💬 *Reply:* ${escapeMarkdown(ctx.scene.state.completionReply)}` : '';
        const imageNotice = ctx.scene.state.completionImagePath ? `\n\n📷 Image attached — open the Web UI to view it.` : '';
        const approvalMessage = `
📋 *Task Completion Request*

👤 *Employee:* ${escapeMarkdown(ctx.scene.state.employeeName)}

📝 *Task:* ${escapeMarkdown(taskName)}${replyText}${imageNotice}
`;

        const inlineKeyboard = {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "✅ Complete",
                  callback_data: `approve_task_${taskId}`
                },
                {
                  text: "❌ Reject",
                  callback_data: `reject_task_${taskId}`
                }
              ]
            ]
          },
          parse_mode: "Markdown"
        };

        try {
          let sent = false;
          if (ctx.scene.state.completionImagePath) {
            try {
              const imageUrl = `${process.env.PUBLIC_BASE_URL || 'http://localhost:3000'}${ctx.scene.state.completionImagePath}`;
              await ctx.telegram.sendPhoto(
                taskWithManager.manager_telegram_id,
                imageUrl,
                { caption: approvalMessage, parse_mode: 'Markdown', reply_markup: inlineKeyboard.reply_markup }
              );
              sent = true;
            } catch (e) {
              logger.error(`Failed to send photo to primary manager: ${e.message}`);
            }
          }
          if (!sent) {
            await ctx.telegram.sendMessage(
              taskWithManager.manager_telegram_id,
              approvalMessage,
              inlineKeyboard
            );
          }
          managerNotified = true;
        } catch (err) {
          logger.error(`Failed to send notification to primary manager: ${err.message}`);
        }
      }

      // If primary manager couldn't be notified, try other managers
      if (!managerNotified) {
        const managers = await UserModel.getAllManagers();

          for (const manager of managers) {
          // Skip if manager is the employee themselves or the same as the failed primary manager
            if (
              manager.telegram_id &&
            manager.telegram_id !== ctx.from.id &&
              manager.telegram_id !== taskWithManager?.manager_telegram_id
            ) {
              const replyText = ctx.scene.state.completionReply ? `\n💬 *Reply:* ${escapeMarkdown(ctx.scene.state.completionReply)}` : '';
              const imageNotice = ctx.scene.state.completionImagePath ? `\n\n📷 Image attached — open the Web UI to view it.` : '';
              const approvalMessage = `
📋 *Task Completion Request* (Backup Notification)

👤 *Employee:* ${escapeMarkdown(ctx.scene.state.employeeName)}

📝 *Task:* ${escapeMarkdown(taskName)}${replyText}${imageNotice}
`;

              const inlineKeyboard = {
                reply_markup: {
                  inline_keyboard: [
                    [
                      {
                        text: "✅ Approve",
                        callback_data: `approve_task_${taskId}`
                      },
                      {
                        text: "❌ Reject",
                        callback_data: `reject_task_${taskId}`
                      }
                    ]
                  ]
                },
                parse_mode: "Markdown"
              };

            try {
              let sent = false;
              if (ctx.scene.state.completionImagePath) {
                try {
                  const imageUrl = `${process.env.PUBLIC_BASE_URL || 'http://localhost:3000'}${ctx.scene.state.completionImagePath}`;
                  await ctx.telegram.sendPhoto(
                    manager.telegram_id,
                    imageUrl,
                    { caption: approvalMessage, parse_mode: 'Markdown', reply_markup: inlineKeyboard.reply_markup }
                  );
                  sent = true;
                } catch (e) {
                  logger.error(`Failed to send photo to backup manager: ${e.message}`);
                }
              }
              if (!sent) {
                await ctx.telegram.sendMessage(
                  manager.telegram_id,
                  approvalMessage,
                  inlineKeyboard
                );
              }
              managerNotified = true;
              break; // Stop after successfully notifying one manager
            } catch (err) {
              logger.error(`Failed to send notification to backup manager: ${err.message}`);
              continue;
            }
          }
        }
      }

      if (managerNotified) {
        // Update the original message to employee
        await ctx.telegram.editMessageText(
          ctx.session.originalMessage.chat_id,
          ctx.session.originalMessage.message_id,
          null,
          `✅ Your completion request for task "${escapeMarkdown(taskName)}" has been submitted to your manager for approval. You will be notified once it's approved or rejected.`,
          {
            parse_mode: "Markdown",
            reply_markup: {
              inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
      } else {
        // If there were manager candidates but we could not reach them, keep pending_approval
        const hadCandidates = !!(taskWithManager?.manager_telegram_id) || (await UserModel.getAllManagers()).length > 0;
        if (hadCandidates) {
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            `⚠️ Your completion request for task "${escapeMarkdown(taskName)}" is pending approval. I couldn't reach a manager via Telegram right now. Please ask your manager to review it in the web UI.`,
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
              }
            }
          );
        } else {
          // Truly no managers in the system → auto-approve
          await TaskModel.updateTaskStatusAndApprover(
            taskId,
            "completed",
            -1,
            ctx.scene.state.completionReply,
            ctx.scene.state.completionImagePath || null,
            ctx.scene.state.completionImageThumb || null
          );
          await ctx.telegram.editMessageText(
            ctx.session.originalMessage.chat_id,
            ctx.session.originalMessage.message_id,
            null,
            `✅ Task "${taskName}" has been marked as complete! (Auto-approved as no managers were available)`,
            {
              parse_mode: "Markdown",
              reply_markup: {
                inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
              }
            }
          );
        }
      }
  
      return await ctx.scene.leave();
    } catch (error) {
      logger.error("Error in task completion handler:", error);
      
      // Update the original message with error
      await ctx.telegram.editMessageText(
        ctx.session.originalMessage.chat_id,
        ctx.session.originalMessage.message_id,
        null,
        "❌ Sorry, there was an error processing your request. Please try again.",
        {
          parse_mode: "Markdown",
          reply_markup: {
            inline_keyboard: [[{ text: "Back to Main Menu", callback_data: "action_main_menu" }]]
          }
        }
      );
      
      return await ctx.scene.leave();
    }
  }

  // Clear session state on scene exit
  scene.on("leave", (ctx) => {
    ctx.session.processedCallbacks = [];
    ctx.session.originalMessage = null;
    ctx.scene.state = {};
  });

  // Handle optional photo upload (users can send text first, then photo; we'll accept photo any time we're in waitingForImage OR waitingForReply)
  scene.on('photo', async (ctx) => {
    try {
      if (!ctx.scene.state.waitingForImage && !ctx.scene.state.waitingForReply) return; // Ignore if not expecting any input
      // If user was still typing reply, keep the reply step but allow image capture now
      await ctx.reply('⏳ Processing photo...');
      const photos = ctx.message.photo;
      const best = photos[photos.length - 1];
      const result = await imageProcessor.downloadAndProcessTelegramImage(ctx.telegram, best.file_id);
      ctx.scene.state.completionImagePath = result.imagePath;
      ctx.scene.state.completionImageThumb = result.thumbnailPath;
      await ctx.reply('✅ Photo attached.');
      // If still waiting for reply, bring them back to reply prompt (with photo now attached)
      if (ctx.scene.state.waitingForReply) {
        await ctx.telegram.editMessageText(
          ctx.session.originalMessage.chat_id,
          ctx.session.originalMessage.message_id,
          null,
          `💬 *Add Reply/Comment*\n\nAn image is attached. You can type your reply now, or skip to complete.`,
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [{ text: '✅ Complete Task', callback_data: 'confirm_complete' }],
                [{ text: '📎 Replace Photo', callback_data: 'go_to_photo' }],
                [{ text: '❌ Cancel', callback_data: 'cancel_completion' }]
              ]
            }
          }
        );
      } else {
        // Proceed to final confirm if we were in image step
        ctx.scene.state.waitingForImage = false;
        const photoStatus = ctx.scene.state.completionImagePath ? "✅ Photo attached" : "No photo";
        await ctx.telegram.editMessageText(
          ctx.session.originalMessage.chat_id,
          ctx.session.originalMessage.message_id,
          null,
          `✅ *Final Confirmation*\n\nTask: "${escapeMarkdown(ctx.scene.state.taskName)}"\n💬 Reply: "${escapeMarkdown(ctx.scene.state.completionReply || '—')}"\nPhoto: ${photoStatus}\n\nYou can complete the task now or attach/replace photo.`,
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [{ text: '✅ Complete Task', callback_data: 'confirm_complete' }],
                [
                  { text: '📎 Attach Photo', callback_data: 'attach_photo' },
                  { text: '✏️ Edit Reply', callback_data: 'edit_reply' }
                ],
                [{ text: '❌ Cancel', callback_data: 'cancel_completion' }]
              ]
            }
          }
        );
      }
    } catch (e) {
      logger.error('Error processing completion photo:', e);
      await ctx.reply('❌ Failed to process photo. You can try sending another one or skip.');
    }
  });

  // Skip photo handler
  scene.action('skip_photo', async (ctx) => {
    try {
      await ctx.answerCbQuery();
      ctx.scene.state.waitingForImage = false;
      await ctx.telegram.editMessageText(
        ctx.session.originalMessage.chat_id,
        ctx.session.originalMessage.message_id,
        null,
        `✅ *Final Confirmation*\n\n📝 *Task:* "${ctx.scene.state.taskName}"\n\n💬 *Reply:* "${ctx.scene.state.completionReply || '—'}"\n\n📷 *Photo:* Not attached\n\nDo you want to complete this task?`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [ { text: '✅ Complete Task', callback_data: 'confirm_complete' } ],
              [ { text: '❌ Cancel', callback_data: 'cancel_completion' } ]
            ]
          }
        }
      );
    } catch (e) {
      logger.error('Error in skip_photo:', e);
      return await ctx.scene.leave();
    }
  });

  // Handle back to tasks action
  scene.action("back_to_tasks", async (ctx) => {
    try {
      await ctx.answerCbQuery();
      ctx.wizard.selectStep(0);
      return ctx.wizard.steps[0].call(ctx, ctx);
    } catch (error) {
      logger.error("Error in back_to_tasks action:", error);
      return await ctx.scene.leave();
    }
  });
  
  // Handle main menu action
  scene.action("action_main_menu", async (ctx) => {
    try {
      await ctx.answerCbQuery();
      await ctx.scene.leave();
      return await ctx.scene.enter("mainMenuScene");
    } catch (error) {
      logger.error("Error in action_main_menu action:", error);
      return await ctx.scene.leave();
    }
  });

  // Handle scene cancellation via command
  scene.command("cancel", async (ctx) => {
    try {
      if (ctx.session.originalMessage) {
        await ctx.telegram.editMessageText(
          ctx.session.originalMessage.chat_id,
          ctx.session.originalMessage.message_id,
          null,
          "Task completion cancelled.",
          {
            parse_mode: "Markdown",
            reply_markup: {
              inline_keyboard: [[{ text: "Main Menu", callback_data: "action_main_menu" }]]
            }
          }
        );
      } else {
        await ctx.reply("Task completion cancelled.", {
          reply_markup: {
            inline_keyboard: [[{ text: "Main Menu", callback_data: "action_main_menu" }]]
          }
        });
      }
      
      return await ctx.scene.leave();
    } catch (error) {
      logger.error("Error in cancel command:", error);
      return await ctx.scene.leave();
    }
  });

  return scene;
}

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

    // External web app button url
    const config = require('../../config');
    const tgId = ctx.from?.id;
    const viewUrl = `${config.publicBaseUrl}/task-view.html?tg_id=${tgId}`;
    
    buttons.push([{ text: "➕ Create Task", callback_data: "action_create_task" }]);
    buttons.push([{ text: "✅ Complete a Task", callback_data: "action_complete" }]);
    buttons.push([{ text: "📋 My Tasks", callback_data: "action_mytasks" }]);
    
    // HIDDEN: Generate Reports, Approve/Reject, Manage Users buttons
    // if(isAdmin || isManager) {
    //   buttons.push([{ text: "📊 Generate Reports", callback_data: "action_view_images" }]);
    // }
  // if (isManager) {
  //   buttons.push([{ text: "✅ Approve / ❌ Reject Tasks", callback_data: "action_view" }]);
  // }
  // if (isManager || isAdmin) {
  //   buttons.push([{ text: "👥 Manage Users", callback_data: "action_manage_users" }]);
  // }

  // Add View Tasks button - always use callback to show confirmation
  buttons.push([{ text: "🌐 View Tasks", callback_data: "action_view_tasks_link" }]);

    const message = `Hello ${user.first_name || "there"}! What would you like to do?`;

    if (ctx.callbackQuery) {
      await ctx.editMessageText(message, {
        reply_markup: {
          inline_keyboard: buttons
        }
      });
    } else {
      await ctx.reply(message, {
        reply_markup: {
          inline_keyboard: buttons
        }
      });
    }
  } catch (err) {
    logger.error("Failed to show main menu:", err.message || err.description);
    await ctx.reply("Error displaying main menu. Please try again.");
  }
}

module.exports = {
  completeTaskScene,
};