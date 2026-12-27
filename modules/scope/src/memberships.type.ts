import { column, tableType } from "@neithly-com/sdk/table";

import { groups } from "./groups.type";
import { people } from "./people";

/**
 * Who is in which group, when a person may be in several: a table of the project (ADR 0100), the one
 * it marks with this type or the one Scope makes. Optional: a project where each person has one group
 * keeps it in the column Group of its users and needs no such table. Both columns link to a required
 * type, so a deleted person or group leaves no row where the table is Scope's own.
 */
export const memberships = tableType("Memberships", {
  unique: true,
  optional: true,
  columns: {
    person: column("Person", people.link()),
    group: column("Group", groups.link()),
  },
});
