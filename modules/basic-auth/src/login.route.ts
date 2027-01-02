import { route } from "@neithly-com/sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { tried } from "./attempts";
import { email, newPassword, session } from "./credentials";
import { moved } from "./move";
import { hashPassword, verifyPassword } from "./password";
import { passwords } from "./passwords.table";
import { people } from "./people";
import { sessionFor } from "./session";

// Compared against when there is no password: an unknown email takes as long as a wrong password.
const decoy = hashPassword("a password nobody has");

export default route.post(
  "/auth/login",
  {
    access: "public",
    summary: "Sign in with an email and a password",
    body: z.object({ email, password: newPassword }),
    output: session,
    errors: [401, 429],
    // Guessing passwords is slow: ten tries a minute from one address, and a growing wait for the
    // wrong tries on one email, whatever the address.
    limit: "10/min",
  },
  async ({ body, db, settings, error }) => {
    await moved(db);
    const result = await tried(body.email, async () => {
      const person = await people.find(db, { email: body.email });
      const [known] = person
        ? await db.select().from(passwords).where(eq(passwords.personId, person.id))
        : [];
      const valid = await verifyPassword(body.password, known?.hash ?? (await decoy));
      return person && known && valid && !person.blocked ? { person, known } : undefined;
    });
    if (result === "busy") throw error(429, "Too many attempts: try again");
    if (result === "wrong") throw error(401, "Wrong email or password");
    const { person, known } = result.given;
    return sessionFor(person.id, known, settings.secret, settings.tokenTtl);
  },
);
