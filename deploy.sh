#!/bin/bash

# Task Bot Deployment Script for Hostinger VPS
# Run this script on your VPS after uploading your project files

set -e  # Exit on any error

echo "🚀 Starting Task Bot deployment on Hostinger VPS..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if running as root
if [[ $EUID -eq 0 ]]; then
   print_error "This script should not be run as root for security reasons"
   exit 1
fi

# Update system packages
print_status "Updating system packages..."
sudo apt update && sudo apt upgrade -y

# Install Node.js 18.x (LTS)
print_status "Installing Node.js 18.x..."
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PM2 globally
print_status "Installing PM2 process manager..."
sudo npm install -g pm2

# Install Nginx
print_status "Installing Nginx..."
sudo apt install -y nginx

# Install MySQL Server
print_status "Installing MySQL Server..."
sudo apt install -y mysql-server

# Install Git (if not already installed)
print_status "Installing Git..."
sudo apt install -y git

# Install build tools
print_status "Installing build tools..."
sudo apt install -y build-essential

# Create application directory
APP_DIR="/home/$USER/task-bot"
print_status "Setting up application directory at $APP_DIR..."

if [ -d "$APP_DIR" ]; then
    print_warning "Directory $APP_DIR already exists. Backing up..."
    sudo mv "$APP_DIR" "${APP_DIR}_backup_$(date +%Y%m%d_%H%M%S)"
fi

# Create the directory
mkdir -p "$APP_DIR"
cd "$APP_DIR"

print_success "System dependencies installed successfully!"
print_status "Next steps:"
echo "1. Upload your project files to $APP_DIR"
echo "2. Copy the .env.example to .env and configure it"
echo "3. Run: cd $APP_DIR && npm install"
echo "4. Run: npm run build"
echo "5. Set up MySQL database"
echo "6. Configure Nginx"
echo "7. Start the application with PM2"

print_status "Deployment script completed! Follow the manual steps above."
