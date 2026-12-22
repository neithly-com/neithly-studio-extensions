import { defineTable, privateColumn } from "@repo/extension-sdk";
import { snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** The people who sign in with an email and a password. The email is stored in lower case. */
export const basicAuthUsers = defineTable(
  snakeCase.table("basic_auth_users", {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull().unique(),
    // Hidden by default in the Database page of the console (R52): a hash is still a secret.
    passwordHash: privateColumn(text().notNull()),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);
