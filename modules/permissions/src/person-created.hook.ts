import { defineHook } from "@repo/extension-sdk";

import { dbOf } from "./context";
import { clearRoleOfAbsent } from "./drizzle-store";

/**
 * A person made again (their row was deleted and the sign-in gave the same id) takes back no role:
 * the one kept under that id is cleared as the application makes them, before their call goes on.
 * Only while the id has no row: a role given with the row is never undone by a late call. An error is not caught: the application then does not make the person, and the next call tries again.
 */
export default defineHook({
  at: "api.person-created@1",
  run: (person, context) => clearRoleOfAbsent(dbOf(context), person.id),
});
