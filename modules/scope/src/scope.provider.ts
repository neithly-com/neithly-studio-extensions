import { readFile } from "node:fs/promises";

import { defineProvider } from "@repo/extension-sdk";

import { dbOf } from "./context";
import { filterServiceFor, resolverFor } from "./scope";
import { parseSettings } from "./settings";

/** The rules are a file of the project, read at each call: a merged change counts at once. */
const SETTINGS_PATH = "data/scope.json";

/**
 * The service of Scope, lent to the core under `neithly-com--scope` (`api.services@1`): which rows a
 * person reaches for a table and an action. The core asks it once the right is granted and builds the
 * SQL filter from the answer. An invalid file throws: the core takes it as closed and never opens.
 */
export default defineProvider({
  kind: "service",
  name: "scope",
  build: (context) => {
    const db = dbOf(context);
    return {
      scopeOf: async (question: Parameters<ReturnType<typeof resolverFor>>[0] & { grantedBy?: unknown }) => {
        const settings = parseSettings(await readFile(SETTINGS_PATH, "utf8"));
        return resolverFor(db, settings)(question);
      },
      // For the named permissions, which hold their own scope codes.
      filterFor: async (question: { userId: string; table: string; scope: string }) => {
        const settings = parseSettings(await readFile(SETTINGS_PATH, "utf8"));
        return filterServiceFor(db, settings)(question);
      },
    };
  },
});
