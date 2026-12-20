import { defineProvider } from "@repo/extension-sdk";

import { secretOf } from "./context";
import { readToken } from "./token";

/** The user of a request that carries `Authorization: Bearer <token>` signed by this application. */
export default defineProvider({
  kind: "auth",
  name: "basic",
  authenticate(request, context) {
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) return null;
    const claims = readToken(header.slice("Bearer ".length).trim(), secretOf(context));
    return claims && { id: claims.sub };
  },
});
