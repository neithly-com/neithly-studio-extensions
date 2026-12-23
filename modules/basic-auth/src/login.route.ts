import { defineRoute } from "@repo/extension-sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { dbOf, secretOf, ttlOf } from "./context";
import { credentials, session } from "./credentials";
import { hashPassword, verifyPassword } from "./password";
import { sessionOf, signToken } from "./token";
import { basicAuthUsers } from "./users.table";

// Compared against when the email is unknown, so that an unknown email takes as long as a wrong
// password and does not tell which emails have an account.
const decoy = hashPassword("a password nobody has");

export default defineRoute({
  method: "POST",
  path: "/auth/login",
  summary: "Sign in with an email and a password",
  access: "public",
  input: { body: credentials },
  output: { 200: session, 401: z.object({ message: z.string() }) },
  // Guessing passwords is slow: ten tries a minute from one address.
  rateLimit: { requests: 10, seconds: 60 },
  async handle(context) {
    const { email, password } = context.body;
    const [user] = await dbOf(context)
      .select()
      .from(basicAuthUsers)
      .where(eq(basicAuthUsers.email, email))
      .limit(1);
    const valid = await verifyPassword(password, user?.passwordHash ?? (await decoy));
    if (!user || !valid) {
      return { status: 401, body: { message: "Wrong email or password" } };
    }
    const exp = Math.floor(Date.now() / 1000) + ttlOf(context);
    const secret = secretOf(context);
    const ses = sessionOf({ passwordHash: user.passwordHash, version: user.sessionVersion }, secret);
    return {
      status: 200,
      body: {
        token: signToken({ sub: user.id, ses, exp }, secret),
        expiresAt: new Date(exp * 1000).toISOString(),
      },
    };
  },
});
