import { defineTable, privateColumn } from "@repo/extension-sdk";
import { integer, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { people } from "./people";

/**
 * The accounts of version 1. Nothing writes it any more: at start, each one is moved to its person
 * and its password (`move.ts`), and `personId` says it was. It stays so that an application put back
 * on version 1 still opens them, and a row goes with its person, so that no hash outlives them.
 */
export const basicAuthUsers = defineTable(
  snakeCase.table("basic_auth_users", {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull().unique(),
    passwordHash: privateColumn(text().notNull()),
    sessionVersion: integer().notNull().default(0),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    personId: people.link(),
  }),
);
