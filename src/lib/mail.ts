/**
 * Outgoing email over SMTP (works with any provider: Google Workspace, Microsoft 365, Amazon SES,
 * Zoho, Resend, Postmark...). Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM.
 * Without SMTP_HOST nothing is sent and callers fall back to showing links on screen.
 */
import nodemailer from 'nodemailer';

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;

export const mailConfigured = () => Boolean(process.env.SMTP_HOST);

function transporter() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A plain, well-behaved email: one message, one optional button. Returns false if not sent. */
export async function sendMail(to: string, subject: string, opts: { lines: string[]; action?: { label: string; url: string }; from?: string }) {
  if (!mailConfigured()) return false;
  const text = [...opts.lines, ...(opts.action ? ['', `${opts.action.label}: ${opts.action.url}`] : [])].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1e293b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border-radius:12px;border:1px solid #e2e8f0"><tr><td style="padding:32px">
${opts.lines.map((l) => (l ? `<p style="margin:0 0 12px;font-size:15px;line-height:1.55">${esc(l)}</p>` : '')).join('')}
${opts.action ? `<p style="margin:24px 0 8px"><a href="${esc(opts.action.url)}" style="display:inline-block;background:#1e293b;color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;font-size:14px;font-weight:600">${esc(opts.action.label)}</a></p><p style="margin:16px 0 0;font-size:12px;color:#64748b;word-break:break-all">${esc(opts.action.url)}</p>` : ''}
</td></tr></table></td></tr></table></body></html>`;
  try {
    await transporter().sendMail({ from: opts.from || process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html });
    return true;
  } catch (e) {
    console.error('[mail] send failed:', e instanceof Error ? e.message : e);
    return false;
  }
}
