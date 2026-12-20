import { defineProvider } from "@repo/extension-sdk";

import { readToken } from "./token";

/** The user of a request that carries `Authorization: Bearer <token>` signed by this application. */
export default defineProvider({
  kind: "auth",
  name: "basic",
  authenticate(request, context) {
    const header = request.headers.authorization;
    // Without its key the module signs no token: it recognises nobody, and lets the other
    // providers of the app answer rather than failing every request.
    const secret = context.env.BASIC_AUTH_SECRET;
    if (!header?.startsWith("Bearer ") || !secret || secret.length < 32) return null;
    const claims = readToken(header.slice("Bearer ".length).trim(), secret);
    return claims && { id: claims.sub };
  },
});
