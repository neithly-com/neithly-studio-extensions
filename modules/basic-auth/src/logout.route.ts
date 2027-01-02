import { route } from "@neithly-com/sdk";
import { eq, sql } from "drizzle-orm";

import { passwords } from "./passwords.table";

export default route.post(
  "/auth/logout",
  { access: "user", summary: "Sign out: the tokens of the account, on every device, stop working" },
  async ({ user, db }) => {
    // A user signed in another way (GitHub Auth beside it) may have no password: nothing changes.
    await db
      .update(passwords)
      .set({ version: sql`${passwords.version} + 1` })
      .where(eq(passwords.personId, user.id));
  },
);
