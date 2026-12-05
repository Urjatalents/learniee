import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

/**
 * All app-sent email goes through Amazon SES from our own verified domain.
 *
 * Env vars:
 *  - SES_FROM_EMAIL           required, on a verified SES identity, e.g. no-reply@learniee.in
 *  - SES_FROM_NAME            optional display name, default "Learniee"
 *  - SES_REPLY_TO             optional, e.g. support@learniee.in
 *  - SES_CONFIGURATION_SET    optional SES configuration set (bounce/complaint tracking)
 *  - AWS_REGION               SES region, e.g. ap-south-1
 *
 * Inbox placement also needs DNS: DKIM (Easy DKIM), SPF via custom MAIL FROM,
 * and DMARC — see docs/EMAIL-DELIVERABILITY-SETUP.md.
 */

const REGION = process.env.AWS_REGION || "ap-south-1";
const client = new SESClient({ region: REGION });

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getSource(): string {
  const email = process.env.SES_FROM_EMAIL?.trim();
  if (!email) {
    throw new Error("SES_FROM_EMAIL is not configured.");
  }
  // Already "Name <email>" — use as is.
  if (email.includes("<")) return email;
  const name = (process.env.SES_FROM_NAME ?? "Learniee").replace(/["<>\r\n]/g, "").trim();
  return name ? `"${name}" <${email}>` : email;
}

function layout(heading: string, bodyHtml: string): string {
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f5f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 0;">
<tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px;">
<tr><td style="font-size:20px;font-weight:bold;color:#6d28d9;padding-bottom:16px;">Learniee</td></tr>
<tr><td style="font-size:16px;font-weight:bold;padding-bottom:12px;">${escapeHtml(heading)}</td></tr>
<tr><td style="font-size:14px;line-height:22px;">${bodyHtml}</td></tr>
<tr><td style="font-size:12px;color:#6b7280;padding-top:24px;">This is an automated message from Learniee. Please do not share this email with anyone.</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

async function sendEmail(opts: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const replyTo = process.env.SES_REPLY_TO?.trim();
  const configurationSet = process.env.SES_CONFIGURATION_SET?.trim();

  try {
    await client.send(
      new SendEmailCommand({
        Source: getSource(),
        Destination: { ToAddresses: [opts.to] },
        ...(replyTo ? { ReplyToAddresses: [replyTo] } : {}),
        ...(configurationSet ? { ConfigurationSetName: configurationSet } : {}),
        Message: {
          Subject: { Data: opts.subject, Charset: "UTF-8" },
          Body: {
            Text: { Data: opts.text, Charset: "UTF-8" },
            Html: { Data: opts.html, Charset: "UTF-8" },
          },
        },
      }),
    );
  } catch (err) {
    console.error("SES send failed:", err);
    throw new Error("Could not send email. Please try again.");
  }
}

export async function sendOtpEmail(to: string, code: string): Promise<void> {
  await sendEmail({
    to,
    subject: "Your Learniee verification code",
    text: `Your Learniee verification code is ${code}. It expires in 10 minutes. If you didn't request this, ignore this email.`,
    html: layout(
      "Your verification code",
      `<p style="margin:0 0 16px;">Use this code to verify your email:</p>
<p style="margin:0 0 16px;font-size:28px;letter-spacing:6px;font-weight:bold;">${escapeHtml(code)}</p>
<p style="margin:0;">It expires in 10 minutes. If you didn't request this, you can ignore this email.</p>`,
    ),
  });
}

export async function sendTempPasswordEmail(
  to: string,
  firstName: string,
  tempPassword: string,
): Promise<void> {
  await sendEmail({
    to,
    subject: "Your Learniee staff account",
    text: `Hi ${firstName},\n\nAn admin has created a Learniee staff account for you.\n\nEmail: ${to}\nTemporary password: ${tempPassword}\n\nLog in at the Learniee login page — you'll be asked to set a new password on first login.`,
    html: layout(
      "Your staff account is ready",
      `<p style="margin:0 0 12px;">Hi ${escapeHtml(firstName)},</p>
<p style="margin:0 0 12px;">An admin has created a Learniee staff account for you.</p>
<p style="margin:0 0 12px;">Email: <b>${escapeHtml(to)}</b><br>Temporary password: <b>${escapeHtml(tempPassword)}</b></p>
<p style="margin:0;">Log in at the Learniee login page — you'll be asked to set a new password on first login.</p>`,
    ),
  });
}
