# Task Bot Deployment Guide for Hostinger VPS

This guide will help you deploy your Task Bot application to your Hostinger VPS step by step.

## Prerequisites

- Hostinger VPS with Ubuntu 24.04 LTS (as shown in your dashboard)
- SSH access to your VPS
- Your Telegram Bot Token
- Domain name (optional, you can use VPS IP)

## Step 1: Connect to Your VPS

From your local machine, connect to your VPS:

```bash
ssh root@69.62.78.157
```

Or if you have a non-root user:
```bash
ssh yourusername@69.62.78.157
```

## Step 2: Run the Deployment Script

1. Upload the `deploy.sh` script to your VPS
2. Make it executable and run it:

```bash
chmod +x deploy.sh
./deploy.sh
```

This script will install:
- Node.js 18.x (LTS)
- PM2 process manager
- Nginx web server
- MySQL Server
- Git and build tools

## Step 3: Upload Your Project Files

### Option A: Using SCP (from your local machine)
```bash
# From your local task-bot directory
scp -r . root@69.62.78.157:/home/root/task-bot/
```

### Option B: Using Git (recommended)
```bash
# On your VPS
cd /home/root
git clone https://github.com/yourusername/task-bot.git
cd task-bot
```

### Option C: Using Hostinger File Manager
1. Go to your Hostinger control panel
2. Use the File Manager to upload your project files
3. Extract them to `/home/root/task-bot/`

## Step 4: Configure Environment Variables

1. Copy the environment template:
```bash
cd /home/root/task-bot
cp env.example .env
```

2. Edit the `.env` file with your actual values:
```bash
nano .env
```

Fill in these values:
```env
TELEGRAM_BOT_TOKEN=your_actual_telegram_bot_token
DB_HOST=localhost
DB_USER=taskbot_user
DB_PASSWORD=your_secure_password
DB_NAME=task_manager
DB_PORT=3306
PORT=3000
NODE_ENV=production
PUBLIC_BASE_URL=http://69.62.78.157:3000
```

## Step 5: Set Up MySQL Database

1. Secure MySQL installation:
```bash
sudo mysql_secure_installation
```

2. Create database and user:
```bash
sudo mysql -u root -p
```

In MySQL console:
```sql
CREATE DATABASE task_manager;
CREATE USER 'taskbot_user'@'localhost' IDENTIFIED BY 'your_secure_password';
GRANT ALL PRIVILEGES ON task_manager.* TO 'taskbot_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

3. Run database migrations:
```bash
cd /home/root/task-bot
mysql -u taskbot_user -p task_manager < migrations/create_notes_table.sql
mysql -u taskbot_user -p task_manager < migrations/create_task_cc_table.sql
mysql -u taskbot_user -p task_manager < migrations/create_user_activity_table.sql
mysql -u taskbot_user -p task_manager < migrations/create_web_tokens_table.sql
mysql -u taskbot_user -p task_manager < migrations/make_due_date_optional.sql
mysql -u taskbot_user -p task_manager < migrations/add_completion_reply.sql
```

## Step 6: Install Dependencies and Build

```bash
cd /home/root/task-bot

# Install backend dependencies
npm install

# Install frontend dependencies and build
npm run build
```

## Step 7: Configure Nginx

1. Copy the Nginx configuration:
```bash
sudo cp nginx-taskbot.conf /etc/nginx/sites-available/taskbot
```

2. Edit the configuration file:
```bash
sudo nano /etc/nginx/sites-available/taskbot
```

Update these lines:
- Replace `yourdomain.com` with your domain or VPS IP
- Replace `yourusername` with your actual username (probably `root`)

3. Enable the site:
```bash
sudo ln -s /etc/nginx/sites-available/taskbot /etc/nginx/sites-enabled/
sudo nginx -t  # Test configuration
sudo systemctl restart nginx
```

## Step 8: Set Up PM2 Process Manager

1. Start your application with PM2:
```bash
cd /home/root/task-bot
pm2 start ecosystem.config.js
```

2. Save PM2 configuration:
```bash
pm2 save
pm2 startup
```

3. Check if your app is running:
```bash
pm2 status
pm2 logs tel-bot
```

## Step 9: Configure Firewall (Optional but Recommended)

```bash
# Allow SSH, HTTP, and HTTPS
sudo ufw allow ssh
sudo ufw allow 80
sudo ufw allow 443
sudo ufw enable
```

## Step 10: Test Your Deployment

1. Check if your application is running:
```bash
curl http://localhost:3000
```

2. Check Nginx:
```bash
curl http://69.62.78.157
```

3. Test your Telegram bot by sending a message to it

## Step 11: Set Up SSL Certificate (Optional but Recommended)

If you have a domain name, set up SSL with Let's Encrypt:

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com
```

## Monitoring and Maintenance

### View Logs
```bash
# Application logs
pm2 logs tel-bot

# Nginx logs
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# System logs
sudo journalctl -u nginx -f
```

### Restart Services
```bash
# Restart your app
pm2 restart tel-bot

# Restart Nginx
sudo systemctl restart nginx

# Restart MySQL
sudo systemctl restart mysql
```

### Update Your Application
```bash
cd /home/root/task-bot
git pull origin main
npm install
npm run build
pm2 restart tel-bot
```

## Troubleshooting

### Common Issues:

1. **Port 3000 not accessible**: Check if your app is running with `pm2 status`
2. **Database connection errors**: Verify MySQL is running and credentials are correct
3. **Nginx 502 errors**: Check if your app is running on port 3000
4. **Permission errors**: Make sure file permissions are correct

### Useful Commands:
```bash
# Check if ports are in use
sudo netstat -tlnp | grep :3000
sudo netstat -tlnp | grep :80

# Check system resources
htop
df -h
free -h

# Check service status
sudo systemctl status nginx
sudo systemctl status mysql
pm2 status
```

## Security Recommendations

1. **Change default SSH port** (optional)
2. **Use SSH keys instead of passwords**
3. **Set up fail2ban** for additional security
4. **Regular updates**: `sudo apt update && sudo apt upgrade`
5. **Backup your database regularly**

## Your Application URLs

- **Web Interface**: http://69.62.78.157 (or your domain)
- **API**: http://69.62.78.157/api
- **Direct App**: http://69.62.78.157:3000

## Support

If you encounter any issues:
1. Check the logs first
2. Verify all services are running
3. Check firewall settings
4. Ensure all environment variables are set correctly

Your Task Bot should now be successfully deployed and running on your Hostinger VPS! 🎉
