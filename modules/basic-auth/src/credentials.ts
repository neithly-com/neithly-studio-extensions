import { z } from "zod";

export const email = z
  .email()
  .max(254)
  .transform((address) => address.toLowerCase());

export const newPassword = z.string().min(10).max(200);

/** What sign-in and sign-up answer: the token, and when it expires. */
export const session = { token: z.string(), expiresAt: z.iso.datetime() };
