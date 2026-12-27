import { defineTable } from "@repo/extension-sdk";
import { index, primaryKey, snakeCase, text } from "drizzle-orm/pg-core";

import { people } from "./people";

/**
 * The groups of a person, with the source `table`: by the id of their row in the table of people (ADR
 * 0100). The row goes, the groups go with it, so that a person made again never takes back the groups
 * of a past one.
 */
export const scopeUserGroups = defineTable(
  snakeCase.table(
    "scope_user_groups",
    {
      userId: people.link(),
      groupId: text().notNull(),
    },
    (table) => [primaryKey({ columns: [table.userId, table.groupId] }), index().on(table.groupId)],
  ),
);
