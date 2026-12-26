import { defineProvider } from "@repo/extension-sdk";

import { dbOf } from "./context";
import { warnMissingIndexes } from "./index-check";
import { filterServiceFor, resolverFor } from "./scope";
import { scopeData } from "./scope-data";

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
    // In production only: Dev and the tests have small tables, and the estimate is the database's.
    if (process.env.NODE_ENV === "production") {
      void warnMissingIndexes(db, scopeData(), (message) => console.warn(message));
    }
    return {
      scopeOf: async (question: Parameters<ReturnType<typeof resolverFor>>[0] & { grantedBy?: unknown }) => {
        const settings = scopeData();
        return resolverFor(db, settings)(question);
      },
      // For the named permissions, which hold their own scope codes.
      filterFor: async (question: { userId: string; table: string; scope: string }) => {
        const settings = scopeData();
        return filterServiceFor(db, settings)(question);
      },
    };
  },
});
