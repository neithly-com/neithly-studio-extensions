import { and, eq, inArray, sql } from "drizzle-orm";

import { type Db } from "./context";
import { scopeConfig } from "./config.table";
import { scopeGroupPaths } from "./group-paths.table";
import { MAX_LEVELS } from "./groups";
import { assertIdentifier } from "./identifier";
import { type ProtectedTable, type Role, type Rule, type ScopeStore } from "./resolve";
import { scopeRules } from "./rules.table";
import { scopeTables } from "./tables-protected.table";
import { scopeUserGroups } from "./user-groups.table";

export const drizzleStore = (db: Db): ScopeStore => ({
  async protectedTable(tableName): Promise<ProtectedTable | null> {
    const [row] = await db.select().from(scopeTables).where(eq(scopeTables.tableName, tableName));
    return row ? { ownerColumn: row.ownerColumn, groupColumn: row.groupColumn } : null;
  },

  async roleOf(userId): Promise<Role | null> {
    // The tables of the Permissions core, named here: an extension writes only in its own package.
    const result = await db.execute(sql`
      select r.id as id, r.system as system
      from permissions_user_roles ur
      join permissions_roles r on r.id = ur.role_id
      where ur.user_id = ${userId}
      limit 1`);
    const [row] = result.rows as { id: string; system: boolean }[];
    return row ? { id: row.id, system: row.system } : null;
  },

  async rulesOf(roleId, tableName): Promise<Rule[]> {
    const rows = await db
      .select({ action: scopeRules.action, scope: scopeRules.scope, levels: scopeRules.levels })
      .from(scopeRules)
      .where(and(eq(scopeRules.roleId, roleId), eq(scopeRules.tableName, tableName)));
    return rows;
  },

  async visibleGroups(userId, levels) {
    const [config] = await db.select().from(scopeConfig).where(eq(scopeConfig.id, "main"));
    if (config === undefined || config.groupSource === "none") return [];
    const own = await groupsOf(db, userId, config);
    if (own.length === 0 || levels === 0 || !config.hierarchical) return own;
    const reach = Math.min(Math.abs(levels), MAX_LEVELS);
    // One indexed read of the table of paths, once for the request: never a recursion at each call.
    const rows =
      levels > 0
        ? await db
            .selectDistinct({ id: scopeGroupPaths.groupId })
            .from(scopeGroupPaths)
            .where(and(inArray(scopeGroupPaths.ancestorId, own), sql`${scopeGroupPaths.depth} <= ${reach}`))
        : await db
            .selectDistinct({ id: scopeGroupPaths.ancestorId })
            .from(scopeGroupPaths)
            .where(and(inArray(scopeGroupPaths.groupId, own), sql`${scopeGroupPaths.depth} <= ${reach}`));
    return [...new Set([...own, ...rows.map((row) => row.id)])];
  },
});

/** The groups of a person themselves, from where the settings say they come from. */
async function groupsOf(
  db: Db,
  userId: string,
  config: typeof scopeConfig.$inferSelect,
): Promise<string[]> {
  if (config.groupSource === "table") {
    const rows = await db
      .select({ id: scopeUserGroups.groupId })
      .from(scopeUserGroups)
      .where(eq(scopeUserGroups.userId, userId));
    return rows.map((row) => row.id);
  }
  const table = assertIdentifier(config.peopleTable, "The table of the people");
  const idColumn = assertIdentifier(config.peopleIdColumn, "The id column of the people");
  const groupColumn = assertIdentifier(config.peopleGroupColumn, "The group column of the people");
  const result = await db.execute(sql`
    select ${sql.identifier(groupColumn)}::text as id
    from ${sql.identifier(table)}
    where ${sql.identifier(idColumn)}::text = ${userId} and ${sql.identifier(groupColumn)} is not null`);
  return (result.rows as { id: string }[]).map((row) => row.id);
}
