// src/utils/monitoringReportGenerator.js
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const UserActivityModel = require('../models/userActivityModel');
const logger = require('./logger');
const config = require('../../config');

class MonitoringReportGenerator {
  /**
   * Generate a monitoring PDF report with usage statistics and graphs
   * @returns {Promise<string>} - Path to the generated PDF file
   */
  static async generateMonitoringReport() {
    try {
      // Fetch all the data we need
      const todayUsers = await UserActivityModel.getTodayUniqueUsers();
      const weekUsers = await UserActivityModel.getWeekUniqueUsers();
      const monthUsers = await UserActivityModel.getMonthUniqueUsers();
      const dailyData = await UserActivityModel.getDailyUserCounts(30);
      const weeklyData = await UserActivityModel.getWeeklyUserCounts(12);

      // Get bot name from config or use default
      const botName = process.env.BOT_NAME || 'Task Manager Bot';

      // Create reports directory if it doesn't exist
      const reportsDir = path.join(__dirname, '../../reports');
      if (!fs.existsSync(reportsDir)) {
        fs.mkdirSync(reportsDir, { recursive: true });
      }

      // Generate unique filename with timestamp
      const timestamp = new Date().toISOString().replace(/:/g, '-');
      const filename = `monitoring_report_${timestamp}.pdf`;
      const filepath = path.join(reportsDir, filename);

      // Create PDF document
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const stream = fs.createWriteStream(filepath);
      doc.pipe(stream);

      // ===== PAGE 1: Usage Statistics Table =====
      this.drawPage1UsageTable(doc, botName, todayUsers, weekUsers, monthUsers);

      // Add new page for graphs
      doc.addPage();

      // ===== PAGE 2: Line Graphs =====
      this.drawPage2Graphs(doc, dailyData, weeklyData);

      // Finalize PDF
      doc.end();

      // Wait for file to be written
      await new Promise((resolve, reject) => {
        stream.on('finish', resolve);
        stream.on('error', reject);
      });

      logger.info(`Monitoring report generated: ${filepath}`);
      return filepath;
    } catch (error) {
      logger.error('Error generating monitoring report:', error);
      throw error;
    }
  }

