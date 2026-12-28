import { readFileSync } from "node:fs";

import shipped from "../data/scope.json" with { type: "json" };
import { readSettings, type ScopeSettings } from "./settings";

let loaded: ScopeSettings | undefined;

/**
 * `data/scope.json` of the package, read once at start and after each deploy (a merge restarts the
 * application). The file goes into the application with the code (a static import), since a path read
 * at run time may not exist once the application is built. An invalid file throws: the calls refuse,
 * and nothing is ever opened by an error (ADR 0092). A rule with no column to apply to is closed with a warning instead. `SCOPE_FILE` names another path, for the tests.
 */
export function scopeData(): ScopeSettings {
  if (loaded) return loaded;
  const path = process.env.SCOPE_FILE;
  const text = path === undefined ? JSON.stringify(shipped) : readFileSync(path, "utf8");
  try {
    const read = readSettings(text);
    loaded = read.settings;
    // The application starts; these rules give no row until the file says more (the check of the project says the same).
    for (const rule of read.closed)
      console.warn(`Scope: ${path ?? "data/scope.json"}: ${rule.message}`);
  } catch (error) {
    throw new Error(`Scope: ${path ?? "data/scope.json"}: ${(error as Error).message}`);
  }
  return loaded;
}
