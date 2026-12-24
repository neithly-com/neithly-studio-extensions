/** The right a role may have on a protected table. */
export const ACTIONS = ["read", "create", "update", "delete"] as const;
export type Action = (typeof ACTIONS)[number];

export interface RoleEntry {
  /** Stable: made once, never changed. The database holds this, never the name. */
  id: string;
  /** Readable, and the one the code of the project uses: it may be renamed. */
  name: string;
  system?: boolean;
  rights?: Record<string, Action[]>;
  /**
   * Where the role stands in the tree of the roles (the id of the role above it). Admin is the root
   * and has none. A role gives and takes away the roles placed below it, never its own nor one above
   * it or on another branch. It changes no right on the data: nothing is inherited.
   */
  parent?: string;
  /**
   * The profiles (`p_…`) a person of this role may give to someone, or take away. Empty unless
   * written; Admin may give any. It says nothing of what a profile allows.
   */
  canGive?: string[];
}

/** `data/permissions.json`, as read: the roles always hold Admin, whatever the file says. */
export interface Permissions {
  version: 1;
  adminBypass: boolean;
  defaultRole: string;
  tables: string[];
  roles: RoleEntry[];
}

export const ADMIN_ID = "r_admin";
const ID = /^r_[a-z0-9_]{1,40}$/;
const NAME = /^[A-Za-z][A-Za-z0-9 _-]{0,39}$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Reads and checks the document. Every problem is listed, and a document with one is refused whole:
 * the application does not start on it, so an error never opens a right (ADR 0092).
 */
export function readPermissions(text: string): { permissions: Permissions } | { problems: string[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { problems: ["The file is not JSON"] };
  }
  if (!isObject(raw)) return { problems: ["The file is not an object"] };
  const problems: string[] = [];
  if (raw.version !== 1) problems.push("version must be 1");
  if (typeof raw.adminBypass !== "boolean") problems.push("adminBypass must be true or false");
  const tables = Array.isArray(raw.tables) && raw.tables.every((t) => typeof t === "string");
  if (!tables) problems.push("tables must be a list of table names");
  const roles: RoleEntry[] = [];
  if (!Array.isArray(raw.roles)) problems.push("roles must be a list");
  else {
    for (const entry of raw.roles) {
      if (!isObject(entry) || typeof entry.id !== "string" || !ID.test(entry.id)) {
        problems.push("each role needs an id like r_7k2f");
        continue;
      }
      if (typeof entry.name !== "string" || !NAME.test(entry.name)) {
        problems.push(`role ${entry.id}: its name is missing or not a name`);
        continue;
      }
      let canGive: string[] | undefined;
      if (entry.canGive !== undefined) {
        const ok =
          Array.isArray(entry.canGive) &&
          entry.canGive.every((id) => typeof id === "string" && /^p_[a-z0-9_]{1,40}$/.test(id));
        if (!ok) problems.push(`role ${entry.id}: canGive is a list of profile ids (p_…)`);
        else canGive = [...new Set(entry.canGive as string[])];
      }
      const rights: Record<string, Action[]> = {};
      if (entry.rights !== undefined) {
        const given = entry.rights;
        if (!isObject(given)) problems.push(`role ${entry.id}: rights must be an object`);
        else {
          for (const [table, actions] of Object.entries(given)) {
            const ok =
              Array.isArray(actions) && actions.every((a) => (ACTIONS as readonly unknown[]).includes(a));
            if (!ok) problems.push(`role ${entry.id}: the rights on ${table} are not read, create, update or delete`);
            else if (tables && !(raw.tables as string[]).includes(table)) {
              problems.push(`role ${entry.id}: ${table} is not a protected table`);
            } else rights[table] = [...new Set(actions as Action[])];
          }
        }
      }
      roles.push({
        id: entry.id,
        name: entry.name,
        ...(entry.system === true && { system: true }),
        ...(Object.keys(rights).length > 0 && { rights }),
        ...(typeof entry.parent === "string" && { parent: entry.parent }),
        ...(canGive && canGive.length > 0 && { canGive }),
      });
    }
  }
  const ids = roles.map((role) => role.id);
  if (new Set(ids).size !== ids.length) problems.push("two roles have the same id");
  const names = roles.map((role) => role.name.toLowerCase());
  if (new Set(names).size !== names.length) problems.push("two roles have the same name");
  // Admin always exists: a file that leaves it out is completed, never refused for it.
  if (!ids.includes(ADMIN_ID)) roles.unshift({ id: ADMIN_ID, name: "Admin", system: true });
  // The tree: every role but Admin stands below another, by default below Admin; no cycle.
  for (const role of roles) {
    if (role.id === ADMIN_ID) {
      delete role.parent;
      continue;
    }
    role.parent ??= ADMIN_ID;
    if (!roles.some((each) => each.id === role.parent)) {
      problems.push(`role ${role.id}: its parent ${role.parent} is not a role of the file`);
    }
  }
  if (problems.length === 0) {
    for (const role of roles) {
      const seen = new Set<string>();
      for (let at: RoleEntry | undefined = role; at?.parent; at = roles.find((r) => r.id === at?.parent)) {
        if (seen.has(at.id)) {
          problems.push(`the roles ${role.id} and ${at.id} stand under each other`);
          break;
        }
        seen.add(at.id);
      }
    }
  }
  const standard = roles.find((role) => role.id === raw.defaultRole);
  if (!standard) problems.push("defaultRole must be the id of a role of the file");
  else if (standard.id === ADMIN_ID) problems.push("the default role is never Admin");
  if (problems.length > 0) return { problems };
  return {
    permissions: {
      version: 1,
      adminBypass: raw.adminBypass as boolean,
      defaultRole: raw.defaultRole as string,
      tables: raw.tables as string[],
      roles,
    },
  };
}

/** True when `id` stands strictly below `above` in the tree of the roles. */
export function isBelow(roles: readonly RoleEntry[], id: string, above: string): boolean {
  const seen = new Set<string>();
  for (let at = roles.find((role) => role.id === id)?.parent; at && !seen.has(at); ) {
    if (at === above) return true;
    seen.add(at);
    at = roles.find((role) => role.id === at)?.parent;
  }
  return false;
}
