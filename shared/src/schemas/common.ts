import { z } from 'zod';

export const uuidSchema = z.string().uuid('A valid identifier is required');

export const idParamSchema = z.object({
  id: uuidSchema
});

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Full name must be at least 2 characters')
  .max(120, 'Full name is too long');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254, 'Email is too long');

export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s()\-.]/g, ''))
  .pipe(
    z
      .string()
      .regex(/^\+?[1-9]\d{7,14}$/, 'Enter a valid phone number with country code when needed')
  );

export const employeeIdSchema = z
  .string()
  .trim()
  .min(2, 'Employee ID is required')
  .max(40, 'Employee ID is too long')
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, 'Employee ID contains invalid characters');

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password is too long')
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[0-9]/, 'Password must include a number')
  .regex(/[^A-Za-z0-9]/, 'Password must include a symbol');

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the YYYY-MM-DD date format')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Enter a valid calendar date');

export const moneySchema = z.coerce
  .number()
  .finite('Enter a valid amount')
  .min(0, 'Amount cannot be negative')
  .max(999_999_999.99, 'Amount is too large');

export const assetCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2,6}-[A-Z]{2,5}-\d{3,6}$/, 'Enter a valid asset code');

export const publicTokenSchema = z
  .string()
  .trim()
  .min(20, 'Invalid asset link')
  .max(64, 'Invalid asset link')
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid asset link');

export const optionalTrimmedText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined));

export const departmentCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2,6}$/, 'Department code must be 2–6 uppercase letters');

export const categoryCodePrefixSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2,5}$/, 'Category prefix must be 2–5 uppercase letters');
