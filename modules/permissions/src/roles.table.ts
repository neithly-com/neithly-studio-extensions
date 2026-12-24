import { defineTable } from "@repo/extension-sdk";
import { boolean, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * The roles of the application. Admin is made by the extension, is a system role and is never
 * deleted; one role is the default, given to a new person, and it is never Admin.
 */
export const permissionsRoles = defineTable(
  snakeCase.table("permissions_roles", {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull().unique(),
    /** Made by the extension: not deletable, and Admin passes every rule. */
    system: boolean().notNull().default(false),
    /** The role a new person gets. Exactly one role is the default. */
    isDefault: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);
