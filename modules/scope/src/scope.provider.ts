import { defineProvider } from "@repo/extension-sdk";
import { getTableName } from "drizzle-orm";

import { dbOf } from "./context";
import { drizzleStore } from "./drizzle-store";
import { NO_GROUP_MESSAGE } from "./group-link";
import { groups } from "./groups.type";
import { warnMissingIndexes } from "./index-check";
import { people } from "./people";
import { decideForGroup, kindOf } from "./resolve";
import { filterServiceFor, resolverFor } from "./scope";
import { scopeData } from "./scope-data";
import { sourceOf } from "./source";
import { codeColumns, usesGroup, verifyColumns } from "./verify-columns";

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
    // Read at the first question: the tables of the project may not be linked when the service is built.
    const ids = () => ({
      owner: { table: getTableName(people.table), column: people.columns.id.name },
      group: { table: getTableName(groups.table), column: groups.columns.id.name },
    });
    let forCode: ReturnType<typeof codeColumns> | undefined;
    // The columns the rules name are looked up in the database once, at the first question: a column that is
    // not there, or whose type does not fit, gives no row and is said in the log. A read that failed is asked again.
    let verified: ReturnType<typeof verifyColumns> | undefined;
    const settingsNow = async () => {
      verified ??= verifyColumns(db, scopeData(), ids()).then((result) => {
        for (const problem of result.problems) console.warn(`Scope: ${problem.message}`);
        if (!result.answered) verified = undefined;
        // Said once per read, with the problems of the columns: nobody has a group to be "in".
        if (usesGroup(result.settings) && sourceOf() === "none") console.warn(NO_GROUP_MESSAGE);
        return result;
      });
      return (await verified).settings;
    };
    // Said at start, not at the first question.
    settingsNow().catch((error) =>
      console.warn(`Scope: ${error instanceof Error ? error.message : String(error)}`),
    );
    return {
      scopeOf: async (
        question: Parameters<ReturnType<typeof resolverFor>>[0] & { grantedBy?: unknown },
      ) => {
        return resolverFor(db, await settingsNow())(question);
      },
      // For the simulation: what limits an action for a role and profiles, with no person.
      scopeKindOf: async (question: {
        roleId: string | null;
        profileIds: readonly string[];
        table: string;
        action: "read" | "create" | "update" | "delete";
      }) => kindOf(drizzleStore(db, await settingsNow()), question),
      // For the simulation: the rows of a whole group, by the same rules as a person.
      scopeOfGroup: async (question: {
        groupId: string;
        roleId: string | null;
        profileIds: readonly string[];
        table: string;
        action: "read" | "create" | "update" | "delete";
      }) => decideForGroup(drizzleStore(db, await settingsNow()), question),
      // For the named permissions, which hold their own scope codes.
      filterFor: async (question: { userId: string; table: string; scope: string }) => {
        const read = await settingsNow();
        forCode ??= codeColumns(db, ids(), (message) => console.warn(`Scope: ${message}`));
        const settings = await forCode(read, question.table, question.scope);
        return filterServiceFor(db, settings)(question);
      },
    };
  },
});
