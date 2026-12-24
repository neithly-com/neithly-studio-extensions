import { and, eq, sql } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

import type { RolesStore } from "./role-of";
import { permissionsRoles } from "./roles.table";
import { permissionsUserRoles } from "./user-roles.table";

type Db = PgAsyncDatabase<NodePgQueryResultHKT>;

/** Once per process: the defaults are made at the first question, and never again. */
let seeded: Promise<void> | undefined;

/**
 * People who already had a role in `auth_users.role` keep it, by name: the roles are made from the
 * values of the column, and each person is given theirs. Run once, by the start that made Admin.
 * Nobody gets Admin who did not hold it, and a project left with no Admin says so.
 */
async function keepTheRolesOfBefore(db: Pick<Db, "execute">) {
  await db.execute(sql`
    insert into permissions_roles (name)
    select distinct role from auth_users where role is not null
    on conflict (name) do nothing`);
  await db.execute(sql`
    insert into permissions_user_roles (user_id, role_id)
    select u.id, r.id from auth_users u join permissions_roles r on r.name = u.role
    where u.role is not null
    on conflict (user_id) do nothing`);
  const result = await db.execute(sql`
    select count(*)::int as admins from permissions_user_roles ur
    join permissions_roles r on r.id = ur.role_id where r.system`);
  const [row] = result.rows as { admins: number }[];
  if (row?.admins === 0) {
    console.warn("Permissions: no one has the Admin role. Give it to a person to manage the rights.");
  }
}

export const drizzleStore = (db: Db): RolesStore => ({
  ensureDefaults() {
    // One transaction: either the defaults and the roles of before are all there, or none is, and
    // the roles of before are copied by the one start that made Admin, never again (a role taken
    // away later must not come back at the next start).
    seeded ??= (async () => {
      await db.transaction(async (tx) => {
        const made = await tx
          .insert(permissionsRoles)
          .values([
            { name: "Admin", system: true },
            { name: "User", isDefault: true },
          ])
          .onConflictDoNothing()
          .returning({ name: permissionsRoles.name });
        if (made.some((role) => role.name === "Admin")) await keepTheRolesOfBefore(tx);
      });
    })().catch((error) => {
      seeded = undefined;
      throw error;
    });
    return seeded;
  },
  async roleNameOf(userId) {
    const [row] = await db
      .select({ name: permissionsRoles.name })
      .from(permissionsUserRoles)
      .innerJoin(permissionsRoles, eq(permissionsRoles.id, permissionsUserRoles.roleId))
      .where(eq(permissionsUserRoles.userId, userId))
      .limit(1);
    return row?.name ?? null;
  },
  async defaultRoleName() {
    const [row] = await db
      .select({ name: permissionsRoles.name })
      .from(permissionsRoles)
      .where(and(eq(permissionsRoles.isDefault, true), eq(permissionsRoles.system, false)))
      .limit(1);
    return row?.name ?? null;
  },
  async roleExists(name) {
    const [row] = await db
      .select({ id: permissionsRoles.id })
      .from(permissionsRoles)
      .where(eq(permissionsRoles.name, name))
      .limit(1);
    return row !== undefined;
  },
  async writeRole(userId, name) {
    if (name === null) {
      await db.delete(permissionsUserRoles).where(eq(permissionsUserRoles.userId, userId));
      return;
    }
    const [role] = await db
      .select({ id: permissionsRoles.id })
      .from(permissionsRoles)
      .where(eq(permissionsRoles.name, name))
      .limit(1);
    if (!role) throw new Error(`No role ${name}`);
    await db
      .insert(permissionsUserRoles)
      .values({ userId, roleId: role.id })
      .onConflictDoUpdate({ target: permissionsUserRoles.userId, set: { roleId: role.id } });
  },
});
