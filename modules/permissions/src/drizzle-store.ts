import { eq, sql } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

import { permissionsDone } from "./done.table";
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
        const old = await tx.execute(
          sql`select id, role from auth_users where role is not null`,
        );
        for (const row of rowsOf<{ id: string; role: string }>(old)) {
          const roleId = idOfName(row.role);
          // A name the file does not have: the person has the default role, nothing opens.
          if (roleId === undefined) continue;
          await tx
            .insert(permissionsUserRoles)
            .values({ userId: row.id, roleId })
            .onConflictDoNothing();
        }
      })
      .catch((error) => {
        copied = undefined;
        throw error;
      });
    return copied;
  },
  async wasSeen(name) {
    const [row] = await db
      .select({ name: permissionsDone.name })
      .from(permissionsDone)
      .where(eq(permissionsDone.name, `seen:${name}`))
      .limit(1);
    return row !== undefined;
  },
  async markSeen(name) {
    await db
      .insert(permissionsDone)
      .values({ name: `seen:${name}` })
      .onConflictDoNothing();
  },
  async roleIdOf(userId) {
    const [row] = await db
      .select({ roleId: permissionsUserRoles.roleId })
      .from(permissionsUserRoles)
      .where(eq(permissionsUserRoles.userId, userId))
      .limit(1);
    return row?.roleId ?? null;
  },
  async countWithRole(roleId) {
    const result = await db.execute(
      sql`select count(*)::int as n from permissions_user_roles where role_id = ${roleId}`,
    );
    return rowsOf<{ n: number }>(result)[0]?.n ?? 0;
  },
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
