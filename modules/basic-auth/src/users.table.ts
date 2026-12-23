import { defineTable, privateColumn } from "@repo/extension-sdk";
import { integer, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** The people who sign in with an email and a password. The email is stored in lower case. */
export const basicAuthUsers = defineTable(
  snakeCase.table("basic_auth_users", {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull().unique(),
    // Private: the tool never gives it to a reader, and the console hides it.
    passwordHash: privateColumn(text().notNull()),
    // Raised at each sign-out: the tokens signed before no longer say anyone.
    sessionVersion: integer().notNull().default(0),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);
