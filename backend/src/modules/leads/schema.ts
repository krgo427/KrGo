import { z } from "zod";
import { paginationQuerySchema } from "../common.js";
import { LEAD_STATUSES } from "./scoring.js";

const optionalTrimmed = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

export const publicLeadSubmitSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(255),
  phone: z
    .string()
    .trim()
    .min(7, "Phone number is required")
    .max(30)
    .regex(/^[+\d\s()-]{7,30}$/, "Invalid phone number format"),
  email: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().email("Invalid email address").max(255).nullable().optional()
  ),
  company: optionalTrimmed(255),
  projectType: optionalTrimmed(255),
  callRequestDate: optionalTrimmed(100),
  callRequestTime: optionalTrimmed(100),
  message: optionalTrimmed(4000),
  source: z.string().trim().max(80).default("website_contact"),
  company_website: z.string().max(255).optional(),
});

export const leadCreateSchema = z.object({
  name: z.string().trim().min(1, "Lead name is required").max(255),
  phone: z.string().trim().min(7, "Phone number is required").max(50),
  email: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().email("Invalid email address").max(255).nullable().optional()
  ),
  website_type: optionalTrimmed(255),
  time_slot: optionalTrimmed(255),
  date_label: optionalTrimmed(255),
  source: z.string().trim().max(80).default("manual"),
  status: z.enum(LEAD_STATUSES).default("NEW"),
  score: z.coerce.number().int().min(0).max(100).optional(),
  business_id: z.string().uuid().nullable().optional(),
  contact_id: z.string().uuid().nullable().optional(),
  message: optionalTrimmed(4000),
  notes: optionalTrimmed(4000),
});

export const leadUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    phone: z.string().trim().min(7).max(50).optional(),
    email: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : v),
      z.string().trim().email("Invalid email address").max(255).nullable().optional()
    ),
    website_type: optionalTrimmed(255),
    time_slot: optionalTrimmed(255),
    date_label: optionalTrimmed(255),
    source: optionalTrimmed(80),
    score: z.coerce.number().int().min(0).max(100).optional(),
    business_id: z.string().uuid().nullable().optional(),
    contact_id: z.string().uuid().nullable().optional(),
    message: optionalTrimmed(4000),
    notes: optionalTrimmed(4000),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field must be provided for update",
  });

export const leadStatusTransitionSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  reason: optionalTrimmed(1000),
});

export const leadListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(LEAD_STATUSES).optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  sortBy: z.enum(["created_at", "score", "updated_at"]).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  includeDeleted: z.enum(["true", "false"]).optional().default("false"),
});

export const activityCreateSchema = z.object({
  type: z.enum(["NOTE", "CALL", "EMAIL", "MEETING", "STATUS_CHANGE", "SYSTEM"]).default("NOTE"),
  summary: z.string().trim().min(1, "Summary is required").max(255),
  details: optionalTrimmed(4000),
});

export type PublicLeadSubmitInput = z.infer<typeof publicLeadSubmitSchema>;
export type LeadCreateInput = z.infer<typeof leadCreateSchema>;
export type LeadUpdateInput = z.infer<typeof leadUpdateSchema>;
export type LeadStatusTransitionInput = z.infer<typeof leadStatusTransitionSchema>;
export type LeadListQuery = z.infer<typeof leadListQuerySchema>;
export type ActivityCreateInput = z.infer<typeof activityCreateSchema>;

export interface LeadDto {
  id: number;
  name: string;
  phone: string;
  email: string | null;
  website_type: string | null;
  time_slot: string | null;
  date_label: string | null;
  message: string | null;
  source: string | null;
  status: string;
  score: number;
  notes: string | null;
  business_id: string | null;
  contact_id: string | null;
  converted_client_id: string | null;
  deleted_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ActivityDto {
  id: string;
  lead_id: number | null;
  client_id: string | null;
  business_id: string | null;
  type: string;
  summary: string;
  details: string | null;
  actor_id: string | null;
  created_at: string;
}
