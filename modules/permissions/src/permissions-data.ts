import { readFileSync } from "node:fs";

import { type Permissions, readPermissions } from "./permissions-file";

let loaded: Permissions | undefined;

/**
 * `data/permissions.json` of the package, read once at start and after each deploy (a merge restarts
 * the application). A file that is missing or invalid throws: the application refuses to start, and
 * nothing is ever opened by an error (ADR 0092). `PERMISSIONS_FILE` names another path, for the tests.
 */
export function permissionsData(read = (path: string) => readFileSync(path, "utf8")): Permissions {
  if (loaded) return loaded;
  const path = process.env.PERMISSIONS_FILE ?? new URL("../data/permissions.json", import.meta.url).pathname;
  const result = readPermissions(read(path));
  if ("problems" in result) {
    throw new Error(`Permissions: ${path} is not valid: ${result.problems.join("; ")}`);
  }
  loaded = result.permissions;
  return loaded;
}
