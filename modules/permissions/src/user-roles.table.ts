import { defineTable } from "@repo/extension-sdk";
import { snakeCase, text, timestamp } from "drizzle-orm/pg-core";

import { people } from "./people";

/**
 * The one role of a person, by the id of their row in the table of people (ADR 0100): the row goes, the
 * role goes with it. The role is its stable id in `data/permissions.json`, never its name: a rename loses
 * no one. The roles themselves are a file, which can change from one environment to the next.
 */
export const permissionsUserRoles = defineTable(
  snakeCase.table("permissions_user_roles", {
    userId: people.link().primaryKey(),
    roleId: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);
