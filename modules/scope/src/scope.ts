import { and, eq, inArray, getTableColumns, getTableName, type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn, AnyPgTable } from "drizzle-orm/pg-core";

import type { Db } from "./context";
import { drizzleStore } from "./drizzle-store";
import { type Action, allowsRow, type Decision, decide } from "./resolve";

/** Who asks: the person, as the guard gives them (`CurrentUser`). */
export type Person = { id: string };

const columnOf = (table: AnyPgTable, name: string): AnyPgColumn => {
  const found = Object.values(getTableColumns(table)).find((column) => column.name === name);
  // A column that is not there closes the query rather than breaking it: the rule cannot apply.
  if (found === undefined) throw new Error(`Scope: ${getTableName(table)} has no column ${name}`);
  return found;
};

/** The condition a decision puts on a table: add it to the `where` of a read, an update or a delete. */
export function conditionOf(table: AnyPgTable, decision: Decision): SQL {
  switch (decision.kind) {
    case "all":
      return sql`true`;
    case "none":
      return sql`false`;
    case "own":
      return eq(columnOf(table, decision.column), decision.userId);
    case "group":
      return inArray(columnOf(table, decision.column), [...decision.groups]);
  }
}

/**
 * The functions of Scope, over the database of the application. `scoped` is asynchronous: the groups
 * of a person come from the database, once per call.
 *
 * ```ts
 * const scope = scopeFor(db);
 * const mine = await db.select().from(orders).where(await scope.scoped(orders, user));
 * await db.update(orders).set(patch).where(and(eq(orders.id, id), await scope.scoped(orders, user, "update")));
 * ```
 */
export function scopeFor(db: Db) {
  const store = drizzleStore(db);
  const decision = (table: AnyPgTable, user: Person, action: Action) =>
    decide(store, user.id, getTableName(table), action);
  return {
    /** All, the group, the person's own or nothing: what the person reaches of the table for this action. */
    scopeOf: async (table: AnyPgTable, user: Person, action: Action = "read") =>
      (await decision(table, user, action)).kind,
    /** The condition to add to a query so that it touches only the rows in scope. */
    scoped: async (table: AnyPgTable, user: Person, action: Action = "read") =>
      conditionOf(table, await decision(table, user, action)),
    /** Whether one row is in scope: one query by primary key, with the condition. */
    inScope: async (table: AnyPgTable, user: Person, action: Action, id: string | number) => {
      const found = await decision(table, user, action);
      if (found.kind === "all") return true;
      if (found.kind === "none") return false;
      const key = Object.values(getTableColumns(table)).find((column) => column.primary);
      if (key === undefined) throw new Error(`Scope: ${getTableName(table)} has no primary key`);
      const [row] = await db
        .select({ one: sql<number>`1` })
        .from(table)
        .where(and(eq(key, id), conditionOf(table, found)))
        .limit(1);
      return row !== undefined;
    },
    /**
     * Whether a row to create, or the new values of one that changes, are inside the scope. The values
     * are named as the columns of the table are in the code. An update that does not touch the column
     * that says whose a row is leaves the row where it was, which the condition of the update already
     * checked.
     */
    canWrite: async (
      table: AnyPgTable,
      user: Person,
      action: "create" | "update",
      values: Record<string, unknown>,
    ) => {
      const found = await decision(table, user, action);
      if (found.kind === "all" || found.kind === "none") return found.kind === "all";
      const byName: Record<string, unknown> = {};
      for (const [key, column] of Object.entries(getTableColumns(table))) {
        if (key in values) byName[column.name] = values[key];
      }
      if (action === "update" && !(found.column in byName)) return true;
      return allowsRow(found, byName);
    },
  };
}
