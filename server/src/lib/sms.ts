import { canLogAuthLinks, env } from '../config/env';
import { logger } from '../utils/logger';

interface SmsInput {
  to: string;
  text: string;
}

export function isSmsConfigured(): boolean {
  if (env.SMS_PROVIDER === 'disabled') {
    return false;
  }
  if (env.SMS_PROVIDER === 'console') {
    return env.NODE_ENV === 'development';
  }
  return Boolean(env.SMS_API_URL && env.SMS_API_KEY);
}

export async function sendSms(input: SmsInput): Promise<boolean> {
  if (!isSmsConfigured()) {
    return false;
  }
  if (env.SMS_PROVIDER === 'console') {
    console.info(`\n[CampusTrack SMS] ${input.to}\n${input.text}\n`);
    return true;
  }
  try {
    const response = await fetch(env.SMS_API_URL as string, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${env.SMS_API_KEY ?? ''}`
      },
      body: JSON.stringify({
        to: input.to,
        message: input.text,
        senderId: env.SMS_SENDER_ID || undefined
      })
    });
    if (!response.ok) {
      logger.warn({ status: response.status, to: input.to }, 'SMS delivery failed');
      return false;
    }
    return true;
  } catch (error) {
    logger.warn({ err: error, to: input.to }, 'SMS delivery failed');
    return false;
  }
}

export async function deliverSmsMessage(
  input: SmsInput,
  fallbackLabel: string,
): Promise<boolean> {
  const delivered = await sendSms(input);
  if (!delivered && canLogAuthLinks()) {
    console.info(`\n[${fallbackLabel}] ${input.to}\n${input.text}\n`);
  }
  return delivered;
}
