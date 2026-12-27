import { eq, sql } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

import { permissionsDone } from "./done.table";
import { people } from "./people";
import type { RolesStore } from "./role-of";
import { permissionsUserRoles } from "./user-roles.table";

type Db = PgAsyncDatabase<NodePgQueryResultHKT>;

const COPY = "copy-auth-users-roles";

/** Once per process: asked at the first question, and the database remembers it for good. */
let copied: Promise<void> | undefined;

/**
 * The rows of a raw query. The node-postgres driver of Drizzle 1.0 gives the array itself, older
 * drivers gave `{ rows }`: both are read, so that a change of driver does not close the application.
 */
export function rowsOf<Row>(result: unknown): Row[] {
  return (Array.isArray(result) ? result : (result as { rows: Row[] }).rows) as Row[];
}

export const drizzleStore = (db: Db): RolesStore => ({
  copyOldRolesOnce(idOfName) {
    // One transaction, and one winner when two starts race: only the one that writes the marker
    // copies, so a role taken away later never comes back at the next start.
    copied ??= db
      .transaction(async (tx) => {
        const won = await tx
          .insert(permissionsDone)
          .values({ name: COPY })
          .onConflictDoNothing()
          .returning({ name: permissionsDone.name });
        if (won.length === 0) return;
        // Only where `auth_users` still has its old column: a project whose people are in a table of
        // its own has no role there to copy. Asked first, since a failed query would end the transaction.
        const hasOld = await tx.execute(
          sql`select 1 as found from information_schema.columns
              where table_name = 'auth_users' and column_name = 'role'`,
        );
        const old =
          rowsOf(hasOld).length === 0
            ? []
            : await tx.execute(sql`select id, role from auth_users where role is not null`);
        let vanished = 0;
        for (const row of rowsOf<{ id: string; role: string }>(old)) {
          // A role cannot point at a person with no row (foreign key): said, never silent.
          if (!(await personRowExists(tx as unknown as Db, row.id))) {
            vanished += 1;
            continue;
          }
          // A name the file does not have keeps its row, under an id the file lacks: the person
          // has no role (closed, said in the log), never the default one.
          const roleId = idOfName(row.role) ?? `unknown:${row.role}`;
          if (roleId.startsWith("unknown:")) {
            console.error(
              `The old role ${row.role} of a person is not in permissions.json: they have no role until one is given`,
            );
          }
          await tx
            .insert(permissionsUserRoles)
            .values({ userId: row.id, roleId })
            .onConflictDoNothing();
        }
        if (vanished > 0) {
          console.error(
            `${vanished} old role(s) belong to people with no row in the table of people: not copied`,
          );
        }
      })
      .catch((error) => {
        copied = undefined;
        throw error;
      });
    return copied;
  },
  async roleIdOf(userId) {
    const [row] = await db
      .select({ roleId: permissionsUserRoles.roleId })
      .from(permissionsUserRoles)
      .where(eq(permissionsUserRoles.userId, userId))
      .limit(1);
    return row?.roleId ?? null;
  },
  serialized: (work) =>
    // One lock of the database for every call of this kind, held by a transaction. `work` reads and
    // writes through that transaction (`tx`) and takes no other connection: callers that wait for
    // the lock hold one connection each, and the one that holds it needs no more, so a pool
    // smaller than the calls at once cannot starve itself. Callers of any process enter one at a
    // time, and the writes are committed when the lock goes.
    db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('permissions-roles'))`);
      return work(drizzleStore(tx as unknown as Db));
    }),
  async countWithRole(roleId) {
    const result = await db.execute(
      // The foreign key takes the role of a person who goes: every row here is a person who exists.
      sql`select count(*)::int as n from permissions_user_roles where role_id = ${roleId}`,
    );
    return rowsOf<{ n: number }>(result)[0]?.n ?? 0;
  },
  personExists: (userId) => personRowExists(db, userId),
  async writeRoleId(userId, roleId) {
    if (roleId === null) {
      await db.delete(permissionsUserRoles).where(eq(permissionsUserRoles.userId, userId));
      return;
    }
    await db
      .insert(permissionsUserRoles)
      .values({ userId, roleId })
      .onConflictDoUpdate({ target: permissionsUserRoles.userId, set: { roleId } });
  },
});

/** Whether the table of people has a row with that id (ids are read as text, whatever their type). */
export async function personRowExists(db: Db, userId: string): Promise<boolean> {
  const found = await db.execute(
    sql`select 1 as found from ${people.table} where ${people.columns.id}::text = ${userId} limit 1`,
  );
  return rowsOf(found).length > 0;
}
