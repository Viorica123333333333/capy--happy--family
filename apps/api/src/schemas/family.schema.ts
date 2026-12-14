import { z } from "zod";

export const familySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Family name is required.")
      .max(100, "Family name must be at most 100 characters long."),

    description: z
      .string()
      .trim()
      .max(500, "Description must be at most 500 characters long.")
      .optional(),
  })
  .strict();

export type FamilyInput = z.infer<typeof familySchema>;
