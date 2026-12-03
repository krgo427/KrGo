import { z } from "zod";

export const paymentCreateSchema = z.object({
  amount: z.coerce.number().positive("Payment amount must be greater than zero"),
  payment_method: z
    .enum(["Bank Transfer", "UPI", "Card", "Cash", "Cheque", "Advance", "Other"])
    .default("Bank Transfer"),
  reference: z
    .string()
    .trim()
    .max(255)
    .nullable()
    .optional(),
  paid_at: z.string().datetime({ offset: true }).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;

export interface PaymentDto {
  id: string;
  invoice_id: string;
  amount: number;
  currency: string;
  payment_method: string;
  reference: string | null;
  status: string;
  paid_at: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}
