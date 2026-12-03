import { z } from "zod";
import { paginationQuerySchema } from "../common.js";

export const requestListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["unread", "read", "all"]).default("unread"),
  includeDeleted: z.enum(["true", "false"]).optional().default("false"),
});

export const requestUpdateSchema = z
  .object({
    status: z.enum(["unread", "read"]).optional(),
    message: z.string().trim().max(4000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field must be provided for update",
  });

export type RequestListQuery = z.infer<typeof requestListQuerySchema>;
export type RequestUpdateInput = z.infer<typeof requestUpdateSchema>;

export interface ContactRequestDto {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  message: string | null;
  status: string;
  source: string | null;
  project_type: string | null;
  call_date: string | null;
  call_time: string | null;
  converted_client_id: string | null;
  is_deleted: boolean;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string | null;
  updated_at: string | null;
}
