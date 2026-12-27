import { sql } from "drizzle-orm";

import type { Db } from "./context";
import { people } from "./people";
import { rowsOf } from "./rows";
import { scopeUserGroups } from "./user-groups.table";

/** Nobody to put in a group: the person has no row in the table of people. */
export class PersonMissing extends Error {
  constructor(userId: string) {
    super(`create the row first: ${userId} has no row in the table of people`);
    this.name = "PersonMissing";
  }
}

/** The members of the groups, for a project that keeps several groups per person. The groups are the project's own rows. */
export function memberAdmin(db: Db) {
  return {
    /** Puts a person in a group. A person with no row in the table of people is refused: create the row first. */
    addMember: async (userId: string, groupId: string) => {
      const found = await db.execute(
        sql`select 1 as found from ${people.table} where ${people.columns.id}::text = ${userId} limit 1`,
      );
      if (rowsOf(found).length === 0) throw new PersonMissing(userId);
      await db.insert(scopeUserGroups).values({ userId, groupId }).onConflictDoNothing();
    },
  };
}
