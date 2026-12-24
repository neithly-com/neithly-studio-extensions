import { defineTable } from "@repo/extension-sdk";
import { boolean, snakeCase, text } from "drizzle-orm/pg-core";

/**
 * How a group is known, one row (`main`). `none`: there are no groups and "group" is not offered.
 * `column`: the group of a person is a column of the table of the people. `table`: a person is in
 * the groups `scope_user_groups` says, several if need be. The hierarchy, when asked, is the
 * `parent_id` of `scope_groups` either way.
 */
export const scopeConfig = defineTable(
  snakeCase.table("scope_config", {
    id: text().primaryKey().default("main"),
    groupSource: text({ enum: ["none", "column", "table"] })
      .notNull()
      .default("none"),
    /** With `column`: the table of the people, its id column and the column that holds the group. */
    peopleTable: text(),
    peopleIdColumn: text(),
    peopleGroupColumn: text(),
    hierarchical: boolean().notNull().default(false),
  }),
);
