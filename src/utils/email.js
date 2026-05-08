// src/utils/email.js
const logger = require('./logger');
let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : undefined;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !port || !user || !pass) {
    logger.warn('SMTP not configured; invite emails will be logged instead of sent.');
    return null;
  }
  const nodemailer = require('nodemailer');
  const allowSelfSigned = String(process.env.SMTP_ALLOW_SELF_SIGNED || '').toLowerCase() === 'true';
  const transportOpts = {
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  };
  if (allowSelfSigned) {
    transportOpts.tls = { rejectUnauthorized: false };
  }
  transporter = nodemailer.createTransport(transportOpts);
  return transporter;
}

async function sendEmail({ to, subject, html, text }) {
  const t = getTransporter();
  if (!t) {
    logger.info(`[EMAIL-FAKE] To: ${to} | Subject: ${subject}\n${text || html}`);
    return { accepted: [to], simulated: true };
  }
  return t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, html, text });
}

module.exports = { sendEmail };

