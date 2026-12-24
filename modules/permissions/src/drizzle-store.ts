import { and, eq, sql } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

import type { RolesStore } from "./role-of";
import { permissionsRoles } from "./roles.table";
import { permissionsUserRoles } from "./user-roles.table";

type Db = PgAsyncDatabase<NodePgQueryResultHKT>;

/** Once per process: the defaults are made at the first question, and never again. */
let seeded: Promise<void> | undefined;

export const drizzleStore = (db: Db): RolesStore => ({
  ensureDefaults() {
    // Two starts at once make one row each: the names are unique.
    seeded ??= (async () => {
      await db
        .insert(permissionsRoles)
        .values([
          { name: "Admin", system: true },
          { name: "User", isDefault: true },
        ])
        .onConflictDoNothing();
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
  async isNewSinceInstall(userId) {
    // The roles were installed when Admin was made: a person first seen after it is a new one.
    const result = await db.execute(sql`
      select u.created_at >= r.created_at as new
      from auth_users u, permissions_roles r
      where u.id = ${userId} and r.name = 'Admin' and r.system
      limit 1`);
    const [row] = result.rows as { new: boolean }[];
    return row?.new === true;
  },
});
