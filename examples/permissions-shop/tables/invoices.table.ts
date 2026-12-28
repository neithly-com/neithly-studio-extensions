import { sql } from "drizzle-orm";
import { uuid, type AnyPgColumn, integer, text, snakeCase, timestamp } from "drizzle-orm/pg-core";

import { ordersTable } from "./orders.table";

/** Invoices */
export const invoicesTable = snakeCase.table("invoices", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  order_id: uuid()
    .notNull()
    .references((): AnyPgColumn => ordersTable.id),
  amount: integer().notNull(),
  status: text({ enum: ["draft", "sent", "paid"] })
    .notNull()
    .default("draft"),
  group_id: text().notNull(),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
