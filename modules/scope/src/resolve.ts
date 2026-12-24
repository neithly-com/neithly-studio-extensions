/**
 * What a person sees of a table (ADR 0092, the extension Scope). Pure: the questions it asks of the
 * database are the `ScopeStore`, so that the rules are tested with no database, and the SQL by the
 * integration tests with a real one.
 */
export type Action = "read" | "create" | "update" | "delete";
export type RuleScope = "all" | "group" | "own";
export type Rule = {
  action: "row" | Action;
  scope: RuleScope;
  /** With `group`: 0 own group, +x below, -x above. */
  levels: number;
};

export type ProtectedTable = { ownerColumn: string | null; groupColumn: string | null };

/** What the answer needs of the settings file and of the database. */
export interface ScopeStore {
  /** The protected table, or null when Scope does not protect it. */
  protectedTable(tableName: string): ProtectedTable | null;
  /** The rules of a role, by its stable id (`r_7k2f`, the id of the file of the core), on a table. */
  rulesOf(roleId: string, tableName: string): Rule[];
  /** The ids of the groups the person sees: their own and the levels asked, once for the request. */
  visibleGroups(userId: string, levels: number): Promise<string[]>;
}

/** Who asks, and what for. `bypass` is worked out by the Permissions core: an Admin, and the option on. */
export type Question = {
  userId: string;
  /** The one role of the person, by its id in `data/permissions.json`; null when they have none. */
  roleId: string | null;
  table: string;
  action: Action;
  bypass: boolean;
};

/** Which rows of a table a person reaches for an action. Anything not said is `none`: closed. */
export type Decision =
  | { kind: "all" }
  | { kind: "none" }
  | { kind: "own"; column: string; userId: string }
  | { kind: "group"; column: string; groups: readonly string[] };

const NONE: Decision = { kind: "none" };

/**
 * The scope of an action wins over the scope of the line; without one the action takes the line's.
 * A protected table with no rule for the role, no role, a scope the table cannot express (no owner
 * column, no group column) or no group to see: none. `bypass` passes over every rule.
 */
export async function decide(store: ScopeStore, question: Question): Promise<Decision> {
  const { userId, roleId, table: tableName, action } = question;
  const table = store.protectedTable(tableName);
  if (table === null) return { kind: "all" };
  if (question.bypass) return { kind: "all" };
  if (roleId === null) return NONE;
  const rules = store.rulesOf(roleId, tableName);
  const rule = rules.find((it) => it.action === action) ?? rules.find((it) => it.action === "row");
  if (rule === undefined) return NONE;
  if (rule.scope === "all") return { kind: "all" };
  if (rule.scope === "own") {
    return table.ownerColumn === null ? NONE : { kind: "own", column: table.ownerColumn, userId };
  }
  if (table.groupColumn === null) return NONE;
  const groups = await store.visibleGroups(userId, rule.levels);
  return groups.length === 0 ? NONE : { kind: "group", column: table.groupColumn, groups };
}

/**
 * Whether a row to create or to change into this one is inside the decision: a person who only
 * reaches their own rows cannot make a row for someone else, nor hand one of theirs away. A column
 * the values do not hold cannot be checked: refused.
 */
export function allowsRow(decision: Decision, values: Record<string, unknown>): boolean {
  switch (decision.kind) {
    case "all":
      return true;
    case "none":
      return false;
    case "own":
      return values[decision.column] === decision.userId;
    case "group": {
      const value = values[decision.column];
      return (typeof value === "string" || typeof value === "number") && decision.groups.includes(String(value));
    }
  }
}
