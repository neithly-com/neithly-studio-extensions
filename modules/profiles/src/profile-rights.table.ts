import { defineTable } from "@repo/extension-sdk";
import { snakeCase, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { profilesProfiles } from "./profiles.table";

/** What a profile may do on a table. A right that is not here is not given by this profile. */
export const profilesRights = defineTable(
  snakeCase.table(
    "profiles_rights",
    {
      id: uuid().primaryKey().defaultRandom(),
      profileId: uuid()
        .notNull()
        .references(() => profilesProfiles.id, { onDelete: "cascade" }),
      tableName: text().notNull(),
      /** `read`, `create`, `update` or `delete`. */
      action: text({ enum: ["read", "create", "update", "delete"] }).notNull(),
      createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [unique().on(table.profileId, table.tableName, table.action)],
  ),
);
