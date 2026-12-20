import { defineRoute } from "@repo/extension-sdk";
import { z } from "zod";

import { dbOf, secretOf, ttlOf } from "./context";
import { credentials, session } from "./credentials";
import { hashPassword } from "./password";
import { signToken } from "./token";
import { basicAuthUsers } from "./users.table";

export default defineRoute({
  method: "POST",
  path: "/auth/register",
  summary: "Create an account with an email and a password, and sign in",
  access: "public",
  input: { body: credentials },
  output: { 201: session, 409: z.object({ message: z.string() }) },
  rateLimit: { requests: 5, seconds: 60 },
  async handle(context) {
    const { email, password } = context.body;
    const [user] = await dbOf(context)
      .insert(basicAuthUsers)
      .values({ email, passwordHash: await hashPassword(password) })
      .onConflictDoNothing({ target: basicAuthUsers.email })
      .returning({ id: basicAuthUsers.id });
    if (!user) {
      return { status: 409, body: { message: "An account already has this email" } };
    }
    const exp = Math.floor(Date.now() / 1000) + ttlOf(context);
    return {
      status: 201,
      body: {
        token: signToken({ sub: user.id, exp }, secretOf(context)),
        expiresAt: new Date(exp * 1000).toISOString(),
      },
    };
  },
});
