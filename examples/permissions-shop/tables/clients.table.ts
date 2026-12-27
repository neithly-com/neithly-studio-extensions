import { sql } from "drizzle-orm";
import { text, snakeCase, uuid, timestamp } from "drizzle-orm/pg-core";

/** Clients */
export const clientsTable = snakeCase.table("clients", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text().notNull(),
  email: text().notNull(),
  owner_id: text().notNull(),
  group_id: text().notNull(),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
