import { z } from 'zod';
import { assetStatusSchema } from '../enums';
import { paginationQuerySchema } from '../pagination';
import {
  isoDateSchema,
  moneySchema,
  optionalTrimmedText,
  publicTokenSchema,
  uuidSchema
} from './common';

export const assetCreateSchema = z.object({
  name: z.string().trim().min(2, 'Asset name is required').max(160),
  categoryId: uuidSchema,
  departmentId: uuidSchema,
  building: optionalTrimmedText(120),
  room: z.string().trim().min(1, 'Room is required').max(80),
  locationNotes: optionalTrimmedText(300),
  status: assetStatusSchema.default('IN_STORE'),
  purchaseDate: isoDateSchema,
  purchaseCost: moneySchema,
  vendor: optionalTrimmedText(120),
  purchaseReference: optionalTrimmedText(120),
  manufacturer: optionalTrimmedText(120),
  model: optionalTrimmedText(120),
  serialNumber: optionalTrimmedText(120),
  description: optionalTrimmedText(1000),
  isBookable: z.boolean().default(false)
});
export type AssetCreateInput = z.infer<typeof assetCreateSchema>;

export const assetUpdateSchema = assetCreateSchema.partial().extend({
  rowVersion: z.coerce.number().int().min(0).optional(),
  disposalReason: z.string().trim().min(3).max(500).optional()
});
export type AssetUpdateInput = z.infer<typeof assetUpdateSchema>;

export const assetListQuerySchema = paginationQuerySchema.extend({
  departmentId: uuidSchema.optional(),
  categoryId: uuidSchema.optional(),
  status: assetStatusSchema.optional(),
  room: z.string().trim().max(80).optional()
});
export type AssetListQuery = z.infer<typeof assetListQuerySchema>;

export const assignmentCreateSchema = z.object({
  assignedToUserId: uuidSchema,
  notes: z.string().trim().max(500).optional()
});
export type AssignmentCreateInput = z.infer<typeof assignmentCreateSchema>;

export const transferRequestSchema = z
  .object({
    assetId: uuidSchema,
    targetUserId: uuidSchema.optional(),
    targetDepartmentId: uuidSchema.optional(),
    reason: z.string().trim().min(5, 'Explain the reason for the transfer').max(500)
  })
  .refine((value) => Boolean(value.targetUserId || value.targetDepartmentId), {
    message: 'Choose a receiving person or department',
    path: ['targetUserId']
  });
export type TransferRequestInput = z.infer<typeof transferRequestSchema>;

export const publicAssetLookupSchema = z.object({
  publicToken: publicTokenSchema
});
