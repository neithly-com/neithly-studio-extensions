import type { ProfileCatalogue } from "./change-profile";

export const ACTIONS = ["read", "create", "update", "delete"] as const;
export type Action = (typeof ACTIONS)[number];

export interface Profile {
  /** Stable, never the name: a profile can be renamed, and the database holds the id. */
  id: string;
  name: string;
  autoGive: boolean;
  rights: Record<string, Action[]>;
}

/** `data/profiles.json`: the profiles, each with an id, a name, and what it may do per table. */
export interface ProfilesFile {
  version: 1;
  profiles: Profile[];
}

export type ReadResult = { ok: true; file: ProfilesFile } | { ok: false; errors: string[] };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Checks the document before the tool writes it and when the application starts: a document that is
 * not valid is refused whole, never half read, so that a wrong file never opens a right by accident.
 */
export function readProfiles(document: unknown): ReadResult {
  const errors: string[] = [];
  if (!isObject(document)) return { ok: false, errors: ["The file must be an object"] };
  if (document.version !== 1) errors.push("version must be 1");
  const profiles: Profile[] = [];
  if (!Array.isArray(document.profiles)) errors.push("profiles must be a list");
  else {
    const ids = new Set<string>();
    const names = new Set<string>();
    document.profiles.forEach((raw: unknown, index: number) => {
      const at = `profiles.${index}`;
      if (!isObject(raw)) return void errors.push(`${at} must be an object`);
      const { id, name } = raw;
      if (typeof id !== "string" || id.trim() === "" || id.length > 32)
        errors.push(`${at}.id must hold 1 to 32 characters`);
      else if (ids.has(id)) errors.push(`${at}.id ${id} is used twice`);
      else ids.add(id);
      if (typeof name !== "string" || name.trim() === "" || name.length > 64)
        errors.push(`${at}.name must hold 1 to 64 characters`);
      else if (names.has(name)) errors.push(`${at}.name ${name} is used twice`);
      else names.add(name);
      if (typeof raw.autoGive !== "boolean") errors.push(`${at}.autoGive must be true or false`);
      const rights: Record<string, Action[]> = {};
      if (!isObject(raw.rights)) errors.push(`${at}.rights must be an object`);
      else
        for (const [table, actions] of Object.entries(raw.rights)) {
          const valid =
            Array.isArray(actions) && actions.every((a) => (ACTIONS as readonly unknown[]).includes(a));
          if (!valid) errors.push(`${at}.rights.${table} must list read, create, update or delete`);
          else rights[table] = actions as Action[];
        }
      profiles.push({ id: String(id), name: String(name), autoGive: raw.autoGive === true, rights });
    });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, file: { version: 1, profiles } };
}

/** The profiles a person holds, by the ids of the database, that are still in the file, by name. */
export function activeProfiles(file: ProfilesFile, heldIds: readonly string[]): Profile[] {
  return file.profiles.filter((profile) => heldIds.includes(profile.id));
}

/** For each profile the person holds, whether it grants the action on the table (for `decide`). */
export function profileGrants(
  file: ProfilesFile,
  heldIds: readonly string[],
  table: string,
  action: Action,
): boolean[] {
  return activeProfiles(file, heldIds).map((profile) => profile.rights[table]?.includes(action) === true);
}

export const catalogueOf = (file: ProfilesFile): ProfileCatalogue => ({
  find: async (name) => {
    const profile = file.profiles.find((one) => one.name === name);
    return profile ? { id: profile.id, autoGrant: profile.autoGive } : null;
  },
});