  /**
   * Draw Page 1: Usage Statistics Table
   */
  static drawPage1UsageTable(doc, botName, todayUsers, weekUsers, monthUsers) {
    const pageWidth = doc.page.width;
    const margin = 50;
    const contentWidth = pageWidth - (margin * 2);

    // Title
    doc.fontSize(24)
       .font('Helvetica-Bold')
       .text('Usage Counts', margin, 50, { align: 'center' });

    doc.fontSize(14)
       .font('Helvetica')
       .text('(Daily / Weekly / Monthly)', margin, 85, { align: 'center' });

    // Static disclaimer text

    doc.fillColor('#000000'); // Reset color

    // Table positioning
    const tableTop = 160;
    const colWidth = contentWidth / 2;
    const rowHeight = 30;

    // Helper function to draw table cell
    const drawCell = (x, y, width, height, text, options = {}) => {
      const { bold = false, align = 'left', fillColor = null } = options;
      
      // Draw cell border
      doc.rect(x, y, width, height).stroke();
      
      // Fill background if specified
      if (fillColor) {
        doc.rect(x, y, width, height).fill(fillColor);
        doc.fillColor('#000000'); // Reset text color
      }
      
      // Draw text
      doc.fontSize(12)
         .font(bold ? 'Helvetica-Bold' : 'Helvetica');
      
      const textY = y + (height / 2) - 6; // Center vertically
      const textOptions = { width: width - 10, align: align };
      
      doc.text(text, x + 5, textY, textOptions);
    };

    // ===== TODAY (Unique Users) =====
    doc.fontSize(16).font('Helvetica-Bold').text('Today (Unique Users)', margin, tableTop - 30);
    
    // Header row
    drawCell(margin, tableTop, colWidth, rowHeight, 'System', { bold: true, fillColor: '#F0F0F0' });
    drawCell(margin + colWidth, tableTop, colWidth, rowHeight, 'Unique Users', { bold: true, fillColor: '#F0F0F0', align: 'right' });
    
    // Data row
    drawCell(margin, tableTop + rowHeight, colWidth, rowHeight, botName);
    drawCell(margin + colWidth, tableTop + rowHeight, colWidth, rowHeight, todayUsers.toString(), { align: 'right' });
    
    // Total row
    drawCell(margin, tableTop + rowHeight * 2, colWidth, rowHeight, 'TOTAL', { bold: true, fillColor: '#E8E8E8' });
    drawCell(margin + colWidth, tableTop + rowHeight * 2, colWidth, rowHeight, todayUsers.toString(), { bold: true, fillColor: '#E8E8E8', align: 'right' });

    // ===== THIS WEEK (Unique Users) =====
    const weekTableTop = tableTop + 150;
    doc.fontSize(16).font('Helvetica-Bold').text('This Week (Unique Users)', margin, weekTableTop - 30);
    
    // Header row
    drawCell(margin, weekTableTop, colWidth, rowHeight, 'System', { bold: true, fillColor: '#F0F0F0' });
    drawCell(margin + colWidth, weekTableTop, colWidth, rowHeight, 'Unique Users', { bold: true, fillColor: '#F0F0F0', align: 'right' });
    
    // Data row
    drawCell(margin, weekTableTop + rowHeight, colWidth, rowHeight, botName);
    drawCell(margin + colWidth, weekTableTop + rowHeight, colWidth, rowHeight, weekUsers.toString(), { align: 'right' });
    
    // Total row
    drawCell(margin, weekTableTop + rowHeight * 2, colWidth, rowHeight, 'TOTAL', { bold: true, fillColor: '#E8E8E8' });
    drawCell(margin + colWidth, weekTableTop + rowHeight * 2, colWidth, rowHeight, weekUsers.toString(), { bold: true, fillColor: '#E8E8E8', align: 'right' });

    // ===== THIS MONTH (Unique Users) =====
    const monthTableTop = weekTableTop + 150;
    doc.fontSize(16).font('Helvetica-Bold').text('This Month (Unique Users)', margin, monthTableTop - 30);
    
    // Header row
    drawCell(margin, monthTableTop, colWidth, rowHeight, 'System', { bold: true, fillColor: '#F0F0F0' });
    drawCell(margin + colWidth, monthTableTop, colWidth, rowHeight, 'Unique Users', { bold: true, fillColor: '#F0F0F0', align: 'right' });
    
    // Data row
    drawCell(margin, monthTableTop + rowHeight, colWidth, rowHeight, botName);
    drawCell(margin + colWidth, monthTableTop + rowHeight, colWidth, rowHeight, monthUsers.toString(), { align: 'right' });
    
    // Total row
    drawCell(margin, monthTableTop + rowHeight * 2, colWidth, rowHeight, 'TOTAL', { bold: true, fillColor: '#E8E8E8' });
    drawCell(margin + colWidth, monthTableTop + rowHeight * 2, colWidth, rowHeight, monthUsers.toString(), { bold: true, fillColor: '#E8E8E8', align: 'right' });
  }

  /**
   * Draw Page 2: Line Graphs
   */
  static drawPage2Graphs(doc, dailyData, weeklyData) {
    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const margin = 50;
    const contentWidth = pageWidth - (margin * 2);

    // Title
    doc.fontSize(20)
       .font('Helvetica-Bold')
       .text('Usage Trends', margin, 50, { align: 'center' });

    // ===== DAILY USAGE GRAPH (Last 30 Days) =====
    const dailyGraphTop = 100;
    const graphHeight = 200;
    const graphWidth = contentWidth;

    doc.fontSize(14)
       .font('Helvetica-Bold')
       .text('Daily Active Users (Last 30 Days)', margin, dailyGraphTop);

    this.drawLineGraph(doc, dailyData, margin, dailyGraphTop + 30, graphWidth, graphHeight, {
      xKey: 'activity_date',
      yKey: 'unique_users',
      title: '',
      xLabel: 'Date',
      yLabel: 'Users',
      lineColor: '#3B82F6'
    });

    // ===== WEEKLY USAGE GRAPH (Last 12 Weeks) =====
    const weeklyGraphTop = dailyGraphTop + graphHeight + 100;

    doc.fontSize(14)
       .font('Helvetica-Bold')
       .text('Weekly Active Users (Last 12 Weeks)', margin, weeklyGraphTop);

    this.drawLineGraph(doc, weeklyData, margin, weeklyGraphTop + 30, graphWidth, graphHeight, {
      xKey: 'week_start',
      yKey: 'unique_users',
      title: '',
      xLabel: 'Week',
      yLabel: 'Users',
      lineColor: '#10B981'
    });
  }

