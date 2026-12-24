import { NO_GROUPS, type ScopeSettings } from "./settings";
import type { Action } from "./resolve";

/** What Scope reads of the files of the core and of Profiles: who holds which rights on which tables. */
export type RightsHolder = { id: string; rights?: Record<string, readonly Action[]> };
export type RightsFiles = {
  /** `roles` of `data/permissions.json`. */
  roles: readonly RightsHolder[];
  /** `profiles` of `data/profiles.json`; none when Profiles is not installed. */
  profiles?: readonly RightsHolder[];
};

type Rules = ScopeSettings["rules"];

/**
 * The file written when Scope is added to a project that already has rights. Without a rule a
 * protected table is closed, so adding Scope would take every row from everyone at once: this writes
 * "all" for each right that exists, in the changes of the branch where the person sees it, so that
 * nothing changes until they narrow a scope themselves. The roles and profiles with no right on a
 * table get no rule: they had no row before either.
 */
export function settingsForExistingRights(files: RightsFiles): ScopeSettings {
  const tables: ScopeSettings["tables"] = {};
  const collect = (holders: readonly RightsHolder[]): Rules => {
    const rules: Rules = {};
    for (const holder of holders) {
      for (const [table, actions] of Object.entries(holder.rights ?? {})) {
        if (actions.length === 0) continue;
        tables[table] = { ownerColumn: null, groupColumn: null };
        (rules[holder.id] ??= {})[table] = { row: { scope: "all" } };
      }
    }
    return rules;
  };
  const rules = collect(files.roles);
  return { version: 1, groups: NO_GROUPS, tables, rules, profileRules: collect(files.profiles ?? []) };
}

export type RightWithoutScope = { holder: "role" | "profile"; id: string; table: string; action: Action };

/**
 * The rights granted on a protected table with no scope at all (neither for the action nor for the
 * line): they give no row. They come only from a file edited by hand, since a screen writes a right
 * and its scope together; the screen and `check` name each one.
 */
export function rightsWithoutScope(files: RightsFiles, settings: ScopeSettings): RightWithoutScope[] {
  const found: RightWithoutScope[] = [];
  const scan = (holders: readonly RightsHolder[], rules: Rules, kind: "role" | "profile") => {
    for (const holder of holders) {
      for (const [table, actions] of Object.entries(holder.rights ?? {})) {
        if (settings.tables[table] === undefined) continue;
        const written = rules[holder.id]?.[table] ?? {};
        for (const action of actions) {
          if (written[action] === undefined && written["row"] === undefined) {
            found.push({ holder: kind, id: holder.id, table, action });
          }
        }
      }
    }
  };
  scan(files.roles, settings.rules, "role");
  scan(files.profiles ?? [], settings.profileRules, "profile");
  return found;
}
