import { signIn } from "@neithly-com/sdk";
import { eq } from "drizzle-orm";

import { passwords } from "./passwords.table";
import { people } from "./people";
import { sessionKey } from "./session";
import { readToken } from "./token";

/**
 * The person of a request that carries `Authorization: Bearer <token>` signed by this application.
 * Read at each request: a token says nobody once its person or their password is gone, or after a
 * sign-out or a new password. Whoever is blocked is refused by the application itself.
 */
export default signIn("basic", async ({ request, db, settings }) => {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  let secret: string;
  try {
    secret = settings.secret;
  } catch {
    // Without its key the module signs no token: it recognises nobody, and lets the other
    // providers of the app answer rather than failing every request.
    return null;
  }
  const claims = readToken(header.slice("Bearer ".length).trim(), secret);
  if (!claims) return null;
  const person = await people.find(db, { id: claims.sub });
  if (!person) return null;
  const [password] = await db.select().from(passwords).where(eq(passwords.personId, person.id));
  if (!password || sessionKey(password, secret) !== claims.ses) return null;
  return { id: person.id, name: person.name ?? person.email };
});
