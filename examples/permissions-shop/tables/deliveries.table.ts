import { sql } from "drizzle-orm";
import { uuid, type AnyPgColumn, text, snakeCase, timestamp } from "drizzle-orm/pg-core";

import { ordersTable } from "./orders.table";

/** Deliveries */
export const deliveriesTable = snakeCase.table("deliveries", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  order_id: uuid()
    .notNull()
    .references((): AnyPgColumn => ordersTable.id),
  status: text({ enum: ["planned", "out", "delivered", "cancelled"] })
    .notNull()
    .default("planned"),
  courier_id: text().notNull(),
  group_id: text().notNull(),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
