import { sql } from "drizzle-orm";

import type { Db } from "./context";
import { rowsOf } from "./rows";
import type { ScopeSettings } from "./settings";

export type MissingIndex = { tableName: string; column: string; rows: number };

/** Past this many rows, a scope column without an index makes a page cost hundreds of milliseconds. */
export const INDEX_FROM_ROWS = 100_000;

/**
 * The protected tables whose owner or group column starts no index, when the table is big enough for
 * it to matter (measured: "the person's own" on 2 million rows takes 283 ms a page without one, 0.4 ms
 * with). The check of the project turns each into a message. The rows are the estimate of the
 * database, which is what it plans with and costs nothing to read.
 */
export async function missingIndexes(
  db: Db,
  settings: ScopeSettings,
  fromRows = INDEX_FROM_ROWS,
): Promise<MissingIndex[]> {
  const protectedTables = Object.entries(settings.tables).map(
    ([name, columns]) => sql`(${name}, ${columns.ownerColumn}, ${columns.groupColumn})`,
  );
  if (protectedTables.length === 0) return [];
  const result = await db.execute(sql`
    select t.table_name as "tableName", c.column_name as "column", cls.reltuples::bigint as rows
    from (values ${sql.join(protectedTables, sql`, `)}) as t(table_name, owner_column, group_column)
    join pg_class cls on cls.relname = t.table_name and cls.relkind = 'r'
      and cls.relnamespace = (select oid from pg_namespace where nspname = current_schema())
    cross join lateral (values (t.owner_column), (t.group_column)) as c(column_name)
    where c.column_name is not null
      and cls.reltuples >= ${fromRows}
      and not exists (
        select 1 from pg_index i
        join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
        where i.indrelid = cls.oid and a.attname = c.column_name and i.indisvalid and i.indpred is null
      )
    order by 1, 2`);
  return rowsOf<{ tableName: string; column: string; rows: string | number }>(result).map((row) => ({
    ...row,
    rows: Number(row.rows),
  }));
}
