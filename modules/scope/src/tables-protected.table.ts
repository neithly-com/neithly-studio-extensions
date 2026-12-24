import { defineTable } from "@repo/extension-sdk";
import { snakeCase, text } from "drizzle-orm/pg-core";

/**
 * The tables Scope protects, and which of their columns says whose a row is. A table that is here
 * is closed to a role that has no rule for it; a table that is not here is not Scope's business.
 */
export const scopeTables = defineTable(
  snakeCase.table("scope_tables", {
    tableName: text().primaryKey(),
    /** The column that holds the id of the person a row belongs to ("the ones of the person"). */
    ownerColumn: text(),
    /** The column that holds the group of a row. */
    groupColumn: text(),
  }),
);
