import { defineRoute } from "@repo/extension-sdk";
import { eq, sql } from "drizzle-orm";

import { dbOf } from "./context";
import { basicAuthUsers } from "./users.table";

export default defineRoute({
  method: "POST",
  path: "/auth/logout",
  summary: "Sign out: the tokens of the account, on every device, stop working",
  access: "user",
  async handle(context) {
    // A user signed in another way (GitHub Auth beside it) has no row here: nothing changes.
    await dbOf(context)
      .update(basicAuthUsers)
      .set({ sessionVersion: sql`${basicAuthUsers.sessionVersion} + 1` })
      .where(eq(basicAuthUsers.id, context.user!.id));
    return { status: 204 };
  },
});
