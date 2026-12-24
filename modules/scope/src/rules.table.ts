import { defineTable } from "@repo/extension-sdk";
import { check, smallint, snakeCase, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * What a role sees of a table: the scope of the line (`row`), and optionally one of each action,
 * which wins over the line. No rule for a role on a protected table is no access: closed.
 *
 * `role_id` is the id of `permissions_roles` (the Permissions core). It is not a foreign key: an
 * extension writes only in its own package, so it cannot import the table of another. A rule whose
 * role is gone matches no one.
 */
export const scopeRules = defineTable(
  snakeCase.table(
    "scope_rules",
    {
      id: uuid().primaryKey().defaultRandom(),
      roleId: uuid().notNull(),
      tableName: text().notNull(),
      action: text({ enum: ["row", "read", "create", "update", "delete"] }).notNull(),
      scope: text({ enum: ["all", "group", "own"] }).notNull(),
      /**
       * With `group`: 0 is its own group (n), +x the sub-groups down to x levels below (n+x), -x the
       * groups up to x levels above (n-x). At most 3 either way.
       */
      levels: smallint().notNull().default(0),
      createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [
      unique().on(table.roleId, table.tableName, table.action),
      check("scope_rules_levels", sql`${table.levels} between -3 and 3`),
      check("scope_rules_levels_group", sql`${table.scope} = 'group' or ${table.levels} = 0`),
    ],
  ),
);
