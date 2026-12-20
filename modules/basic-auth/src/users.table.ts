import { defineTable } from "@repo/extension-sdk";
import { snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** The people who sign in with an email and a password. The email is stored in lower case. */
export const basicAuthUsers = defineTable(
  snakeCase.table("basic_auth_users", {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull().unique(),
    passwordHash: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);
