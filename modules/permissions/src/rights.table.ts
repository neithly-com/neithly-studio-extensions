import { defineTable } from "@repo/extension-sdk";
import { snakeCase, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { permissionsRoles } from "./roles.table";

/** What a role may do on a table. A right that is not here is refused. */
export const permissionsRights = defineTable(
  snakeCase.table(
    "permissions_rights",
    {
      id: uuid().primaryKey().defaultRandom(),
      roleId: uuid()
        .notNull()
        .references(() => permissionsRoles.id, { onDelete: "cascade" }),
      tableName: text().notNull(),
      /** `read`, `create`, `update` or `delete`. */
      action: text({ enum: ["read", "create", "update", "delete"] }).notNull(),
      createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [unique().on(table.roleId, table.tableName, table.action)],
  ),
);
