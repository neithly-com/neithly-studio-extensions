import type { Action, Permissions } from "./permissions-file";

/** Which rows a right reaches: what Scope says, or all of them when Scope is not installed. */
export type Scope =
  | { kind: "all" }
  | { kind: "none" }
  | { kind: "own"; column: string; userId: string }
  | { kind: "group"; column: string; groups: string[] };

/** Who granted the right: the role, or the profiles whose grant counted (ADR 0092). */
export type GrantedBy = { by: "role" } | { by: "profiles"; profileIds: string[] };

/** What a person may do with a table: nothing, or an action over some rows. */
export type Access =
  | { allowed: false; reason: string }
  | { allowed: true; bypass: boolean; grantedBy: GrantedBy; scope: Scope };

/** What the core reads of the other extensions: `undefined` is "not installed". */
export type Services = {
  profiles?: {
    grant(question: {
      userId: string;
      roleId: string;
      table: string;
      action: Action;
    }): Promise<{ granted: boolean; profileIds: string[] }>;
  };
  scope?: {
    scopeOf(question: {
      userId: string;
      roleId: string;
      table: string;
      action: Action;
      grantedBy: GrantedBy;
    }): Promise<Scope>;
  };
};

const refused = (reason: string): Access => ({ allowed: false, reason });

/**
 * Can this person do this action on this table, and on which rows (ADR 0092)? The one answer the
 * blocks, the routes and the free functions all take, so that the role, the profiles and the scope
 * are never combined twice, and differently.
 *
 * Every doubt closes: a person with no role, an error of a service that is installed (the caller
 * lets it throw, and the answer is a refusal), a scope that says none. The order is the rule:
 * Admin passes (with `adminBypass`); a table the file does not protect is not under it; the role
 * wins when it writes a verdict, and a denial is final; with none, the profiles decide, and their
 * scope is theirs; without a grant, no.
 */
export async function accessOf(
  file: Permissions,
  role: { id: string; bypass: boolean } | null,
  services: Services,
  userId: string,
  table: string,
  action: Action,
): Promise<Access> {
  if (!role) return refused("The person has no role");
  if (role.bypass) {
    return { allowed: true, bypass: true, grantedBy: { by: "role" }, scope: { kind: "all" } };
  }
  if (!file.tables.includes(table)) {
    return { allowed: true, bypass: false, grantedBy: { by: "role" }, scope: { kind: "all" } };
  }
  let grantedBy: GrantedBy;
  const verdict = file.rules[table]?.[role.id]?.[action];
  if (verdict === "denied") return refused(`The role refuses ${action} on ${table}`);
  if (verdict === "granted") grantedBy = { by: "role" };
  else {
    const asked = await services.profiles?.grant({ userId, roleId: role.id, table, action });
    if (!asked?.granted) return refused(`No right to ${action} on ${table}`);
    grantedBy = { by: "profiles", profileIds: asked.profileIds };
  }
  const scope = services.scope
    ? await services.scope.scopeOf({ userId, roleId: role.id, table, action, grantedBy })
    : ({ kind: "all" } as const);
  if (scope.kind === "none") return refused(`No row of ${table} is within the scope`);
  return { allowed: true, bypass: false, grantedBy, scope };
}
