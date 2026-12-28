import type { ScopeSettings } from "./settings";
import { usesGroup } from "./verify-columns";

/** What a project does when its rules say "their group" and no person has a group. */
export const NO_GROUP_MESSAGE =
  'Scope: a rule uses "group" but no group is linked to the people, so that rule gives no row. Link the column "Group" of the people table, or a table of memberships, on the page of the tables.';

const KEY = "neithly-com--scope";

/**
 * Whether `packages/db/src/table-types.ts` links where the groups of a person come from: a column
 * "Group" given for Scope, or a table typed as memberships. Read as text, since a check runs the
 * extension without the project's code; a change by hand that keeps this shape is read the same.
 */
export function groupLinked(tableTypes: string): boolean {
  if (tableTypes.includes(`"${KEY}:memberships"`)) return true;
  const entry = new RegExp(`"${KEY}"\\s*:\\s*\\{([^}]*)\\}`, "g");
  for (const [, columns] of tableTypes.matchAll(entry)) {
    if (/(^|[\s,{])"?group"?\s*:/.test(columns ?? "")) return true;
  }
  return false;
}

/** The sentence to say when the rules need a group and none is linked, else nothing. */
export const noGroupProblem = (settings: ScopeSettings, linked: boolean) =>
  usesGroup(settings) && !linked ? NO_GROUP_MESSAGE : undefined;
