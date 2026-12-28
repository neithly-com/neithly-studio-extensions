import { column, self, tableType } from "@neithly-com/sdk/table";
import { text } from "drizzle-orm/pg-core";

/**
 * The table of groups of the project (ADR 0100): the one the project marks with this type, or the one
 * Scope makes. The parent is optional: with it the groups form a tree, and a rule may reach the levels
 * below or above (n+x, n-x); without it the groups are flat.
 */
export const groups = tableType("Groups", {
  unique: true,
  columns: {
    name: column("Name", text()),
    parent: column("Parent", self(), { optional: true }),
  },
});
