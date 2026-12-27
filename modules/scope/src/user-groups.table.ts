import { defineTable } from "@repo/extension-sdk";
import { index, primaryKey, snakeCase } from "drizzle-orm/pg-core";

import { groups } from "./groups.type";
import { people } from "./people";

/**
 * The groups of a person when the project has a table of groups and no column "Group": several for one
 * person. Both sides point at rows of the project (ADR 0100), and the row goes with either: a person
 * made again never takes back the groups of a past one, and a deleted group leaves nobody in it.
 */
export const scopeUserGroups = defineTable(
  snakeCase.table(
    "scope_user_groups",
    {
      userId: people.link(),
      groupId: groups.link(),
    },
    (table) => [primaryKey({ columns: [table.userId, table.groupId] }), index().on(table.groupId)],
  ),
);
