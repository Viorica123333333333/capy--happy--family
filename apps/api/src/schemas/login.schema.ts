import { z } from "zod";

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    password: z
      .string()
      .min(1, "Password is required.")
      .max(1024, "Password exceeds the maximum permitted length.")
      .refine(
        (password) => Buffer.byteLength(password, "utf8") <= 1024,
        "Password exceeds the maximum permitted length.",
      ),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;
