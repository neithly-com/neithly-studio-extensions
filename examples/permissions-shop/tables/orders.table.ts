import { sql } from "drizzle-orm";
import { uuid, type AnyPgColumn, integer, text, snakeCase, timestamp } from "drizzle-orm/pg-core";

import { clientsTable } from "./clients.table";

/** Orders */
export const ordersTable = snakeCase.table("orders", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  client_id: uuid()
    .notNull()
    .references((): AnyPgColumn => clientsTable.id),
  total: integer().notNull(),
  status: text({ enum: ["pending", "paid", "cancelled", "shipped"] })
    .notNull()
    .default("pending"),
  owner_id: text().notNull(),
  group_id: text().notNull(),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
