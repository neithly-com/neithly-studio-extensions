import type { ProfileCatalogue } from "./change-profile";

export const ACTIONS = ["read", "create", "update", "delete"] as const;
export type Action = (typeof ACTIONS)[number];

/** `data/profiles.json`: each profile by name, with what it may do per table. */
export interface ProfilesFile {
  version: 1;
  profiles: Record<string, { autoGive: boolean; rights: Record<string, Action[]> }>;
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
  const profiles: ProfilesFile["profiles"] = {};
  if (!isObject(document.profiles)) errors.push("profiles must be an object");
  else
    for (const [name, raw] of Object.entries(document.profiles)) {
      const at = `profiles.${name}`;
      if (name.trim() === "" || name.length > 64) errors.push(`${at}: the name must hold 1 to 64 characters`);
      if (!isObject(raw)) {
        errors.push(`${at} must be an object`);
        continue;
      }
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
      profiles[name] = { autoGive: raw.autoGive === true, rights };
    }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, file: { version: 1, profiles } };
}

/** The names a person holds that are still in the file: a profile that left gives nothing. */
export function activeProfiles(file: ProfilesFile, held: readonly string[]): string[] {
  return held.filter((name) => Object.hasOwn(file.profiles, name)).toSorted();
}

/** For each profile the person holds, whether it grants the action on the table (for `decide`). */
export function profileGrants(
  file: ProfilesFile,
  held: readonly string[],
  table: string,
  action: Action,
): boolean[] {
  return activeProfiles(file, held).map(
    (name) => file.profiles[name]?.rights[table]?.includes(action) === true,
  );
}

export const catalogueOf = (file: ProfilesFile): ProfileCatalogue => ({
  find: async (name) =>
    Object.hasOwn(file.profiles, name) ? { autoGrant: file.profiles[name]?.autoGive === true } : null,
});
