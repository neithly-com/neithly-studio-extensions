import { z } from "zod";

/** An email and a password, as the login and the sign-up take them. */
export const credentials = z.object({
  email: z
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  password: z.string().min(10).max(200),
});

/** What both answer: the token, and when it expires. */
export const session = z.object({ token: z.string(), expiresAt: z.iso.datetime() });
