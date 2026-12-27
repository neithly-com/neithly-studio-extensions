import { text, snakeCase } from "drizzle-orm/pg-core";

/** Who is in which group: mark this table with the type Memberships when Scope is added (Person: person_id, Group: group_id). */
export const membershipsTable = snakeCase.table("memberships", {
  person_id: text().notNull(),
  group_id: text().notNull(),
});
