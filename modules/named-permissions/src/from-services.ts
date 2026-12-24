import { sql, type SQL } from "drizzle-orm";

import { rulesOnce } from "./context";
import type { Subject } from "./decide";
import type { NamedRules } from "./rules";
import type { ScopeFilter, ScopeSource } from "./scope";
import { createNamedPermissions } from "./service";

/**
 * What the sibling extensions lend, by name, in the services of the application. Each is optional:
 * the extension works with the Permissions core alone, and gets scopes and profiles as they come.
 */
interface Services {
  /** The rows come as the array itself (node-postgres driver of Drizzle 1.0) or as `{ rows }`. */
  db: { execute(query: SQL): Promise<unknown[] | { rows: unknown[] }> };
  /** Permissions core: the role of a person by stable id, and whether Admin passes every rule. */
  permissions?: { roleRefOf(userId: string): Promise<{ id: string; bypass: boolean } | null> };
  /** Profiles: the ids of the profiles a person holds. */
  profiles?: { profileIdsOf(userId: string, roleId: string | null): Promise<string[]> };
  /** Scope. */
  scope?: ScopeSource;
}

/** A filter as a SQL condition on `table`: `none` is false, so a filter that fails closes. */
export function filterToSql(table: string, filter: ScopeFilter): SQL {
  const column = (name: string) => sql`${sql.identifier(table)}.${sql.identifier(name)}`;
  switch (filter.kind) {
    case "all":
      return sql`true`;
    case "none":
      return sql`false`;
    case "own":
      return sql`${column(filter.column)} = ${filter.userId}`;
    case "group":
      return filter.groups.length === 0
        ? sql`false`
        : sql`${column(filter.column)} in (${sql.join(
            filter.groups.map((group) => sql`${group}`),
            sql`, `,
          )})`;
    case "any":
      return sql`(${sql.join(
        filter.of.map((each) => filterToSql(table, each)),
        sql` or `,
      )})`;
  }
}

/**
 * The functions for an application, from its services. No core, no role: `subjectOf` answers a
 * person with no role and no profile, so only a grant to nobody remains and everything refuses.
 */
export function namedPermissionsOf(services: Record<string, unknown>, rules?: () => NamedRules) {
  const { db, permissions, profiles, scope } = services as unknown as Services;
  return createNamedPermissions({
    rules: rules ?? rulesOnce,
    scope,
    async subjectOf(userId): Promise<Subject> {
      // The role first: Profiles counts a profile only when it is open to the role of the person.
      const role = (await permissions?.roleRefOf(userId)) ?? null;
      const profileIds = (await profiles?.profileIdsOf(userId, role?.id ?? null)) ?? [];
      return { role, profileIds };
    },
    async rowInScope(table, id, filter) {
      // One query by primary key, 0.1 ms measured (maquettes/permissions/v3).
      const result = await db.execute(
        sql`select 1 from ${sql.identifier(table)} where ${sql.identifier(table)}.id = ${id} and ${filterToSql(table, filter)} limit 1`,
      );
      return (Array.isArray(result) ? result : result.rows).length > 0;
    },
  });
}
