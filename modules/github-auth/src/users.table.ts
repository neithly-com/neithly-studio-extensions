import { defineTable } from "@repo/extension-sdk";
import { bigint, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** The people who signed in with GitHub, by their GitHub id: their login can change. */
export const githubAuthUsers = defineTable(
  snakeCase.table("github_auth_users", {
    id: uuid().primaryKey().defaultRandom(),
    githubId: bigint({ mode: "number" }).notNull().unique(),
    login: text().notNull(),
    name: text(),
    email: text(),
    avatarUrl: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);
