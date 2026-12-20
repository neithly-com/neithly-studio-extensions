import { defineProvider } from "@repo/extension-sdk";

import { readToken } from "./token";

/**
 * The user of a request that carries `Authorization: Bearer <token>` signed with
 * GITHUB_AUTH_SECRET. Another module's token, signed with another key, is not this one's: the
 * next provider reads it.
 */
export default defineProvider({
  kind: "auth",
  name: "github",
  authenticate(request, context) {
    const header = request.headers.authorization;
    // Without its key the module signs no token: it recognises nobody, and lets the other
    // providers answer rather than failing every request.
    const secret = context.env.GITHUB_AUTH_SECRET;
    if (!header?.startsWith("Bearer ") || !secret || secret.length < 32) return null;
    const claims = readToken(header.slice("Bearer ".length).trim(), secret);
    return claims && { id: claims.sub };
  },
});
