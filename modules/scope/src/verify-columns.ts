import { sql } from "drizzle-orm";

import type { Db } from "./context";
import { rowsOf } from "./rows";
import { columnsOf, parseCode, type ScopeSettings } from "./settings";

export type ColumnFact = { table: string; column: string; type: string };
type Kind = "owner" | "group";
export type ColumnProblem = { table: string; column: string; kind: Kind; message: string };

/** Types that hold the same ids, as the database names them: a number of any size, a text, or the same. */
const family = (type: string) =>
  ["int2", "int4", "int8"].includes(type)
    ? "number"
    : ["text", "varchar", "bpchar"].includes(type)
      ? "text"
      : type;

/** Which kinds of column the rules of a table use: "own" needs the owner column, "group" the group column. */
function needed(settings: ScopeSettings, table: string): Set<Kind> {
  const kinds = new Set<Kind>();
  for (const rules of [settings.rules, settings.profileRules]) {
    for (const byAction of Object.values(rules[table] ?? {})) {
      for (const code of Object.values(byAction)) {
        const scope = parseCode(code)?.scope;
        if (scope === "own") kinds.add("owner");
        if (scope === "group") kinds.add("group");
      }
    }
  }
  return kinds;
}

/** Whether a rule of any table says "their group". */
export const usesGroup = (settings: ScopeSettings) =>
  [...Object.keys(settings.rules), ...Object.keys(settings.profileRules)].some((table) =>
    needed(settings, table).has("group"),
  );

/**
 * What is wrong with the columns the rules rely on, from what the database says of them: the column is
 * not there, or its type is not the type of the id it must hold (the id of a person for the owner
 * column, the id of a group for the group column). Pure: `facts` are the columns of the database.
 */
export function judgeColumns(
  settings: ScopeSettings,
  facts: readonly ColumnFact[],
  idTypes: { owner: string | null; group: string | null },
): ColumnProblem[] {
  const problems: ColumnProblem[] = [];
  for (const [table, columns] of Object.entries(settings.tables)) {
    const used = needed(settings, table);
    for (const kind of ["owner", "group"] as const) {
      // A column no rule of the table uses is not asked for: a project without it starts in silence.
      if (!used.has(kind)) continue;
      const column = kind === "owner" ? columns.ownerColumn : columns.groupColumn;
      if (column === null) continue;
      const fact = facts.find((one) => one.table === table && one.column === column);
      const where = `Add the column to ${table}, or change the ${kind} column in the Scope tab (or tables.${table}.${kind}Column in data/scope.json for this table only).`;
      if (fact === undefined) {
        problems.push({
          table,
          column,
          kind,
          message: `${table} has no column "${column}" (the ${kind} column of Scope): the rules "${kind === "owner" ? "own" : "group"}" of ${table} give no row. ${where}`,
        });
        continue;
      }
      const wanted = idTypes[kind];
      if (wanted !== null && family(fact.type) !== family(wanted)) {
        problems.push({
          table,
          column,
          kind,
          message: `${table}.${column} is ${fact.type} but the id of a ${kind === "owner" ? "person" : "group"} is ${wanted}: the rules "${kind === "owner" ? "own" : "group"}" of ${table} give no row. Give the column the type of that id.`,
        });
      }
    }
  }
  return problems;
}

/** The settings with every column that failed taken out: a rule that needs one gives no row. */
export function withoutColumns(
  settings: ScopeSettings,
  problems: readonly ColumnProblem[],
): ScopeSettings {
  const tables = Object.fromEntries(
    Object.entries(settings.tables).map(([table, columns]) => {
      const failed = (kind: Kind) =>
        problems.some((one) => one.table === table && one.kind === kind);
      return [
        table,
        {
          ownerColumn: failed("owner") ? null : columns.ownerColumn,
          groupColumn: failed("group") ? null : columns.groupColumn,
        },
      ];
    }),
  );
  return { ...settings, tables };
}

