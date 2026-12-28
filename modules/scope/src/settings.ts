import { MAX_LEVELS } from "./groups";
import { isIdentifier } from "./identifier";
import type { Action, Holder, ProtectedTable, Rule, RuleScope } from "./resolve";

/**
 * `data/scope.json`: the rules of Scope, a file of the project like those of the core, so that they go
 * from Dev to Production by a merge. Roles are keyed by their stable id in `data/permissions.json` (`r_7k2f`), not by name: a renamed role loses no one, and an id is a name in a file, not a row of one database.
 * The groups are the project's own tables (ADR 0100), linked when Scope is added: nothing about them is written here.
 */
export type ScopeSettings = {
  version: 1;
  /**
   * The column that says whose a row is, and the one that says its group, the same name on every table
   * that has a rule: one setting of the Scope tab, not one per table. Empty: no column, so no row.
   */
  ownerColumn?: string | null;
  groupColumn?: string | null;
  /**
   * The exceptions, written by hand: a table whose columns are named otherwise (an existing database).
   * A table needs neither a place here nor a rule to be protected: every table the core asks about is.
   */
  tables: Record<string, ProtectedTable>;
  /** By table, then role id, then action. */
  rules: RulesByTable;
  /** The same for the rights a profile gives; none is no rule, which is closed. */
  profileRules: RulesByTable;
};

/**
 * A scope as one value, since a cell of the grid writes one value: `all`, `own`, `group` (n), `group+2`
 * (n+2, the sub-groups down to 2 levels), `group-1` (n-1, the group and the one above).
 */
export type ScopeCode = string;
/** By table, then role or profile id, then action: the order of `data/permissions.json` and `data/profiles.json`. */
type RulesByTable = Record<string, Record<string, Partial<Record<"row" | Action, ScopeCode>>>>;

const CODE = /^(all|own|group([+-][1-3])?)$/;

/** The scope and levels a code says, or null for a code that says none. */
export function parseCode(code: unknown): { scope: RuleScope; levels: number } | null {
  if (typeof code !== "string" || !CODE.test(code)) return null;
  if (code === "all" || code === "own") return { scope: code, levels: 0 };
  return { scope: "group", levels: code === "group" ? 0 : Number(code.slice(5)) };
}

/** The code of a scope and its levels. */
export const codeOf = (scope: RuleScope, levels = 0): ScopeCode =>
  scope === "group" && levels !== 0 ? `group${levels > 0 ? "+" : ""}${levels}` : scope;

export type RuleRefusal = "unknown-action" | "unknown-scope" | "levels" | "no-groups" | "no-column";

/**
 * Whether a rule may be written. A scope the table or the groups cannot carry out is refused, so
 * that it is not saved to be closed at the first request without a word.
 */
