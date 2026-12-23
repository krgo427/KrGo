import { z } from "zod";
import { paginationQuerySchema } from "../common.js";

export const FOLLOW_UP_STATUSES = ["PENDING", "COMPLETED", "CANCELLED", "OVERDUE"] as const;

export const followUpCreateSchema = z.object({
  lead_id: z.coerce.number().int().positive().nullable().optional(),
  client_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1, "Follow-up title is required").max(255),
  notes: z.string().trim().max(4000).nullable().optional(),
  due_at: z.string().datetime({ offset: true, message: "due_at must be a valid ISO-8601 datetime" }),
  assigned_to: z.string().trim().min(1).nullable().optional(),
});

export const followUpUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    notes: z.string().trim().max(4000).nullable().optional(),
    due_at: z.string().datetime({ offset: true }).optional(),
    status: z.enum(FOLLOW_UP_STATUSES).optional(),
    assigned_to: z.string().trim().min(1).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field must be provided for update",
  });

export const followUpListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(FOLLOW_UP_STATUSES).optional(),
  leadId: z.coerce.number().int().positive().optional(),
});

export type FollowUpCreateInput = z.infer<typeof followUpCreateSchema>;
export type FollowUpUpdateInput = z.infer<typeof followUpUpdateSchema>;
export type FollowUpListQuery = z.infer<typeof followUpListQuerySchema>;

export interface FollowUpLeadContext {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  status: string;
  website_type: string | null;
  notes: string | null;
}

export interface FollowUpClientContext {
  id: string;
  name: string;
  company: string | null;
  phone: string | null;
  email: string | null;
}

export interface FollowUpLastActivity {
  type: string;
  summary: string;
  details: string | null;
  created_at: string;
}

export interface FollowUpDto {
  id: string;
  lead_id: number | null;
  client_id: string | null;
  title: string;
  notes: string | null;
  due_at: string;
  status: string;
  assigned_to: string | null;
  completed_at: string | null;
  reminded_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  lead?: FollowUpLeadContext | null;
  client?: FollowUpClientContext | null;
  last_activity?: FollowUpLastActivity | null;
}
