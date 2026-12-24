import { readFileSync } from "node:fs";

import type { ExtensionContext } from "@repo/extension-sdk";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

import { type Caller, type ProfilesFile, readProfiles } from "./profiles-file";

/** The database the application lends its extensions. */
export const dbOf = (context: ExtensionContext) =>
  context.services.db as PgAsyncDatabase<NodePgQueryResultHKT>;

let loaded: ProfilesFile | undefined;

/**
 * `data/profiles.json` of the package, read once as the Permissions core reads its own file (a merge
 * restarts the application). A missing or invalid file throws, so that the node or the service fails and
 * nothing is allowed. `PROFILES_FILE` names another path, for the tests.
 */
export function profilesOf(_context?: ExtensionContext): ProfilesFile {
  if (loaded) return loaded;
  const path = process.env.PROFILES_FILE ?? new URL("../data/profiles.json", import.meta.url).pathname;
  const read = readProfiles(JSON.parse(readFileSync(path, "utf8")));
  if (!read.ok) throw new Error(`Profiles: ${path} is not valid: ${read.errors.join("; ")}`);
  loaded = read.file;
  return loaded;
}

/** What the Permissions core lends about the role of a person. */
type Roles = { roleIdOf(userId: string): Promise<{ id: string; isAdmin: boolean } | null> };

export const rolesOf = (context: ExtensionContext): Roles => {
  const roles = context.use("neithly-com--permissions") as Roles | undefined;
  if (!roles) throw new Error("The Permissions extension is not installed");
  return roles;
};

/**
 * The person whose request started the workflow, with their role read again from the core by id (the
 * role of the request is not trusted). Undefined when no one is signed in.
 */
export async function callerOf(
  context: ExtensionContext,
  profileIdsOf: (userId: string) => Promise<string[]>,
): Promise<Caller | null> {
  if (!context.caller) return null;
  const role = await rolesOf(context).roleIdOf(context.caller.id);
  return {
    id: context.caller.id,
    roleId: role?.id ?? null,
    isAdmin: role?.isAdmin ?? false,
    profileIds: await profileIdsOf(context.caller.id),
  };
}
