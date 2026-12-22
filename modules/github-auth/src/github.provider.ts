import { defineProvider } from "@repo/extension-sdk";
import { eq } from "drizzle-orm";

import { dbOf } from "./context";
import { readToken } from "./token";
import { githubAuthUsers } from "./users.table";

/**
 * The user of a request that carries `Authorization: Bearer <token>` signed with
 * GITHUB_AUTH_SECRET. Another module's token, signed with another key, is not this one's: the
 * next provider reads it. A token outlives an account deleted meanwhile, so the account is read at
 * each request. GitHub does not oblige anyone to give a name: the login stands for it.
 */
export default defineProvider({
  kind: "auth",
  name: "github",
  async authenticate(request, context) {
    const header = request.headers.authorization;
    // Without its key the module signs no token: it recognises nobody, and lets the other
    // providers answer rather than failing every request.
    const secret = context.env.GITHUB_AUTH_SECRET;
    if (!header?.startsWith("Bearer ") || !secret || secret.length < 32) return null;
    const claims = readToken(header.slice("Bearer ".length).trim(), secret);
    if (!claims) return null;
    const [user] = await dbOf(context)
      .select({ id: githubAuthUsers.id, name: githubAuthUsers.name, login: githubAuthUsers.login })
      .from(githubAuthUsers)
      .where(eq(githubAuthUsers.id, claims.sub))
      .limit(1);
    return user ? { id: user.id, name: user.name ?? user.login } : null;
  },
});
