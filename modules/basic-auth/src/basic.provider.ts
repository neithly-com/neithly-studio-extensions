import { defineProvider } from "@repo/extension-sdk";
import { eq } from "drizzle-orm";

import { dbOf } from "./context";
import { readToken, sessionOf } from "./token";
import { basicAuthUsers } from "./users.table";

/**
 * The user of a request that carries `Authorization: Bearer <token>` signed by this application. The
 * account is read at each request: a token says nobody once its account is deleted, signs out or
 * changes its password. The module asks for no name: the email is what tells people apart.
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
      .select({
        id: basicAuthUsers.id,
        name: basicAuthUsers.email,
        passwordHash: basicAuthUsers.passwordHash,
        version: basicAuthUsers.sessionVersion,
      })
      .from(basicAuthUsers)
      .where(eq(basicAuthUsers.id, claims.sub))
      .limit(1);
    if (!user || sessionOf(user, secret) !== claims.ses) return null;
    return { id: user.id, name: user.name };
  },
});
