import { z } from "zod";
import { paginationQuerySchema } from "../common.js";

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

export const invoiceItemInputSchema = z.object({
  service_name: z.string().trim().min(1, "Service name is required").max(255),
  description: optionalText(2000),
  quantity: z.coerce.number().positive("Quantity must be greater than zero"),
  rate: z.coerce.number().min(0, "Rate cannot be negative"),
  sort_order: z.coerce.number().int().min(0).optional(),
});

export const invoiceCreateSchema = z.object({
  invoice_number: z.string().trim().min(1, "Invoice number is required").max(255),
  invoice_date: z.string().trim().min(4, "Invoice date is required").max(32),
  due_date: optionalText(32),
  payment_date: optionalText(32),
  status: z.enum(["Draft", "Pending", "Partial", "Paid", "Overdue", "Void"]).default("Pending"),
  invoice_type: z.string().trim().max(50).default("Standard"),
  client_id: z.string().uuid().nullable().optional(),
  client_name: z.string().trim().min(1, "Client name is required").max(255),
  client_company: optionalText(255),
  client_email: optionalText(255),
  client_phone: optionalText(255),
  client_address: optionalText(2000),
  project_name: optionalText(255),
  reference_number: optionalText(255),
  currency: z.string().trim().min(1).max(10).default("INR"),
  discount: z.coerce.number().min(0).default(0),
  advance_payment: z.coerce.number().min(0).default(0),
  tax_type: z.string().trim().max(50).default("GST"),
  tax_rate: z.coerce.number().min(0).max(100).default(0),
  notes: optionalText(4000),
  terms: optionalText(4000),
  items: z.array(invoiceItemInputSchema).min(1, "At least one invoice item is required"),
});

export const invoiceUpdateSchema = invoiceCreateSchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  { message: "At least one field must be provided for update" }
);

export const invoiceVoidSchema = z.object({
  reason: z.string().trim().min(3, "Void reason is required").max(500),
});

export const invoiceListQuerySchema = paginationQuerySchema.extend({
  status: z.string().trim().max(50).optional(),
  includeDeleted: z.enum(["true", "false"]).optional().default("false"),
});

export type InvoiceCreateInput = z.infer<typeof invoiceCreateSchema>;
export type InvoiceUpdateInput = z.infer<typeof invoiceUpdateSchema>;
export type InvoiceVoidInput = z.infer<typeof invoiceVoidSchema>;
export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>;

export interface InvoiceItemDto {
  id: string;
  invoice_id: string | null;
  service_name: string;
  description: string | null;
  quantity: number;
  rate: number;
  amount: number;
  sort_order: number;
}

export interface InvoiceDto {
  id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string | null;
  payment_date: string | null;
  status: string;
  invoice_type: string;
  client_id: string | null;
  client_name: string | null;
  client_company: string | null;
  client_email: string | null;
  client_phone: string | null;
  client_address: string | null;
  project_name: string | null;
  reference_number: string | null;
  currency: string;
  subtotal: number;
  discount: number;
  total_amount: number;
  advance_payment: number;
  balance_due: number;
  tax_type: string | null;
  tax_rate: number;
  tax_amount: number;
  notes: string | null;
  terms: string | null;
  is_deleted: boolean;
  deleted_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string | null;
  updated_at: string | null;
  invoice_items: InvoiceItemDto[];
}
