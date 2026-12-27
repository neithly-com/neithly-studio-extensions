import { column, users } from "@neithly-com/sdk/table";
import { text } from "drizzle-orm/pg-core";

/**
 * The people of the project: the table of type Users, whatever it is called (ADR 0100). Scope asks for
 * the identifier, and for a column "Group" that is optional: a project that gives it has one group per
 * person in its own table, and one that does not may keep several in `scope_user_groups`.
 */
export const people = users.with({ group: column("Group", text(), { optional: true }) });
