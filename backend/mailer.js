const nodemailer = require('nodemailer');

/**
 * Gmail / Google Workspace SMTP Mailer for UNIDOS (WMSU SOMS).
 *
 * Sends real OTP emails via Gmail SMTP (`smtp.gmail.com`) to `@wmsu.edu.ph`
 * inboxes. Never fakes or simulates email delivery: if credentials are missing
 * or Gmail rejects the message, a typed error is thrown so the caller rolls
 * back and reports the real failure.
 */

function readMailerConfig() {
  const brevoApiKey = String(process.env.BREVO_API_KEY || '').trim();
  const resendApiKey = String(process.env.RESEND_API_KEY || '').trim();
  const appsScriptUrl = String(process.env.GMAIL_APPS_SCRIPT_URL || process.env.EMAIL_WEBHOOK_URL || '').trim();
  const webhookSecret = String(process.env.EMAIL_WEBHOOK_SECRET || '').trim();

  const user = String(process.env.GMAIL_USER || process.env.SMTP_USER || '').trim();
  // Google displays 16-character App Passwords in 4-character groups with spaces; strip whitespace.
  const pass = String(process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || '').replace(/\s+/g, '').trim();
  const host = String(process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE !== undefined
    ? String(process.env.SMTP_SECURE).toLowerCase() === 'true'
    : port === 465;
  const fromName = String(process.env.MAIL_FROM_NAME || 'UNIDOS | WMSU Student Organizations').trim();
  const fromAddress = String(process.env.MAIL_FROM_ADDRESS || user).trim();

  return {
    brevoApiKey,
    resendApiKey,
    appsScriptUrl,
    webhookSecret,
    user,
    pass,
    host,
    port,
    secure,
    fromName,
    fromAddress,
  };
}

function getMailerProvider() {
  const cfg = readMailerConfig();
  if (cfg.brevoApiKey && cfg.fromAddress) return 'BREVO_API';
  if (cfg.resendApiKey && cfg.fromAddress) return 'RESEND_API';
  if (cfg.appsScriptUrl) return 'GMAIL_APPS_SCRIPT';
  if (cfg.user && cfg.pass) return 'GMAIL_SMTP';
  return 'NONE';
}

function isMailerConfigured() {
  return getMailerProvider() !== 'NONE';
}

let cachedTransporter = null;
let cachedKey = '';

function getTransporter() {
  const cfg = readMailerConfig();
  if (!cfg.user || !cfg.pass) {
    const err = new Error(
      'Email mailer is not configured. Set BREVO_API_KEY, GMAIL_APPS_SCRIPT_URL, or GMAIL_USER + GMAIL_APP_PASSWORD.'
    );
    err.code = 'MAILER_NOT_CONFIGURED';
    throw err;
  }

  const nextKey = `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}:${cfg.pass.length}`;
  if (cachedTransporter && cachedKey === nextKey) {
    return { transporter: cachedTransporter, cfg };
  }

  cachedTransporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
  cachedKey = nextKey;
  return { transporter: cachedTransporter, cfg };
}

/**
 * Unified email delivery across HTTPS APIs (Render Free compatible, port 443)
 * and Gmail SMTP (local dev / unrestricted hosts).
 */
async function deliverEmail({ to, subject, text, html }) {
  const cfg = readMailerConfig();
  const provider = getMailerProvider();

  if (provider === 'NONE') {
    const err = new Error(
      'Email delivery is not configured. Set BREVO_API_KEY, GMAIL_APPS_SCRIPT_URL, or GMAIL_USER + GMAIL_APP_PASSWORD.'
    );
    err.code = 'MAILER_NOT_CONFIGURED';
    throw err;
  }

  if (provider === 'BREVO_API') {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'content-type': 'application/json',
        'api-key': cfg.brevoApiKey,
      },
      body: JSON.stringify({
        sender: { name: cfg.fromName, email: cfg.fromAddress },
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const bodyText = await res.text();
    if (!res.ok) {
      throw new Error(`Brevo API error (${res.status}): ${bodyText}`);
    }
    let parsed = {};
    try { parsed = JSON.parse(bodyText); } catch { /* ignore */ }
    return { messageId: parsed.messageId || 'brevo-ok', accepted: [to], rejected: [] };
  }

  if (provider === 'RESEND_API') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'authorization': `Bearer ${cfg.resendApiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: `${cfg.fromName} <${cfg.fromAddress}>`,
        to: [to],
        subject,
        html,
        text,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const bodyText = await res.text();
    if (!res.ok) {
      throw new Error(`Resend API error (${res.status}): ${bodyText}`);
    }
    let parsed = {};
    try { parsed = JSON.parse(bodyText); } catch { /* ignore */ }
    return { messageId: parsed.id || 'resend-ok', accepted: [to], rejected: [] };
  }

  if (provider === 'GMAIL_APPS_SCRIPT') {
    const res = await fetch(cfg.appsScriptUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      redirect: 'follow',
      body: JSON.stringify({
        secret: cfg.webhookSecret || undefined,
        to,
        subject,
        text,
        html,
        fromName: cfg.fromName,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const bodyText = await res.text();
    if (!res.ok) {
      throw new Error(`Gmail Apps Script error (${res.status}): ${bodyText.slice(0, 200)}`);
    }
    let parsed = {};
    try { parsed = JSON.parse(bodyText); } catch { /* ignore */ }
    if (parsed && parsed.ok === false) {
      throw new Error(parsed.error || 'Gmail Apps Script rejected the email request.');
    }
    return { messageId: parsed.messageId || 'apps-script-ok', accepted: [to], rejected: [] };
  }

  const { transporter } = getTransporter();
  const info = await transporter.sendMail({
    from: `"${cfg.fromName}" <${cfg.fromAddress}>`,
    to,
    subject,
    text,
    html,
  });
  return {
    messageId: info.messageId,
    accepted: info.accepted || [],
    rejected: info.rejected || [],
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendPasswordResetOtpEmail({ to, recipientName, otpCode, expiresInMinutes = 10 }) {
  const recipient = String(to || '').trim().toLowerCase();
  if (!recipient || !recipient.endsWith('@wmsu.edu.ph')) {
    const err = new Error('OTP emails can only be sent to valid @wmsu.edu.ph addresses.');
    err.code = 'INVALID_RECIPIENT_DOMAIN';
    throw err;
  }

  const safeName = escapeHtml(recipientName || 'WMSU Member');
  const safeCode = escapeHtml(otpCode);
  const safeMinutes = Number(expiresInMinutes) || 10;

  const subject = `UNIDOS Password Reset Code: ${otpCode}`;
  const text = [
    `Hello ${recipientName || 'WMSU Member'},`,
    '',
    'We received a request to reset the password for your UNIDOS (WMSU Student Organization Management System) account.',
    '',
    `Your 6-digit verification code is: ${otpCode}`,
    '',
    `This code expires in ${safeMinutes} minutes. Enter it together with your Student Number or Employee Number on the password reset screen.`,
    '',
    'If you did not request this password reset, you can safely ignore this email—your password will remain unchanged.',
    '',
    '— UNIDOS | Western Mindanao State University',
  ].join('\n');

  const html = `
    <div style="margin:0;padding:24px;background:#faf5f6;font-family:'Segoe UI',Arial,sans-serif;color:#231117;">
      <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #eadfe2;border-radius:16px;overflow:hidden;">
        <div style="background:#8f1538;padding:20px 24px;color:#ffffff;">
          <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;opacity:0.9;font-weight:700;">Western Mindanao State University</div>
          <div style="font-size:20px;font-weight:800;margin-top:4px;">UNIDOS Password Reset</div>
        </div>
        <div style="padding:24px;">
          <p style="margin:0 0 12px;font-size:15px;line-height:1.5;">Hello <strong>${safeName}</strong>,</p>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#52464b;">
            Use the 6-digit verification code below to continue resetting your UNIDOS portal password.
            This code expires in <strong>${safeMinutes} minutes</strong>.
          </p>
          <div style="margin:0 0 20px;padding:18px 20px;background:#fdf6f8;border:1px solid #e7ccd5;border-radius:12px;text-align:center;">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#8f1538;margin-bottom:6px;">Verification Code</div>
            <div style="font-size:32px;font-weight:800;letter-spacing:0.22em;color:#4a0b1f;font-family:'Consolas','Courier New',monospace;">${safeCode}</div>
          </div>
          <p style="margin:0 0 12px;font-size:13px;line-height:1.55;color:#6b5c62;">
            After entering this code, verify your Student Number or Employee Number to set a new password.
          </p>
          <p style="margin:0;font-size:12.5px;line-height:1.55;color:#84747a;">
            If you did not request a password reset, you can safely ignore this email.
          </p>
        </div>
        <div style="padding:14px 24px;background:#faf5f6;border-top:1px solid #efe5e8;font-size:12px;color:#7a6a71;">
          UNIDOS — Student Organization Management System · WMSU
        </div>
      </div>
    </div>
  `.trim();

  try {
    return await deliverEmail({
      to: recipient,
      subject,
      text,
      html,
    });
  } catch (err) {
    if (err.code === 'MAILER_NOT_CONFIGURED') throw err;
    const sendErr = new Error(
      `Failed to send OTP email (${getMailerProvider()}): ${err.response || err.message || 'Email delivery error'}`
    );
    sendErr.code = 'MAILER_SEND_FAILED';
    sendErr.cause = err;
    throw sendErr;
  }
}

async function sendStudentAccountProvisionedEmail({
  to,
  recipientName,
  studentNumber,
  tempPassword,
  organizationName,
  positionTitle,
}) {
  if (!isMailerConfigured()) {
    return { skipped: true, reason: 'SMTP_NOT_CONFIGURED' };
  }

  const recipient = String(to || '').trim();
  const safeName = escapeHtml(recipientName || 'WMSU Student');
  const safeStudentNumber = escapeHtml(studentNumber || '');
  const safePassword = escapeHtml(tempPassword || '');
  const safeOrg = escapeHtml(organizationName || 'your student organization');
  const safeRole = escapeHtml(positionTitle || 'Regular Member');
  const subject = `Your UNIDOS Student Account for ${organizationName || 'WMSU Organization'}`;

  const text = [
    `Hello ${recipientName || 'WMSU Student'},`,
    '',
    `Your faculty adviser has prepared your UNIDOS student account and enrolled you in ${organizationName || 'your organization'} as ${positionTitle || 'Regular Member'}.`,
    '',
    `WMSU Email: ${recipient}`,
    `Student Number: ${studentNumber || ''}`,
    `Temporary Password: ${tempPassword || ''}`,
    '',
    'To activate your account:',
    '1. Sign in to UNIDOS using your WMSU email or student number and the temporary password above.',
    '2. Set your new personal password and upload a clear photo of your Certificate of Registration (COR).',
    '3. Wait for Student Affairs Admin to verify your COR to unlock full portal access.',
    '',
    '— UNIDOS Student Organization Management System (WMSU)',
  ].join('\n');

  const html = `
    <div style="margin:0;padding:24px;background:#f7f2f4;font-family:Segoe UI,Arial,sans-serif;color:#24191e;">
      <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #eadce0;border-radius:14px;overflow:hidden;">
        <div style="background:linear-gradient(135deg,#8f1538,#5c0d23);padding:20px 24px;color:#ffffff;">
          <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.86;">Western Mindanao State University</div>
          <div style="font-size:20px;font-weight:700;margin-top:4px;">UNIDOS Student Account Ready</div>
        </div>
        <div style="padding:24px;">
          <p style="margin:0 0 12px;font-size:15px;">Hello <strong>${safeName}</strong>,</p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#4e4046;">
            Your faculty adviser has created your UNIDOS student account and added you to <strong>${safeOrg}</strong> as <strong>${safeRole}</strong>.
          </p>
          <div style="margin:0 0 18px;padding:16px 18px;background:#fdf6f8;border:1px solid #e7ccd5;border-radius:12px;">
            <div style="font-size:12px;color:#6b5c62;margin-bottom:6px;"><strong>WMSU Email:</strong> ${escapeHtml(recipient)}</div>
            <div style="font-size:12px;color:#6b5c62;margin-bottom:6px;"><strong>Student Number:</strong> ${safeStudentNumber}</div>
            <div style="font-size:12px;color:#8f1538;font-weight:700;margin-top:10px;text-transform:uppercase;letter-spacing:0.06em;">Temporary Password</div>
            <div style="font-size:22px;font-weight:800;letter-spacing:0.12em;color:#4a0b1f;font-family:'Consolas','Courier New',monospace;margin-top:4px;">${safePassword}</div>
          </div>
          <p style="margin:0 0 10px;font-size:13.5px;line-height:1.6;color:#4e4046;">
            <strong>Next steps to activate your account:</strong><br/>
            1. Sign in to UNIDOS using your WMSU email or student number and the temporary password above.<br/>
            2. Change your password and upload a clear photo of your Certificate of Registration (COR).<br/>
            3. Once Student Affairs verifies your COR, your full portal access will be unlocked.
          </p>
        </div>
        <div style="padding:14px 24px;background:#faf5f6;border-top:1px solid #efe5e8;font-size:12px;color:#7a6a71;">
          UNIDOS — Student Organization Management System · WMSU
        </div>
      </div>
    </div>
  `.trim();

  try {
    const info = await deliverEmail({
      to: recipient,
      subject,
      text,
      html,
    });
    return {
      sent: true,
      messageId: info.messageId,
    };
  } catch (err) {
    return {
      sent: false,
      error: err.response || err.message || 'Email delivery error',
    };
  }
}

module.exports = {
  getMailerProvider,
  isMailerConfigured,
  sendPasswordResetOtpEmail,
  sendStudentAccountProvisionedEmail,
};
