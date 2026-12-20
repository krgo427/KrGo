import { z } from "zod";

export const bootstrapOwnerBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name must not exceed 120 characters"),
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address")
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(128, "Password must not exceed 128 characters")
    .refine(
      (pwd) => /[A-Za-z]/.test(pwd) && /[0-9]/.test(pwd),
      "Password must include both letters and numbers"
    ),
});

export type BootstrapOwnerBody = z.infer<typeof bootstrapOwnerBodySchema>;

export interface BootstrapOwnerStatusDto {
  available: boolean;
  consumed: boolean;
}

export interface BootstrapOwnerSuccessDto {
  ownerCreated: true;
  email: string;
  role: "owner";
}
