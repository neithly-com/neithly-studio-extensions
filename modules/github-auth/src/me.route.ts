import { defineRoute } from "@repo/extension-sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { dbOf } from "./context";
import { githubAuthUsers } from "./users.table";

const account = z.object({
  id: z.string(),
  login: z.string(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});

export default defineRoute({
  method: "GET",
  path: "/auth/github/me",
  summary: "The GitHub account of the user signed in",
  access: "user",
  output: { 200: account, 404: z.object({ message: z.string() }) },
  async handle(context) {
    const [user] = await dbOf(context)
      .select({
        id: githubAuthUsers.id,
        login: githubAuthUsers.login,
        name: githubAuthUsers.name,
        email: githubAuthUsers.email,
        avatarUrl: githubAuthUsers.avatarUrl,
      })
      .from(githubAuthUsers)
      .where(eq(githubAuthUsers.id, context.user!.id))
      .limit(1);
    // Signed in another way (Basic Auth beside it): no GitHub account.
    if (!user) return { status: 404, body: { message: "This user did not sign in with GitHub" } };
    return { status: 200, body: user };
  },
});
