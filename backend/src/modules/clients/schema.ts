import { z } from "zod";
import { paginationQuerySchema } from "../common.js";

const optionalText = (maxLen: number) =>
  z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? null : val),
    z.string().trim().max(maxLen).nullable().optional()
  );

export const clientCreateSchema = z.object({
  name: z.string().trim().min(1, "Client name is required").max(255),
  company: optionalText(255),
  email: z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? null : val),
    z.string().trim().email("Invalid email address").max(255).nullable().optional()
  ),
  phone: optionalText(50),
  address: optionalText(2000),
  city: optionalText(100),
  state: optionalText(100),
  pincode: optionalText(20),
  gstin: optionalText(50),
  client_type: z.enum(["Individual", "Company"]).default("Individual"),
  notes: optionalText(4000),
});

export const clientUpdateSchema = clientCreateSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const clientListQuerySchema = paginationQuerySchema.extend({
  includeDeleted: z.enum(["true", "false"]).optional().default("false"),
});

export type ClientCreateInput = z.infer<typeof clientCreateSchema>;
export type ClientUpdateInput = z.infer<typeof clientUpdateSchema>;
export type ClientListQuery = z.infer<typeof clientListQuerySchema>;

export interface ClientDto {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  gstin: string | null;
  client_type: string | null;
  notes: string | null;
  is_deleted: boolean;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string | null;
  updated_at: string | null;
}
