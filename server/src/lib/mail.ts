import nodemailer from 'nodemailer';
import { canLogAuthLinks, env, isSmtpConfigured } from '../config/env';
import { logger } from '../utils/logger';

interface MailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

function transport() {
  if (!isSmtpConfigured()) {
    return null;
  }
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    connectionTimeout: 3_000,
    greetingTimeout: 3_000,
    socketTimeout: 5_000
  });
}

export async function sendMail(input: MailInput): Promise<boolean> {
  const mailer = transport();
  if (!mailer) {
    return false;
  }
  try {
    await mailer.sendMail({
      from: env.SMTP_FROM,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html
    });
    return true;
  } catch (error) {
    logger.warn({ err: error, to: input.to }, 'email delivery failed');
    return false;
  }
}

export async function deliverAuthMessage(
  input: MailInput,
  fallbackLabel: string,
): Promise<boolean> {
  const delivered = await sendMail(input);
  if (!delivered && canLogAuthLinks()) {
    // Development-only fallback required when SMTP or Mailpit is unavailable.
    console.info(`\n[${fallbackLabel}] ${input.to}\n${input.text}\n`);
  }
  return delivered;
}

export function invitationLink(token: string): string {
  return `${env.APP_ORIGIN}/invitation?token=${encodeURIComponent(token)}`;
}
