import { route } from "@neithly-com/sdk";
import { z } from "zod";

import { people } from "./people";

export default route.get(
  "/auth/me",
  {
    access: "user",
    summary: "The account of the user signed in",
    output: { id: z.string(), email: z.string().nullable(), name: z.string().nullable() },
    errors: [401],
  },
  async ({ user, db, error }) => {
    const person = await people.find(db, { id: user.id });
    // Removed since the provider read it.
    if (!person) throw error(401, "This account no longer exists");
    return { id: person.id, email: person.email, name: person.name };
  },
);
