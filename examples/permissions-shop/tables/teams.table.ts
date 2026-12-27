import { text, snakeCase } from "drizzle-orm/pg-core";

/** The groups of the shop: mark this table with the type Groups when Scope is added (Name: name, Parent: parent_id). */
export const teamsTable = snakeCase.table("teams", {
  id: text().primaryKey(),
  name: text().notNull(),
  parent_id: text(),
});
