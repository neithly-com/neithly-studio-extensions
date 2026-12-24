import { defineTable } from "@repo/extension-sdk";
import { snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** The business profiles of the application (Seller, Courier, Accounting). A person can hold several. */
export const profilesProfiles = defineTable(
  snakeCase.table("profiles_profiles", {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull().unique(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);
