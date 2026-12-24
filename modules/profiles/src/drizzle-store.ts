import { and, eq } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

import type { ProfileHolders } from "./change-profile";
import type { ProfilesStore } from "./profiles-of";
import { profilesUserProfiles } from "./user-profiles.table";

type Db = PgAsyncDatabase<NodePgQueryResultHKT>;

/** Who has which profile. Which profiles exist is the file `data/profiles.json`, not the database. */
export const drizzleStore = (db: Db): ProfilesStore & ProfileHolders => ({
  async profileNamesOf(userId) {
    const rows = await db
      .select({ name: profilesUserProfiles.profileName })
      .from(profilesUserProfiles)
      .where(eq(profilesUserProfiles.userId, userId));
    return rows.map((row) => row.name);
  },
  async peopleOf(profileName) {
    const rows = await db
      .select({ userId: profilesUserProfiles.userId })
      .from(profilesUserProfiles)
      .where(eq(profilesUserProfiles.profileName, profileName));
    return rows.map((row) => row.userId);
  },
  async add(userId, profile) {
    await db.insert(profilesUserProfiles).values({ userId, profileName: profile }).onConflictDoNothing();
  },
  async remove(userId, profile) {
    await db
      .delete(profilesUserProfiles)
      .where(and(eq(profilesUserProfiles.userId, userId), eq(profilesUserProfiles.profileName, profile)));
  },
});
