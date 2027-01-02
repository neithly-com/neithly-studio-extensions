import { secret, table } from "@neithly-com/sdk/table";
import { integer, text } from "drizzle-orm/pg-core";

import { people } from "./people";

/** The password of a person, apart from their row, and gone with it. */
export const passwords = table("passwords", {
  personId: people.link().primaryKey(),
  hash: secret(text().notNull()),
  // Raised at each sign-out: the tokens signed before no longer say anyone.
  version: integer().notNull().default(0),
});
