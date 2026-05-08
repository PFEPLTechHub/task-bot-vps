const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

function generateDayUpdatePdf(dayUpdate) {
  const dir = path.join(process.cwd(), 'reports');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const filename = `day_update_${dayUpdate.id}.pdf`;
  const filePath = path.join(dir, filename);

  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);

  doc.fontSize(18).text('Day Update', { align: 'center' });
  doc.moveDown();

  const employeeName = [dayUpdate.employee_first_name, dayUpdate.employee_last_name].filter(Boolean).join(' ');
  const managerName = [dayUpdate.manager_first_name, dayUpdate.manager_last_name].filter(Boolean).join(' ');

  doc.fontSize(12).text(`Employee: ${employeeName}`);
  doc.text(`Manager: ${managerName || 'N/A'}`);
  doc.text(`Window: ${dayUpdate.window === 'afternoon' ? '1:00–2:30 PM' : '6:00–7:00 PM'}`);
  doc.text(`Submitted At: ${new Date(dayUpdate.submitted_at).toLocaleString()}`);
  doc.moveDown();

  doc.fontSize(12).text('Task Summary:', { underline: true });
  doc.moveDown(0.5);
  doc.text(dayUpdate.task_summary);
  doc.moveDown();

  doc.fontSize(12).text('Reason / Details:', { underline: true });
  doc.moveDown(0.5);
  doc.text(dayUpdate.reason);
  doc.moveDown();

  doc.end();

  return new Promise((resolve, reject) => {
    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

module.exports = { generateDayUpdatePdf };


