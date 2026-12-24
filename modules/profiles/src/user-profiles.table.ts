import { defineTable } from "@repo/extension-sdk";
import { primaryKey, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { profilesProfiles } from "./profiles.table";

/** The profiles of a person, by the id the sign-in module gave them (`auth_users.id`). */
export const profilesUserProfiles = defineTable(
  snakeCase.table(
    "profiles_user_profiles",
    {
      userId: text().notNull(),
      // Cascade: a deleted profile is taken from its people, who can then only do less.
      profileId: uuid()
        .notNull()
        .references(() => profilesProfiles.id, { onDelete: "cascade" }),
      createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [primaryKey({ columns: [table.userId, table.profileId] })],
  ),
);
