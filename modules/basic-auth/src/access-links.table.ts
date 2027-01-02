import { secret, table } from "@neithly-com/sdk/table";
import { text, timestamp } from "drizzle-orm/pg-core";

import { people } from "./people";

/** A link to choose a password: one per person, used once, and only its hash is kept. */
export const accessLinks = table("access_links", {
  personId: people.link().primaryKey(),
  tokenHash: secret(text().notNull().unique()),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});
