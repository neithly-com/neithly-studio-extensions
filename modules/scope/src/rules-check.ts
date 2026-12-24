import { MAX_LEVELS } from "./groups";
import type { Rule } from "./resolve";

export type RuleRefusal = "unknown-action" | "unknown-scope" | "levels" | "no-groups" | "no-column";

/**
 * Whether a rule may be saved. `groupsOn` says if the groups are set up, and `columns` the columns
 * the table has to say whose a row is: a scope the table cannot express is refused, so that it is
 * not saved to be closed at the first request without a word.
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

