-- Test data for monitoring feature
-- This script adds sample activity data to test the monitoring reports

-- Add sample activity data for the last 30 days
-- Replace [USER_ID] and [TELEGRAM_ID] with actual values from your users table

-- Example: Get a user ID first
-- SELECT id, telegram_id FROM users LIMIT 1;

-- Then insert test data (replace 1 and 123456789 with actual values)
INSERT INTO user_activity (user_id, telegram_id, action_type, activity_date) 
VALUES 
  (1, 123456789, 'interaction', CURDATE()),
  (1, 123456789, 'interaction', DATE_SUB(CURDATE(), INTERVAL 1 DAY)),
  (1, 123456789, 'interaction', DATE_SUB(CURDATE(), INTERVAL 2 DAY)),
  (1, 123456789, 'interaction', DATE_SUB(CURDATE(), INTERVAL 3 DAY)),
  (1, 123456789, 'interaction', DATE_SUB(CURDATE(), INTERVAL 7 DAY)),
  (1, 123456789, 'interaction', DATE_SUB(CURDATE(), INTERVAL 14 DAY)),
  (1, 123456789, 'interaction', DATE_SUB(CURDATE(), INTERVAL 21 DAY)),
  (1, 123456789, 'interaction', DATE_SUB(CURDATE(), INTERVAL 28 DAY))
ON DUPLICATE KEY UPDATE action_type = VALUES(action_type);

-- Verify data was inserted
SELECT 
  activity_date,
  COUNT(DISTINCT telegram_id) as unique_users
FROM user_activity
GROUP BY activity_date
ORDER BY activity_date DESC
LIMIT 30;

-- Check today's count
SELECT COUNT(DISTINCT telegram_id) as today_users
FROM user_activity
WHERE activity_date = CURDATE();

-- Check this week's count  
SELECT COUNT(DISTINCT telegram_id) as week_users
FROM user_activity
WHERE activity_date >= DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)
  AND activity_date <= CURDATE();

-- Check this month's count
SELECT COUNT(DISTINCT telegram_id) as month_users
FROM user_activity
WHERE YEAR(activity_date) = YEAR(CURDATE())
  AND MONTH(activity_date) = MONTH(CURDATE());

