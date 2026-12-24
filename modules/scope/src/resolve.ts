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

/** A role (`r_7k2f`) or a profile (`p_seller`), by the stable id of the file of the core or of Profiles. */
export type Holder = { kind: "role" | "profile"; id: string };

/** What the answer needs of the settings file and of the database. */
export interface ScopeStore {
  /** The protected table, or null when Scope does not protect it. */
  protectedTable(tableName: string): ProtectedTable | null;
  /** The rules of a role or of a profile on a table. */
  rulesOf(who: Holder, tableName: string): Rule[];
  /** The ids of the groups the person sees: their own and the levels asked, once for the request. */
  visibleGroups(userId: string, levels: number): Promise<string[]>;
}

/**
 * Where the right the core granted comes from. The role wins (ADR 0092): when the role writes a verdict
 * for the table and the action, its scope is the one. Only when the role writes none do the profiles
 * decide, and then `profileIds` are those of the profiles whose grant counted.
 */
export type GrantedBy = { by: "role" } | { by: "profiles"; profileIds: readonly string[] };

/** Who asks, and what for. `bypass` is worked out by the Permissions core: an Admin, and the option on. */
export type Question = {
  userId: string;
  /** The one role of the person, by its id in `data/permissions.json`; null when they have none. */
  roleId: string | null;
  table: string;
  action: Action;
  bypass: boolean;
  /** Absent means the role, as before Profiles existed. */
  grantedBy?: GrantedBy;
};

/** Which rows of a table a person reaches for an action. Anything not said is `none`: closed. */
export type Decision =
  | { kind: "all" }
  | { kind: "none" }
  | { kind: "own"; column: string; userId: string }
  | { kind: "group"; column: string; groups: readonly string[] }
  /** The rows of any of them: the scopes of several profiles add up. */
  | { kind: "any"; of: readonly Decision[] };

const NONE: Decision = { kind: "none" };

/** What a scope (a rule already read) gives on a table: the shared end of every question. */
async function applyScope(
  store: ScopeStore,
  table: ProtectedTable,
  userId: string,
  rule: Pick<Rule, "scope" | "levels">,
): Promise<Decision> {
  if (rule.scope === "all") return { kind: "all" };
  if (rule.scope === "own") {
    return table.ownerColumn === null ? NONE : { kind: "own", column: table.ownerColumn, userId };
  }
  if (table.groupColumn === null) return NONE;
  const groups = await store.visibleGroups(userId, rule.levels);
  return groups.length === 0 ? NONE : { kind: "group", column: table.groupColumn, groups };
}

/** The scope of one holder on a table: an action wins over the line, no rule is none. */
async function decideFor(
  store: ScopeStore,
  table: ProtectedTable,
  who: Holder,
  question: Question,
): Promise<Decision> {
  const rules = store.rulesOf(who, question.table);
  const rule = rules.find((it) => it.action === question.action) ?? rules.find((it) => it.action === "row");
  return rule === undefined ? NONE : applyScope(store, table, question.userId, rule);
}

/**
 * The rows a person reaches under a scope given as a code (`own`, `group+1`), for an extension that
 * holds its own scopes, such as the named permissions: the rules of roles and profiles are not read.
 * A table Scope does not protect is not narrowed; a code that says nothing is closed.
 */
export async function decideCode(
  store: ScopeStore,
  question: { userId: string; table: string; code: string },
  parse: (code: string) => Pick<Rule, "scope" | "levels"> | null,
): Promise<Decision> {
  const table = store.protectedTable(question.table);
  if (table === null) return { kind: "all" };
  const rule = parse(question.code);
  return rule === null ? NONE : applyScope(store, table, question.userId, rule);
}

/** The scopes of several profiles add up, as their rights do: all wins, nothing adds nothing. */
export function union(decisions: readonly Decision[]): Decision {
  if (decisions.some((one) => one.kind === "all")) return { kind: "all" };
  const open = decisions.filter((one) => one.kind !== "none");
  if (open.length === 0) return NONE;
  return open.length === 1 ? open[0]! : { kind: "any", of: open };
}

/**
 * What the person reaches. A protected table with no rule, no role, a scope the table cannot express
 * (no owner column, no group column) or no group to see: none. `bypass` passes over every rule.
 *
 * A right that comes from profiles takes the scope the PROFILES write (`profileRules` of the file),
 * never the role's, and never a widening: a profile with no rule for the table gives the right and no
 * row, which is closed, as a role with no rule is. Several profiles add up (`union`).
 */
export async function decide(store: ScopeStore, question: Question): Promise<Decision> {
  const table = store.protectedTable(question.table);
  if (table === null) return { kind: "all" };
  if (question.bypass) return { kind: "all" };
  const granted = question.grantedBy ?? { by: "role" };
  if (granted.by === "profiles") {
    const each = await Promise.all(
      granted.profileIds.map((id) => decideFor(store, table, { kind: "profile", id }, question)),
    );
    return union(each);
  }
  if (question.roleId === null) return NONE;
  return decideFor(store, table, { kind: "role", id: question.roleId }, question);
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
    case "any":
      return decision.of.some((one) => allowsRow(one, values));
    case "group": {
      const value = values[decision.column];
      return (typeof value === "string" || typeof value === "number") && decision.groups.includes(String(value));
    }
  }
}
