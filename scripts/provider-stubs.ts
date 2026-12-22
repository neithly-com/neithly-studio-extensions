// Loads the provider of a module in `node --test`, with no dependency: the SDK and Drizzle, which only
// a project of the platform has, are replaced by what a provider uses of them, and the imports of the
// modules find their `.ts` file. An account is read among the rows the test gives, by one equality.
import { registerHooks } from "node:module";

const STUBS: Record<string, string> = {
  "@repo/extension-sdk":
    "export const [defineProvider, defineTable, privateColumn] = Array(3).fill((it) => it);",
  "drizzle-orm": "export const eq = (column, value) => ({ column, value });",
  // A column is known by the name the table gives it, whatever its type and its options.
  "drizzle-orm/pg-core": `
    const column = () => new Proxy({}, { get: (_, key, self) => (key === "then" ? undefined : () => self) });
    export const [bigint, text, timestamp, uuid] = [column, column, column, column];
    export const snakeCase = {
      table: (name, columns) => Object.fromEntries(Object.keys(columns).map((key) => [key, name + "." + key])),
    };`,
};

registerHooks({
  resolve(specifier, context, next) {
    const stub = STUBS[specifier];
    if (stub !== undefined) {
      return { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true };
    }
    const local = specifier.startsWith("./") && !specifier.endsWith(".ts");
    return next(local ? `${specifier}.ts` : specifier, context);
  },
});

/** A database whose table holds `rows` (named as in the table), and what was asked of it. */
export function databaseOf(rows: Record<string, unknown>[]) {
  const asked: { column: string; value: unknown }[] = [];
  const db = {
    select: (fields: Record<string, string>) => ({
      from: () => ({
        where: (condition: { column: string; value: unknown }) => ({
          limit: async (count: number) => {
            asked.push(condition);
            const nameOf = (column: string) => column.slice(column.indexOf(".") + 1);
            return rows
              .filter((row) => row[nameOf(condition.column)] === condition.value)
              .slice(0, count)
              .map((row) =>
                Object.fromEntries(
                  Object.entries(fields).map(([key, column]) => [key, row[nameOf(column)]]),
                ),
              );
          },
        }),
      }),
    }),
  };
  return { db, asked };
}

/** A request that carries `token`, or none. */
export const requestWith = (token?: string) => ({
  headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
});
