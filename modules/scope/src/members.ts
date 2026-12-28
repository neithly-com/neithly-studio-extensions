import { sql } from "drizzle-orm";

import type { Db } from "./context";
import { memberships } from "./memberships.type";
import { people } from "./people";
import { rowsOf } from "./rows";

/** Nobody to put in a group: the person has no row in the table of people. */
export class PersonMissing extends Error {
  constructor(userId: string) {
    super(`create the row first: ${userId} has no row in the table of people`);
    this.name = "PersonMissing";
  }
}

/** The members of the groups, for a project that keeps several groups per person in a table of memberships. The groups are the project's own rows. */
export function memberAdmin(db: Db) {
  return {
    /** Puts a person in a group. A person with no row in the table of people is refused: create the row first. */
    addMember: async (userId: string, groupId: string) => {
      const found = await db.execute(
        sql`select 1 as found from ${people.table} where ${people.columns.id} = ${userId} limit 1`,
      );
      if (rowsOf(found).length === 0) throw new PersonMissing(userId);
      const table = memberships.table();
      if (table === undefined)
        throw new Error("The project has no table of memberships: mark one, or let Scope make it");
      const person = sql.identifier(table.columns.person.name);
      const group = sql.identifier(table.columns.group.name);
      // Without a unique key in the project's own table, a pair already there is left as it is.
      const there = await db.execute(sql`
        select 1 as found from ${table.table}
        where ${table.columns.person} = ${userId} and ${table.columns.group} = ${groupId} limit 1`);
      if (rowsOf(there).length > 0) return;
      // Values, not a select: the database reads each parameter as the type of its column.
      await db.execute(
        sql`insert into ${table.table} (${person}, ${group}) values (${userId}, ${groupId})`,
      );
    },
  };
}