/** The table and column that hold the id of a person and the id of a group. */
export type IdColumns = {
  owner: { table: string; column: string };
  group: { table: string; column: string };
};

/** The type the database gives to the id of the people and of the groups, `null` when it cannot be read. */
async function idTypes(db: Db, ids: IdColumns) {
  const wanted = [ids.owner, ids.group];
  const rows = rowsOf<{ table_name: string; column_name: string; udt_name: string }>(
    await db.execute(sql`
      select table_name, column_name, udt_name from information_schema.columns
      where table_schema = current_schema() and (${sql.join(
        wanted.map((id) => sql`(table_name = ${id.table} and column_name = ${id.column})`),
        sql` or `,
      )})`),
  );
  const typeOf = (id: { table: string; column: string }) =>
    rows.find((row) => row.table_name === id.table && row.column_name === id.column)?.udt_name ??
    null;
  return { owner: typeOf(ids.owner), group: typeOf(ids.group) };
}

/**
 * Reads the database once and says which columns of the rules are there with a fitting type. When the
 * database cannot answer, every column is taken out (the rules give no row) and the next call asks again:
 * nothing is ever opened by a read that failed. A column added later is seen after a restart, which a
 * deploy does.
 */
export async function verifyColumns(
  db: Db,
  settings: ScopeSettings,
  ids: IdColumns,
): Promise<{ settings: ScopeSettings; problems: ColumnProblem[]; answered: boolean }> {
  const tables = Object.keys(settings.tables);
  if (tables.length === 0) return { settings, problems: [], answered: true };
  try {
    const facts = rowsOf<{ table_name: string; column_name: string; udt_name: string }>(
      await db.execute(sql`
        select table_name, column_name, udt_name from information_schema.columns
        where table_schema = current_schema() and table_name in (${sql.join(
          tables.map((name) => sql`${name}`),
          sql`, `,
        )})`),
    ).map((row) => ({ table: row.table_name, column: row.column_name, type: row.udt_name }));
    const problems = judgeColumns(settings, facts, await idTypes(db, ids));
    return { settings: withoutColumns(settings, problems), problems, answered: true };
  } catch (error) {
    const none = Object.fromEntries(
      Object.keys(settings.tables).map((table) => [
        table,
        { ownerColumn: null, groupColumn: null },
      ]),
    );
    console.warn(
      `Scope: the columns of the rules could not be read from the database (${error instanceof Error ? error.message : String(error)}): the rules that need one give no row until it can.`,
    );
    return { settings: { ...settings, tables: none }, problems: [], answered: false };
  }
}

/**
 * The settings to answer a scope code on a table. Another extension holds the code, so no rule of the
 * file says which column it reads, and the table may have no rule at all: that column is verified here,
 * once for each table and scope. A column that is not there closes, with its line in the log, instead of
 * breaking the query. It takes the file as written, never the settings a failed read emptied: those
 * would be verified as "no column" and kept that way once the database is back.
 */
export function codeColumns(
  db: Db,
  file: () => ScopeSettings,
  ids: IdColumns,
  warn: (message: string) => void,
) {
  const asked = new Map<string, ReturnType<typeof verifyColumns>>();
  return async (table: string, code: string): Promise<ScopeSettings> => {
    const settings = file();
    const scope = parseCode(code)?.scope;
    if (scope === undefined || scope === "all") return settings;
    const key = `${scope} ${table}`;
    let verified = asked.get(key);
    if (verified === undefined) {
      const probe = {
        ...settings,
        tables: { [table]: columnsOf(settings, table) },
        rules: { [table]: { code: { row: code } } },
        profileRules: {},
      };
      verified = verifyColumns(db, probe, ids).then((result) => {
        for (const problem of result.problems) warn(problem.message);
        if (!result.answered) asked.delete(key);
        return result;
      });
      asked.set(key, verified);
    }
    return {
      ...settings,
      tables: { ...settings.tables, [table]: (await verified).settings.tables[table]! },
    };
  };
}
