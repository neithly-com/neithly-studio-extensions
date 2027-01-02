import { error, field, node } from "@neithly-com/sdk";
import { z } from "zod";

import { createLink } from "./links";
import { people } from "./people";

/** For the people the table held before Basic Auth, those an admin adds, and a forgotten password. */
export default node(
  "Create an access link",
  {
    description: "Gives a link that lets a person choose their password, once, within 24 hours.",
    category: "auth",
    icon: "link",
    input: { person: field("Person", z.string()) },
    output: { link: z.string(), email: z.string().nullable(), name: z.string().nullable() },
  },
  async ({ input, db, settings }) => {
    const person = await people.find(db, { id: input.person });
    if (!person) throw error(404, "This person does not exist");
    if (person.blocked) throw error(409, "This account is blocked");
    const link = await createLink(db, person.id, settings.passwordPage);
    return { link, email: person.email, name: person.name };
  },
);
