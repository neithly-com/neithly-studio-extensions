/** `own` and `group` need the Scope extension; without it a grant that names one is closed. */
export type GrantScope = "all" | "group" | "own";

/** A named permission: `orders.cancel`, the table it concerns (if any) and what it is for. */
export interface PermissionDefinition {
  /** Stable, made once, never changed: grants point at it, so a rename loses nothing. */
  id: string;
  /** What the code asks for: `can("orders.cancel", …)`. Lower case words joined by dots. */
  name: string;
  /** The table whose rows the scope applies to; no table, no scope. */
  table?: string;
  description?: string;
}

/** What a role writes about a permission: allow (with a scope), or deny. */
export type RoleGrant = { allow: true; scope?: GrantScope } | { allow: false };
/** What a profile writes: it only grants, never refuses. */
export interface ProfileGrant {
  scope?: GrantScope;
}

/** `data/named-permissions.json`: definitions and who holds them, by stable id (ADR 0092). */
export interface NamedRules {
  version: 1;
  permissions: PermissionDefinition[];
  /** role id → permission id → grant */
  roles: Record<string, Record<string, RoleGrant>>;
  /** profile id → permission id → grant */
  profiles: Record<string, Record<string, ProfileGrant>>;
}

export const emptyRules: NamedRules = { version: 1, permissions: [], roles: {}, profiles: {} };

const NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const SCOPES = ["all", "group", "own"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Reads and validates the file. Anything wrong throws a sentence that says where: the application
 * then refuses to start and the check of the project says the same, so a broken file never opens
 * anything (a right nobody can read is none).
 */
export function parseRules(text: string): NamedRules {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("named-permissions.json is not valid JSON");
  }
  if (!isRecord(raw) || raw.version !== 1) {
    throw new Error("named-permissions.json: version must be 1");
  }
  if (!Array.isArray(raw.permissions)) {
    throw new Error("named-permissions.json: permissions must be a list");
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  const permissions = raw.permissions.map((each: unknown, index) => {
    const where = `permissions[${index}]`;
    if (!isRecord(each)) throw new Error(`named-permissions.json: ${where} must be an object`);
    const { id, name, table, description } = each;
    if (typeof id !== "string" || id === "") throw new Error(`${where} needs an id`);
    if (typeof name !== "string" || !NAME.test(name)) {
      throw new Error(`${where}: name ${String(name)} must look like orders.cancel`);
    }
    if (ids.has(id)) throw new Error(`${where}: the id ${id} is used twice`);
    if (names.has(name)) throw new Error(`${where}: the name ${name} is used twice`);
    if (table !== undefined && (typeof table !== "string" || table === "")) {
      throw new Error(`${where}: table must be a name`);
    }
    if (description !== undefined && typeof description !== "string") {
      throw new Error(`${where}: description must be text`);
    }
    ids.add(id);
    names.add(name);
    return { id, name, table, description } as PermissionDefinition;
  });
  const byId = new Map(permissions.map((each) => [each.id, each]));

  const grants = (key: "roles" | "profiles", roles: boolean) => {
    const section = raw[key] ?? {};
    if (!isRecord(section)) throw new Error(`named-permissions.json: ${key} must be an object`);
    const out: Record<string, Record<string, never>> = {};
    for (const [holder, entries] of Object.entries(section)) {
      if (!isRecord(entries)) throw new Error(`${key}.${holder} must be an object`);
      const read: Record<string, unknown> = {};
      for (const [permissionId, grant] of Object.entries(entries)) {
        const permission = byId.get(permissionId);
        const where = `${key}.${holder}.${permissionId}`;
        if (!permission) throw new Error(`${where}: no permission has this id`);
        if (!isRecord(grant)) throw new Error(`${where} must be an object`);
        const allow = roles ? grant.allow : true;
        if (typeof allow !== "boolean") throw new Error(`${where}: allow must be true or false`);
        const scope = grant.scope;
        if (scope !== undefined) {
          if (typeof scope !== "string" || !SCOPES.includes(scope)) {
            throw new Error(`${where}: scope must be all, group or own`);
          }
          if (!allow) throw new Error(`${where}: a refusal has no scope`);
          if (scope !== "all" && permission.table === undefined) {
            throw new Error(`${where}: ${permission.name} has no table, so no scope`);
          }
        }
        read[permissionId] = roles ? (allow ? { allow, scope } : { allow }) : { scope };
      }
      out[holder] = read as Record<string, never>;
    }
    return out;
  };
  return {
    version: 1,
    permissions,
    roles: grants("roles", true) as NamedRules["roles"],
    profiles: grants("profiles", false) as NamedRules["profiles"],
  };
}
