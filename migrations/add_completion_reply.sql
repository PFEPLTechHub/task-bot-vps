-- Add completion_reply column to tasks table
ALTER TABLE tasks ADD COLUMN completion_reply TEXT NULL AFTER priority;

