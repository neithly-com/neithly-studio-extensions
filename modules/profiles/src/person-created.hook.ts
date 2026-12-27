import { defineHook } from "@repo/extension-sdk";
import { sql } from "drizzle-orm";

import { dbOf } from "./context";

/**
 * A person made again (their row was deleted and the sign-in gave the same id) takes back the profiles:
 * what was kept under that id is deleted as the application makes them, only while the id has no row
 * in `auth_users`: one statement, so that a workflow that makes the row and gives something in the
 * same moment is never undone by a late call. An error is not caught: the application then does not
 * make the person, and the next call tries again.
 */
export default defineHook({
  at: "api.person-created@1",
  run: async (person, context) => {
    await dbOf(context).execute(
      sql`delete from profiles_user_profiles t where t.user_id = ${person.id}
          and not exists (select 1 from auth_users u where u.id = ${person.id})`,
    );
  },
});
