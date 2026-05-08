// src/utils/imageProcessor.js
const sharp = require('sharp');
const fs = require('fs').promises;
const path = require('path');
const logger = require('./logger');

class ImageProcessor {
  constructor() {
    this.uploadsDir = path.join(__dirname, '../../uploads/tasks');
    this.profilesDir = path.join(__dirname, '../../uploads/profiles');
    this.maxFileSize = 10 * 1024 * 1024; // 10MB
    this.allowedFormats = ['jpeg', 'jpg', 'png', 'webp'];
    
    // Image dimensions
    this.maxWidth = 1920;
    this.maxHeight = 1920;
    this.thumbnailWidth = 300;
    this.thumbnailHeight = 300;
    
    // Profile image dimensions
    this.profileSize = 400;
    
    // Ensure upload directory exists
    this.ensureUploadDir();
    this.ensureProfilesDir();
  }

  async ensureUploadDir() {
    try {
      await fs.mkdir(this.uploadsDir, { recursive: true });
      logger.info('Task images upload directory ready:', this.uploadsDir);
    } catch (error) {
      logger.error('Failed to create upload directory:', error);
    }
  }

  async ensureProfilesDir() {
    try {
      await fs.mkdir(this.profilesDir, { recursive: true });
      logger.info('Profile images upload directory ready:', this.profilesDir);
    } catch (error) {
      logger.error('Failed to create profiles directory:', error);
    }
  }

  /**
   * Process and save image from buffer
   * @param {Buffer} buffer - Image buffer
   * @param {string} originalName - Original filename
   * @returns {Promise<Object>} - Paths to saved images
   */
  async processAndSaveImage(buffer, originalName = 'task-image') {
    try {
      // Validate buffer
      if (!buffer || buffer.length === 0) {
        throw new Error('Invalid image buffer');
      }

      if (buffer.length > this.maxFileSize) {
        throw new Error(`Image too large. Max size: ${this.maxFileSize / 1024 / 1024}MB`);
      }

      // Generate unique filename with organized directory structure (YYYY/MM)
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const dateDir = path.join(this.uploadsDir, String(year), month);
      
      // Ensure date-based directory exists
      await fs.mkdir(dateDir, { recursive: true }).catch(() => {});
      
      const timestamp = Date.now();
      const randomStr = Math.random().toString(36).substring(7);
      const baseFilename = `task-${timestamp}-${randomStr}`;
      
      // Process image metadata
      const image = sharp(buffer);
      const metadata = await image.metadata();
      
      // Validate format
      if (!this.allowedFormats.includes(metadata.format)) {
        throw new Error(`Invalid image format. Allowed: ${this.allowedFormats.join(', ')}`);
      }

      // Determine output format (prefer webp for better compression)
      const outputFormat = 'webp';
      const ext = `.${outputFormat}`;
      
      const mainFilename = `${baseFilename}${ext}`;
      const thumbFilename = `${baseFilename}-thumb${ext}`;
      
      const mainPath = path.join(dateDir, mainFilename);
      const thumbPath = path.join(dateDir, thumbFilename);

      // Process and save main image (optimized)
      await image
        .resize(this.maxWidth, this.maxHeight, {
          fit: 'inside',
          withoutEnlargement: true
        })
        .webp({ quality: 85 }) // High quality, good compression
        .toFile(mainPath);

      // Create thumbnail
      await sharp(buffer)
        .resize(this.thumbnailWidth, this.thumbnailHeight, {
          fit: 'cover',
          position: 'center'
        })
        .webp({ quality: 80 })
        .toFile(thumbPath);

      logger.info('Image processed successfully:', { mainFilename, thumbFilename });

      return {
        imagePath: `/uploads/tasks/${year}/${month}/${mainFilename}`,
        thumbnailPath: `/uploads/tasks/${year}/${month}/${thumbFilename}`,
        originalFormat: metadata.format,
        width: metadata.width,
        height: metadata.height,
        size: buffer.length
      };
    } catch (error) {
      logger.error('Image processing error:', error);
      throw new Error(`Failed to process image: ${error.message}`);
    }
  }

