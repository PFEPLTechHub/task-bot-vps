-- Migration: Create user_activity table for tracking bot usage

CREATE TABLE IF NOT EXISTS user_activity (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    telegram_id BIGINT NOT NULL,
    action_type VARCHAR(50) NOT NULL,
    activity_date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_telegram_id (telegram_id),
    INDEX idx_activity_date (activity_date),
    INDEX idx_action_type (action_type),
    INDEX idx_user_date (user_id, activity_date),
    UNIQUE KEY unique_user_activity_per_day (telegram_id, activity_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- This table tracks daily user activity
-- One record per user per day (unique constraint ensures this)

