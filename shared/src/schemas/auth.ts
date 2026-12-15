import { z } from 'zod';
import { otpPurposeSchema } from '../enums';
import {
  emailSchema,
  employeeIdSchema,
  fullNameSchema,
  passwordSchema,
  phoneSchema,
  uuidSchema
} from './common';

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(2, 'Enter your email or employee ID')
    .max(254, 'Identifier is too long'),
  password: z.string().min(1, 'Password is required').max(200)
});
export type LoginInput = z.infer<typeof loginSchema>;

export const adminSetupSchema = z.object({
  setupCode: z.string().trim().min(8, 'Setup code is required').max(200),
  fullName: fullNameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  recoveryEmail: emailSchema.optional(),
  recoveryPhone: phoneSchema.optional()
});
export type AdminSetupInput = z.infer<typeof adminSetupSchema>;

export const registrationRequestSchema = z.object({
  fullName: fullNameSchema,
  employeeId: employeeIdSchema,
  requestedRole: z.enum(['DEPARTMENT_HEAD', 'STAFF']),
  departmentId: uuidSchema,
  email: emailSchema,
  phone: phoneSchema
});
export type RegistrationRequestInput = z.infer<typeof registrationRequestSchema>;

export const registrationReviewSchema = z.object({
  assignedRole: z.enum(['DEPARTMENT_HEAD', 'STAFF']),
  departmentId: uuidSchema,
  note: z.string().trim().max(500).optional()
});
export type RegistrationReviewInput = z.infer<typeof registrationReviewSchema>;

export const invitationRedemptionSchema = z.object({
  token: z.string().trim().min(16, 'Invitation code is required').max(200),
  employeeId: employeeIdSchema,
  password: passwordSchema
});
export type InvitationRedemptionInput = z.infer<typeof invitationRedemptionSchema>;

export const otpRequestSchema = z.object({
  destination: z.string().trim().min(3).max(254),
  purpose: otpPurposeSchema.default('LOGIN')
});
export type OtpRequestInput = z.infer<typeof otpRequestSchema>;

export const otpVerifySchema = z.object({
  challengeId: uuidSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the six-digit code')
});
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;

export const passwordResetRequestSchema = z.object({
  email: emailSchema
});
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;

export const passwordResetCompleteSchema = z.object({
  challengeId: uuidSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the six-digit code'),
  password: passwordSchema
});
export type PasswordResetCompleteInput = z.infer<typeof passwordResetCompleteSchema>;

export const recoveryCodeResetSchema = z.object({
  email: emailSchema,
  recoveryCode: z.string().trim().min(6, 'Enter a recovery code').max(64),
  password: passwordSchema
});
export type RecoveryCodeResetInput = z.infer<typeof recoveryCodeResetSchema>;

export const adminInvitationSchema = z.object({
  email: emailSchema,
  fullName: fullNameSchema
});
export type AdminInvitationInput = z.infer<typeof adminInvitationSchema>;
