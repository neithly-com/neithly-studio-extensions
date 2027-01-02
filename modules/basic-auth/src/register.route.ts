import { newPerson, route } from "@neithly-com/sdk";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { email, newPassword, session } from "./credentials";
import { moved } from "./move";
import { hashPassword, weakPassword } from "./password";
import { passwords } from "./passwords.table";
import { people } from "./people";
import { sessionFor } from "./session";

export default route.post(
  "/auth/register",
  {
    access: "public",
    summary: "Create an account with an email and a password, and sign in",
    // The other fields go to the workflow « New person », which refuses those it does not declare.
    body: z.looseObject({ email, password: newPassword }),
    output: session,
    status: 201,
    errors: [400, 409],
    limit: "5/min",
  },
  async ({ body, db, settings, error }) => {
    const { password, ...person } = body;
    const weak = weakPassword(password, person.email);
    if (weak) throw error(400, weak);
    await moved(db);
    const hash = await hashPassword(password);
    const id = await db.transaction(async (tx) => {
      // Two sign-ups of one address at once: the second waits, then finds the first.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`basic-auth:${person.email}`}))`,
      );
      if (await people.find(tx, { email: person.email })) {
        throw error(409, "An account already has this email");
      }
      const id = await newPerson(tx, person);
      await tx.insert(passwords).values({ personId: id, hash });
      return id;
    });
    return sessionFor(id, { hash, version: 0 }, settings.secret, settings.tokenTtl);
  },
);