  /**
   * Process and save multiple images from buffers
   * @param {Array<Buffer>} buffers - Array of image buffers
   * @param {Array<string>} originalNames - Array of original filenames (optional)
   * @returns {Promise<Array<Object>>} - Array of image results
   */
  async processAndSaveMultipleImages(buffers, originalNames = []) {
    try {
      if (!Array.isArray(buffers) || buffers.length === 0) {
        return [];
      }

      const results = [];
      const errors = [];

      // Process images in parallel for better performance
      const promises = buffers.map(async (buffer, index) => {
        try {
          const originalName = originalNames[index] || `task-image-${index}`;
          const result = await this.processAndSaveImage(buffer, originalName);
          return {
            success: true,
            result: {
              imagePath: result.imagePath,
              thumbnailPath: result.thumbnailPath,
              metadata: {
                originalFormat: result.originalFormat,
                width: result.width,
                height: result.height,
                size: result.size,
                originalFilename: originalName
              }
            }
          };
        } catch (error) {
          logger.error(`Error processing image ${index}:`, error);
          return {
            success: false,
            error: error.message
          };
        }
      });

      const processed = await Promise.all(promises);
      
      processed.forEach((item, index) => {
        if (item.success) {
          results.push(item.result);
        } else {
          errors.push({ index, error: item.error });
        }
      });

      if (errors.length > 0) {
        logger.warn(`Some images failed to process:`, errors);
      }

      return results;
    } catch (error) {
      logger.error('Error processing multiple images:', error);
      throw new Error(`Failed to process images: ${error.message}`);
    }
  }

  /**
   * Delete image files
   * @param {string} imagePath - Path to main image
   * @param {string} thumbnailPath - Path to thumbnail
   */
  async deleteImage(imagePath, thumbnailPath) {
    try {
      if (imagePath) {
        const fullPath = path.join(__dirname, '../../public', imagePath);
        await fs.unlink(fullPath).catch(() => {});
      }
      if (thumbnailPath) {
        const fullPath = path.join(__dirname, '../../public', thumbnailPath);
        await fs.unlink(fullPath).catch(() => {});
      }
      logger.info('Images deleted successfully');
    } catch (error) {
      logger.error('Error deleting images:', error);
    }
  }

  /**
   * Download image from Telegram and process it
   * @param {Object} telegram - Telegram bot instance
   * @param {string} fileId - Telegram file ID
   * @returns {Promise<Object>} - Paths to saved images
   */
  async downloadAndProcessTelegramImage(telegram, fileId) {
    try {
      // Get file info from Telegram
      const file = await telegram.getFile(fileId);
      
      // Download file as buffer
      const fileUrl = `https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${file.file_path}`;
      const response = await fetch(fileUrl);
      
      if (!response.ok) {
        throw new Error('Failed to download image from Telegram');
      }
      
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      
      // Process and save
      return await this.processAndSaveImage(buffer, file.file_path);
    } catch (error) {
      logger.error('Error downloading Telegram image:', error);
      throw new Error(`Failed to download image: ${error.message}`);
    }
  }

  /**
   * Process and save profile image (circular crop, optimized for avatars)
   * @param {Buffer} buffer - Image buffer
   * @param {string} originalName - Original filename
   * @param {number} userId - User ID
   * @returns {Promise<string>} - Path to saved profile image
   */
  async saveProfileImage(buffer, originalName, userId) {
    try {
      await this.ensureProfilesDir();

      // Validate buffer
      if (!buffer || buffer.length === 0) {
        throw new Error('Invalid image buffer');
      }

      if (buffer.length > this.maxFileSize) {
        throw new Error(`Image too large. Max size: ${this.maxFileSize / 1024 / 1024}MB`);
      }

      // Generate unique filename
      const timestamp = Date.now();
      const randomStr = Math.random().toString(36).substring(7);
      const filename = `profile-${userId}-${timestamp}-${randomStr}.webp`;
      const filePath = path.join(this.profilesDir, filename);

      // Process image: resize to square and optimize
      const image = sharp(buffer);
      const metadata = await image.metadata();

      // Validate format
      if (!this.allowedFormats.includes(metadata.format)) {
        throw new Error(`Invalid image format. Allowed: ${this.allowedFormats.join(', ')}`);
      }

      // Create square profile image
      await image
        .resize(this.profileSize, this.profileSize, {
          fit: 'cover',
          position: 'center'
        })
        .webp({ quality: 90 }) // High quality for profile pictures
        .toFile(filePath);

      logger.info('Profile image saved:', filename);

      return `/uploads/profiles/${filename}`;
    } catch (error) {
      logger.error('Profile image processing error:', error);
      throw new Error(`Failed to process profile image: ${error.message}`);
    }
  }

  /**
   * Delete profile image
   * @param {string} imagePath - Path to profile image
   */
  async deleteProfileImage(imagePath) {
    try {
      if (!imagePath) return;

      // Handle both relative and absolute paths
      let fullPath;
      if (imagePath.startsWith('/uploads/')) {
        fullPath = path.join(__dirname, '../../public', imagePath);
      } else if (imagePath.startsWith('uploads/')) {
        fullPath = path.join(__dirname, '../..', imagePath);
      } else {
        fullPath = imagePath;
      }

      await fs.unlink(fullPath).catch(() => {});
      logger.info('Profile image deleted:', imagePath);
    } catch (error) {
      logger.error('Error deleting profile image:', error);
    }
  }
}

module.exports = new ImageProcessor();

