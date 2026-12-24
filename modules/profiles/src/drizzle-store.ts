import { eq } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

import type { ProfilesStore } from "./profiles-of";
import { profilesProfiles } from "./profiles.table";
import { profilesUserProfiles } from "./user-profiles.table";

type Db = PgAsyncDatabase<NodePgQueryResultHKT>;

export const drizzleStore = (db: Db): ProfilesStore => ({
  async profileNamesOf(userId) {
    const rows = await db
      .select({ name: profilesProfiles.name })
      .from(profilesUserProfiles)
      .innerJoin(profilesProfiles, eq(profilesProfiles.id, profilesUserProfiles.profileId))
      .where(eq(profilesUserProfiles.userId, userId));
    return rows.map((row) => row.name);
  },
  async peopleOf(profileName) {
    const [profile] = await db
      .select({ id: profilesProfiles.id })
      .from(profilesProfiles)
      .where(eq(profilesProfiles.name, profileName))
      .limit(1);
    if (!profile) return null;
    const rows = await db
      .select({ userId: profilesUserProfiles.userId })
      .from(profilesUserProfiles)
      .where(eq(profilesUserProfiles.profileId, profile.id));
    return rows.map((row) => row.userId);
  },
});
