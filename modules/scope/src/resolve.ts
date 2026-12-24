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
export type Role = { id: string; system: boolean };

/** What the answer needs of the database. */
export interface ScopeStore {
  /** The protected table, or null when Scope does not protect it. */
  protectedTable(tableName: string): Promise<ProtectedTable | null>;
  /** The one role of the person, or null. */
  roleOf(userId: string): Promise<Role | null>;
  /** The rules of a role on a table. */
  rulesOf(roleId: string, tableName: string): Promise<Rule[]>;
  /** The ids of the groups the person sees: their own and the levels asked, once for the request. */
  visibleGroups(userId: string, levels: number): Promise<string[]>;
}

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
 * column, no group column) or no group to see: none. An Admin (a system role) passes over every
 * rule.
 */
export async function decide(
  store: ScopeStore,
  userId: string,
  tableName: string,
  action: Action,
): Promise<Decision> {
  const table = await store.protectedTable(tableName);
  if (table === null) return { kind: "all" };
  const role = await store.roleOf(userId);
  if (role === null) return NONE;
  if (role.system) return { kind: "all" };
  const rules = await store.rulesOf(role.id, tableName);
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
