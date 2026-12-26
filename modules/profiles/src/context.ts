import type { ExtensionContext } from "@repo/extension-sdk";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

import { type ProfilesFile, readProfiles } from "./profiles-file";

/** The database the application lends its extensions. */
export const dbOf = (context: ExtensionContext) =>
  context.services.db as PgAsyncDatabase<NodePgQueryResultHKT>;

/**
 * The profiles file as the application loaded it at start (the Permissions core reads `data/`).
 * The name `dataFiles` is an assumption to confirm with the core; an invalid or missing file closes:
 * the node fails and nothing is allowed.
 */
export function profilesOf(context: ExtensionContext): ProfilesFile {
  const files = context.services.dataFiles as Record<string, unknown> | undefined;
  const read = readProfiles(files?.["profiles.json"]);
  if (!read.ok) throw new Error(`profiles.json: ${read.errors.join("; ")}`);
  return read.file;
}
