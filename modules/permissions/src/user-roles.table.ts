import { defineTable } from "@repo/extension-sdk";
import { snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { permissionsRoles } from "./roles.table";

/** The one role of a person, by the id the sign-in module gave them (`auth_users.id`). */
export const permissionsUserRoles = defineTable(
  snakeCase.table("permissions_user_roles", {
    userId: text().primaryKey(),
    // Restrict: a role in use cannot be deleted from under its people.
    roleId: uuid()
      .notNull()
      .references(() => permissionsRoles.id, { onDelete: "restrict" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);
