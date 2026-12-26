import { sql } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

import type { Scope } from "./access";
import { rowsOf } from "./drizzle-store";
import type { RowCounter } from "./simulate";

type Db = PgAsyncDatabase<NodePgQueryResultHKT>;

/** A count that takes longer is stopped: the route of the tool gives 8 s to the whole simulation. */
const LIMIT_MS = 2500;

/** Postgres: the statement was cancelled by `statement_timeout`. */
const TIMEOUT = "57014";

const codeOf = (error: unknown): unknown => {
  const e = error as { code?: unknown; cause?: { code?: unknown } };
  return e.code ?? e.cause?.code;
};

/**
 * Counts the rows of the protected tables on the database of Dev, read only: each count is its own
 * transaction, read only, with a time limit, so a table that is too big says `too-long` (null)
 * instead of holding the route. The tables come from the rules and the column from Scope, both
 * quoted as identifiers; the column must also exist in the table, or the count is refused.
 * Nothing of the input of the simulation reaches a query.
 */
export function rowCounter(db: Db, tables: readonly string[], signal?: AbortSignal): RowCounter {
  const protectedTable = (table: string) => {
    if (!tables.includes(table)) throw new Error(`The table ${table} is not protected by the rules`);
    return sql.identifier(table);
  };
  const run = async (query: ReturnType<typeof sql>): Promise<number | null> => {
    if (signal?.aborted) return null;
    try {
      return await db.transaction(async (tx) => {
        await tx.execute(sql`set transaction read only`);
        await tx.execute(sql.raw(`set local statement_timeout = ${LIMIT_MS}`));
        const [row] = rowsOf<{ n: string | number }>(await tx.execute(query));
        return Number(row?.n ?? 0);
      });
    } catch (error) {
      if (codeOf(error) === TIMEOUT) return null;
      throw error;
    }
  };
  const hasColumn = async (table: string, column: string) => {
    const found = await db.execute(
      sql`select 1 as n from information_schema.columns where table_schema = current_schema() and table_name = ${table} and column_name = ${column}`,
    );
    return rowsOf(found).length > 0;
  };
  return {
    total: async (table) => run(sql`select count(*) as n from ${protectedTable(table)}`),
    async visible(table: string, scope: Scope) {
      const from = protectedTable(table);
      if (scope.kind === "all") return run(sql`select count(*) as n from ${from}`);
      if (scope.kind === "none") return 0;
      if (!(await hasColumn(table, scope.column))) {
        throw new Error(`The column ${scope.column} is not in the table ${table}`);
      }
      const column = sql`${from}.${sql.identifier(scope.column)}::text`;
      if (scope.kind === "own") return run(sql`select count(*) as n from ${from} where ${column} = ${scope.userId}`);
      if (scope.groups.length === 0) return 0;
      const groups = sql.join(scope.groups.map((group) => sql`${group}`), sql`, `);
      return run(sql`select count(*) as n from ${from} where ${column} in (${groups})`);
    },
  };
}
