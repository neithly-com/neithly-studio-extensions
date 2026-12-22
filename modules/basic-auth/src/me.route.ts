import { defineRoute } from "@repo/extension-sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { dbOf } from "./context";
import { basicAuthUsers } from "./users.table";

export default defineRoute({
  method: "GET",
  path: "/auth/me",
  summary: "The account of the user signed in",
  access: "user",
  output: {
    200: z.object({ id: z.string(), email: z.string(), createdAt: z.iso.datetime() }),
    401: z.object({ message: z.string() }),
  },
  async handle(context) {
    const [user] = await dbOf(context)
      .select({
        id: basicAuthUsers.id,
        email: basicAuthUsers.email,
        createdAt: basicAuthUsers.createdAt,
      })
      .from(basicAuthUsers)
      .where(eq(basicAuthUsers.id, context.user!.id))
      .limit(1);
    // Removed since the provider read it, or signed in another way (GitHub Auth beside it).
    if (!user) return { status: 401, body: { message: "This account no longer exists" } };
    return { status: 200, body: { ...user, createdAt: user.createdAt.toISOString() } };
  },
});
