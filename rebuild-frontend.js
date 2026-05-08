const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

console.log('🚀 Rebuilding React frontend...');

try {
  // Build the frontend
  console.log('🔨 Building frontend with Vite...');
  execSync('npm run build', { cwd: path.join(__dirname, 'frontend'), stdio: 'inherit' });

  // Copy built files to public directory
  const frontendDist = path.join(__dirname, 'frontend', 'dist');
  const publicDir = path.join(__dirname, 'public');
  
  if (fs.existsSync(frontendDist)) {
    // Copy all files from frontend/dist to public/
    const files = fs.readdirSync(frontendDist);
    
    for (const file of files) {
      const srcPath = path.join(frontendDist, file);
      const destPath = path.join(publicDir, file);
      
      if (fs.statSync(srcPath).isDirectory()) {
        // Copy directory
        if (fs.existsSync(destPath)) {
          fs.rmSync(destPath, { recursive: true, force: true });
        }
        fs.cpSync(srcPath, destPath, { recursive: true });
        console.log(`📁 Copied directory: ${file}`);
      } else {
        // Copy file
        fs.copyFileSync(srcPath, destPath);
        console.log(`📄 Copied file: ${file}`);
      }
    }
    
    // Rename index.html to task-view.html
    const indexPath = path.join(publicDir, 'index.html');
    const taskViewPath = path.join(publicDir, 'task-view.html');
    
    if (fs.existsSync(indexPath)) {
      if (fs.existsSync(taskViewPath)) {
        fs.unlinkSync(taskViewPath);
      }
      fs.renameSync(indexPath, taskViewPath);
      console.log('📝 Renamed index.html to task-view.html');
    }
  }

  console.log('✅ Frontend rebuild completed successfully!');
  
} catch (error) {
  console.error('❌ Rebuild failed:', error.message);
  process.exit(1);
}
