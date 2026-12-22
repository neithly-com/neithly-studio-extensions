import { defineProvider } from "@repo/extension-sdk";
import { eq } from "drizzle-orm";

import { dbOf } from "./context";
import { readToken } from "./token";
import { basicAuthUsers } from "./users.table";

/**
 * The user of a request that carries `Authorization: Bearer <token>` signed by this application. A
 * token outlives an account deleted meanwhile, so the account is read at each request. The module
 * asks for no name: the email is what tells people apart.
 */
export default defineProvider({
  kind: "auth",
  name: "basic",
  async authenticate(request, context) {
    const header = request.headers.authorization;
    // Without its key the module signs no token: it recognises nobody, and lets the other
    // providers of the app answer rather than failing every request.
    const secret = context.env.BASIC_AUTH_SECRET;
    if (!header?.startsWith("Bearer ") || !secret || secret.length < 32) return null;
    const claims = readToken(header.slice("Bearer ".length).trim(), secret);
    if (!claims) return null;
    const [user] = await dbOf(context)
      .select({ id: basicAuthUsers.id, name: basicAuthUsers.email })
      .from(basicAuthUsers)
      .where(eq(basicAuthUsers.id, claims.sub))
      .limit(1);
    return user ?? null;
  },
});
