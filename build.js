const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

console.log('🚀 Building React frontend...');

try {
  // Install frontend dependencies if node_modules doesn't exist
  const frontendNodeModules = path.join(__dirname, 'frontend', 'node_modules');
  if (!fs.existsSync(frontendNodeModules)) {
    console.log('📦 Installing frontend dependencies...');
    execSync('npm install', { cwd: path.join(__dirname, 'frontend'), stdio: 'inherit' });
  }

  // Build the frontend
  console.log('🔨 Building frontend with Vite...');
  execSync('npm run build', { cwd: path.join(__dirname, 'frontend'), stdio: 'inherit' });

  // Rename index.html to task-view.html to match backend expectations
  const publicDir = path.join(__dirname, 'public');
  const indexPath = path.join(publicDir, 'index.html');
  const taskViewPath = path.join(publicDir, 'task-view.html');
  
  if (fs.existsSync(indexPath)) {
    fs.renameSync(indexPath, taskViewPath);
    console.log('📝 Renamed index.html to task-view.html');
  }

  console.log('✅ Frontend build completed successfully!');
  console.log('📁 Built files are in the public/ directory');
  
} catch (error) {
  console.error('❌ Build failed:', error.message);
  process.exit(1);
}
