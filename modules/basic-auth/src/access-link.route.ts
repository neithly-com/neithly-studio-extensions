import { route } from "@neithly-com/sdk";
import { z } from "zod";

import { newPassword } from "./credentials";
import { setPassword, takeLink } from "./links";
import { moved } from "./move";
import { hashPassword, weakPassword } from "./password";
import { people } from "./people";

export default route.post(
  "/auth/access-link",
  {
    access: "public",
    summary: "Choose a password with an access link",
    body: { token: z.string().max(200), password: newPassword },
    errors: [400, 401],
    limit: "5/min",
  },
  async ({ body, db, error }) => {
    await moved(db);
    const hash = await hashPassword(body.password);
    await db.transaction(async (tx) => {
      const id = await takeLink(tx, body.token);
      const person = id === undefined ? undefined : await people.find(tx, { id });
      // One answer for a link that is unknown, used, too old, or of a blocked person.
      if (!person || person.blocked) throw error(401, "This link was used or is too old");
      const weak = weakPassword(body.password, person.email ?? "");
      // Thrown in the transaction: the link stays, for another password.
      if (weak) throw error(400, weak);
      await setPassword(tx, person.id, hash);
    });
  },
);
