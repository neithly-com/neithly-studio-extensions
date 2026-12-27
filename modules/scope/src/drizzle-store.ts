import { type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { type Db } from "./context";
import { groups } from "./groups.type";
import { MAX_LEVELS } from "./groups";
import { people } from "./people";
import { rowsOf } from "./rows";
import type { GroupStore } from "./resolve";
import { rulesOf, type ScopeSettings } from "./settings";
import { memberships } from "./memberships.type";
import { isHierarchical, sourceOf } from "./source";

/**
 * The rules come from `data/scope.json`, read once at start; the groups and their members from the
 * tables the project linked (ADR 0100), read at each request so that a project that links one later
 * needs no restart.
 */
export const drizzleStore = (db: Db, settings: ScopeSettings): GroupStore => ({
  protectedTable: (tableName) => settings.tables[tableName] ?? null,
  rulesOf: (who, tableName) => rulesOf(settings, who, tableName),

  async visibleGroups(userId, levels) {
    return expand(db, await groupsOf(db, userId), levels);
  },

  async expandGroups(groupIds, levels) {
    return sourceOf() === "none" ? [] : expand(db, [...groupIds], levels);
  },

  async membersOf(groupId) {
    const source = sourceOf();
    if (source === "none") return [];
    if (source === "table") {
      const table = memberships.table();
      if (table === undefined) return [];
      // The id of a person is the type of the table of people (a number, a uuid): read as text everywhere.
      const result = await db.execute(sql`
        select ${table.columns.person}::text as id from ${table.table}
        where ${table.columns.group}::text = ${groupId} and ${stillThere(table.columns.group)}`);
      return rowsOf<{ id: string }>(result).map((row) => row.id);
    }
    const result = await db.execute(sql`
      select ${people.columns.id}::text as id from ${people.table}
      where ${people.columns.group}::text = ${groupId}`);
    return rowsOf<{ id: string }>(result).map((row) => row.id);
  },
});

/**
 * The groups and the levels around them, one small indexed read per level (at most MAX_LEVELS), never
 * a recursion: a cycle in the table cannot loop, it only stops at the level asked.
 */
async function expand(db: Db, own: string[], levels: number): Promise<string[]> {
  if (own.length === 0 || levels === 0 || !isHierarchical()) return own;
  const { id, parent } = groups.columns;
  if (parent === undefined) return own;
  const found = new Set(own);
  let frontier = own;
  for (let level = 0; level < Math.min(Math.abs(levels), MAX_LEVELS) && frontier.length > 0; level += 1) {
    const list = sql.join(frontier.map((group) => sql`${group}`), sql`, `);
    const rows = rowsOf<{ id: string }>(
      await db.execute(
        levels > 0
          ? sql`select ${id}::text as id from ${groups.table} where ${parent}::text in (${list})`
          : sql`select ${parent}::text as id from ${groups.table} where ${id}::text in (${list}) and ${parent} is not null`,
      ),
    );
    frontier = rows.map((row) => row.id).filter((group) => !found.has(group));
    for (const group of frontier) found.add(group);
  }
  return [...found];
}

/**
 * Whether the group a row names is still a row of the table of groups. A table the project marked itself
 * may keep a row for a deleted group (no cascade): such a row gives no access, so a right never outlives
 * its group.
 */
const stillThere = (column: SQL | AnyPgColumn) =>
  sql`exists (select 1 from ${groups.table} where ${groups.columns.id}::text = ${column}::text)`;

/** The groups of a person themselves, from where the project says they are. */
async function groupsOf(db: Db, userId: string): Promise<string[]> {
  const source = sourceOf();
  if (source === "none") return [];
  if (source === "table") {
    const table = memberships.table();
    if (table === undefined) return [];
    const result = await db.execute(sql`
      select ${table.columns.group}::text as id from ${table.table}
      where ${table.columns.person}::text = ${userId} and ${stillThere(table.columns.group)}`);
    return rowsOf<{ id: string }>(result).map((row) => row.id);
  }
  const column = people.columns.group;
  if (column === undefined) return [];
  const result = await db.execute(sql`
    select ${column}::text as id from ${people.table}
    where ${people.columns.id}::text = ${userId} and ${column} is not null and ${stillThere(column)}`);
  return rowsOf<{ id: string }>(result).map((row) => row.id);
}