  /**
   * Draw a line graph on the PDF
   */
  static drawLineGraph(doc, data, x, y, width, height, options = {}) {
    const {
      xKey,
      yKey,
      lineColor = '#3B82F6',
      gridColor = '#E5E7EB',
      axisColor = '#9CA3AF'
    } = options;

    // If no data, show message
    if (!data || data.length === 0) {
      doc.fontSize(12)
         .fillColor('#999999')
         .text('No data available', x + width / 2 - 50, y + height / 2);
      return;
    }

    // Find min and max values
    const yValues = data.map(d => d[yKey]);
    const maxY = Math.max(...yValues, 1); // At least 1 to avoid division by zero
    const minY = 0; // Start from 0 for user counts

    // Calculate scale
    const xStep = width / (data.length - 1 || 1);
    const yScale = height / (maxY - minY || 1);

    // Draw grid lines (horizontal)
    doc.strokeColor(gridColor).lineWidth(0.5);
    const gridLines = 5;
    for (let i = 0; i <= gridLines; i++) {
      const gridY = y + (height / gridLines) * i;
      doc.moveTo(x, gridY).lineTo(x + width, gridY).stroke();
    }

    // Draw axes
    doc.strokeColor(axisColor).lineWidth(1);
    doc.moveTo(x, y).lineTo(x, y + height).stroke(); // Y axis
    doc.moveTo(x, y + height).lineTo(x + width, y + height).stroke(); // X axis

    // Draw Y-axis labels
    doc.fontSize(9).fillColor(axisColor);
    for (let i = 0; i <= gridLines; i++) {
      const labelY = y + (height / gridLines) * i;
      const value = Math.round(maxY - (maxY / gridLines) * i);
      doc.text(value.toString(), x - 30, labelY - 5, { width: 25, align: 'right' });
    }

    // Draw line graph
    doc.strokeColor(lineColor).lineWidth(2);
    let isFirstPoint = true;
    
    data.forEach((point, index) => {
      const pointX = x + (index * xStep);
      const pointY = y + height - ((point[yKey] - minY) * yScale);

      if (isFirstPoint) {
        doc.moveTo(pointX, pointY);
        isFirstPoint = false;
      } else {
        doc.lineTo(pointX, pointY);
      }
    });
    doc.stroke();

    // Draw points
    doc.fillColor(lineColor);
    data.forEach((point, index) => {
      const pointX = x + (index * xStep);
      const pointY = y + height - ((point[yKey] - minY) * yScale);
      doc.circle(pointX, pointY, 3).fill();
    });

    // Draw X-axis labels (show every nth label to avoid overlap)
    doc.fillColor(axisColor).fontSize(8);
    const labelInterval = Math.ceil(data.length / 6); // Show ~6 labels
    data.forEach((point, index) => {
      if (index % labelInterval === 0 || index === data.length - 1) {
        const labelX = x + (index * xStep);
        let label = point[xKey];
        
        // Format date nicely
        if (label && typeof label === 'string') {
          const date = new Date(label);
          label = `${date.getMonth() + 1}/${date.getDate()}`;
        }
        
        doc.save();
        doc.translate(labelX, y + height + 10);
        doc.rotate(-45);
        doc.text(label, 0, 0, { width: 100 });
        doc.restore();
      }
    });

    // Reset colors
    doc.fillColor('#000000').strokeColor('#000000');
  }
}

module.exports = MonitoringReportGenerator;

