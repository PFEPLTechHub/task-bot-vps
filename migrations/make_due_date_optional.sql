-- Migration to make due_date column optional in tasks table
-- This allows tasks to be created without a due date

ALTER TABLE tasks MODIFY COLUMN due_date DATETIME NULL;