export function checkRule(
  rule: Rule,
  context: { groupsOn: boolean; ownerColumn: string | null; groupColumn: string | null },
): RuleRefusal | null {
  if (!["row", "read", "create", "update", "delete"].includes(rule.action)) return "unknown-action";
  if (!["all", "group", "own"].includes(rule.scope)) return "unknown-scope";
  if (!Number.isInteger(rule.levels) || Math.abs(rule.levels) > MAX_LEVELS) return "levels";
  if (rule.scope !== "group" && rule.levels !== 0) return "levels";
  if (rule.scope === "group" && !context.groupsOn) return "no-groups";
  if (rule.scope === "group" && context.groupColumn === null) return "no-column";
  if (rule.scope === "own" && context.ownerColumn === null) return "no-column";
  return null;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * What is wrong with a document, one line each with the path; empty when it is sound. `roleIds`,
 * when the core's file is at hand, adds a line for a rule of a role that does not exist. Used before
 * a screen writes the file, by the check of the project, and at start (a bad file refuses to start).
 */
export function settingsProblems(
  doc: unknown,
  roleIds?: readonly string[],
  profileIds?: readonly string[],
  /** Whether the project has groups. A file alone cannot tell: unknown is taken as yes. */
  groupsOn = true,
): string[] {
  return settingsFaults(doc, roleIds, profileIds, groupsOn).map((fault) => fault.line);
}

/**
 * A rule that is written but cannot give a row: its table has no column that says whose a row is (or which group).
 * It gives no row (closed) and the application still starts, with a warning; any
 * other fault of the file refuses to start. `message` is what the warning and the check both say.
 */
export type ClosedRule = { table: string; path: string; message: string };

const closedMessage = (table: string, path: string, scope: string) => {
  const owner = scope === "own";
  return (
    `${path} gives "${scope}" rows of ${table} but Scope has no ${owner ? "owner" : "group"} column to read: ` +
    `set the ${owner ? "owner" : "group"} column in the Scope tab (or tables.${table}.${owner ? "ownerColumn" : "groupColumn"} ` +
    `in data/scope.json for this table only). Until then the rule gives no row.`
  );
};

export type Fault = { line: string; closed?: ClosedRule };

/** The faults of a document: each line with its path, and for the two that only close a rule, what it says. */
export function settingsFaults(
  doc: unknown,
  roleIds?: readonly string[],
  profileIds?: readonly string[],
  groupsOn = true,
): Fault[] {
  if (!isObject(doc)) return [{ line: "The document is not an object" }];
  const problems: Fault[] = [];
  const add = (line: string, closed?: ClosedRule) =>
    problems.push(closed === undefined ? { line } : { line, closed });
  if (doc["version"] !== 1) add("version: must be 1");
  const tables = doc["tables"];
  const tableColumns: Record<string, { ownerColumn: string | null; groupColumn: string | null }> =
    {};
  const global = (name: "ownerColumn" | "groupColumn") => {
    // A field the person emptied is no column, not a fault.
    const value = doc[name] === "" ? null : (doc[name] ?? null);
    if (value !== null && !isIdentifier(value)) add(`${name}: not a valid column name`);
    return isIdentifier(value) ? value : null;
  };
  const globalColumns = { ownerColumn: global("ownerColumn"), groupColumn: global("groupColumn") };
  if (!isObject(tables)) add("tables: missing");
  else {
    for (const [name, columns] of Object.entries(tables)) {
      if (!isIdentifier(name)) add(`tables.${name}: not a valid table name`);
      if (!isObject(columns)) {
        add(`tables.${name}: an object with ownerColumn and groupColumn`);
        continue;
      }
      const owner = columns["ownerColumn"] === "" ? null : (columns["ownerColumn"] ?? null);
      const group = columns["groupColumn"] === "" ? null : (columns["groupColumn"] ?? null);
      if (owner !== null && !isIdentifier(owner))
        add(`tables.${name}.ownerColumn: not a valid column name`);
      if (group !== null && !isIdentifier(group))
        add(`tables.${name}.groupColumn: not a valid column name`);
      tableColumns[name] = {
        ownerColumn: isIdentifier(owner) ? owner : globalColumns.ownerColumn,
        groupColumn: isIdentifier(group) ? group : globalColumns.groupColumn,
      };
    }
  }
  const checkRules = (
    name: "rules" | "profileRules",
    known: readonly string[] | undefined,
    what: string,
  ) => {
    const rules = doc[name];
    if (!isObject(rules)) {
      // Older files have no profileRules: none is no rule, which is closed.
      if (name === "rules" || rules !== undefined) add(`${name}: missing`);
      return;
    }
    for (const [table, byHolder] of Object.entries(rules)) {
      const columns = Object.hasOwn(tableColumns, table) ? tableColumns[table]! : globalColumns;
      if (!isObject(byHolder)) {
        add(`${name}.${table}: an object by ${what} id`);
        continue;
      }
      for (const [holder, byAction] of Object.entries(byHolder)) {
        if (known !== undefined && !known.includes(holder))
          add(`${name}.${table}.${holder}: no such ${what} id`);
        if (!isObject(byAction)) {
          add(`${name}.${table}.${holder}: an object by action`);
          continue;
        }
        for (const [action, one] of Object.entries(byAction)) {
          const where = `${name}.${table}.${holder}.${action}`;
          const parsed = parseCode(one);
          if (parsed === null) {
            add(`${where}: a scope is all, own, group, or group+1 to group+3 / group-1 to group-3`);
            continue;
          }
          const refusal = checkRule(
            { action: action as Rule["action"], ...parsed },
            { groupsOn, ownerColumn: columns.ownerColumn, groupColumn: columns.groupColumn },
          );
          if (refusal === "no-column") {
            add(`${where}: ${refusal}`, {
              table,
              path: where,
              message: closedMessage(table, where, parsed.scope),
            });
          } else if (refusal !== null) add(`${where}: ${refusal}`);
        }
      }
    }
  };
  checkRules("rules", roleIds, "role");
  checkRules("profileRules", profileIds, "profile");
  return problems;
}

/** The rules of a document that give no row, with what to tell the person (warning and check say the same). */
export function closedRules(doc: unknown): ClosedRule[] {
  return settingsFaults(doc).flatMap((fault) => (fault.closed === undefined ? [] : [fault.closed]));
}

/**
 * Reads a document: sound or it throws, which is how an application refuses to start on a bad file.
 * The one exception is a rule that cannot give a row (no column to read): it is kept
 * closed, its table is protected with no column so that it can never open, and `closed` says what to
 * warn about. Nothing else is tolerated.
 */
export function readSettings(source: string): { settings: ScopeSettings; closed: ClosedRule[] } {
  let doc: unknown;
  try {
    doc = JSON.parse(source);
  } catch {
    throw new Error("data/scope.json is not valid JSON");
  }
  const faults = settingsFaults(doc);
  const fatal = faults.filter((fault) => fault.closed === undefined);
  if (fatal.length > 0)
    throw new Error(`data/scope.json is not valid: ${fatal.map((fault) => fault.line).join("; ")}`);
  const settings = doc as Omit<ScopeSettings, "profileRules"> & { profileRules?: RulesByTable };
  // The columns of the tables the file names, resolved here so that they can be checked in the database at start.
  const { tables, profileRules = {}, rules } = settings;
  const effective: Record<string, ProtectedTable> = {};
  const named = new Set([
    ...Object.keys(tables),
    ...Object.keys(rules ?? {}),
    ...Object.keys(profileRules),
  ]);
  for (const table of named) {
    effective[table] = {
      ownerColumn: tables[table]?.ownerColumn || settings.ownerColumn || null,
      groupColumn: tables[table]?.groupColumn || settings.groupColumn || null,
    };
  }
  return {
    settings: { ...settings, tables: effective, profileRules },
    closed: faults.flatMap((fault) => (fault.closed === undefined ? [] : [fault.closed])),
  };
}

export const parseSettings = (source: string): ScopeSettings => readSettings(source).settings;

/**
 * The columns of a table, from settings already read. Every table has an answer, with or without a rule:
 * none is left unprotected, which would give every row. A table already resolved is taken as it is: a
 * column that is null there was not found in the database, and the common one must not bring it back.
 */
export function columnsOf(
  settings: Pick<ScopeSettings, "ownerColumn" | "groupColumn" | "tables">,
  table: string,
): ProtectedTable {
  if (Object.hasOwn(settings.tables, table)) return settings.tables[table]!;
  return { ownerColumn: settings.ownerColumn || null, groupColumn: settings.groupColumn || null };
}

/** The rules of a role on a table, as the resolver reads them. */
export function rulesOf(settings: ScopeSettings, who: Holder, table: string): Rule[] {
  const byAction =
    (who.kind === "role" ? settings.rules : settings.profileRules)[table]?.[who.id] ?? {};
  return Object.entries(byAction).flatMap(([action, code]) => {
    const parsed = parseCode(code);
    return parsed === null ? [] : [{ action: action as Rule["action"], ...parsed }];
  });
}
