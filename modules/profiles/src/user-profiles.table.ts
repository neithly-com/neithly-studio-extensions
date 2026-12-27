import { defineTable } from "@repo/extension-sdk";
import { primaryKey, snakeCase, text, timestamp } from "drizzle-orm/pg-core";

import { people } from "./people";

/**
 * Who has which profile, by the id of the person's row in the table of people (ADR 0100): the row goes, the profiles go with it. The only thing of this extension in the database. The profiles and their
 * rights are the file `data/profiles.json`, versioned with the project. A profile is held by its id, never its name:
 * if it leaves the file, the row stays, gives nothing, and comes back if the profile does.
 */
export const profilesUserProfiles = defineTable(
  snakeCase.table(
    "profiles_user_profiles",
    {
      userId: people.link().notNull(),
      profileId: text().notNull(),
      createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [primaryKey({ columns: [table.userId, table.profileId] })],
  ),
);
