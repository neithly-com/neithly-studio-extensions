import { groups } from "./groups.type";
import { people } from "./people";

/** Where the groups of a person come from. */
export type GroupSource = "none" | "column" | "table";

/**
 * Read from what the project linked, never from a file: a column "Group" on the people (one group), else
 * a table of groups with `scope_user_groups` (several), else no group, and "group" is not offered.
 */
export function sourceOf(): GroupSource {
  if (hasGroupColumn()) return "column";
  return hasGroupsTable() ? "table" : "none";
}

function hasGroupColumn(): boolean {
  try {
    return people.has("group");
  } catch {
    // Expected: no table of the project has the type Users yet, so there is no column to read.
    return false;
  }
}

/** Whether the groups have a parent: the column "Parent" of the table of groups is linked. */
export function isHierarchical(): boolean {
  try {
    return groups.has("parent");
  } catch {
    // Expected: no table of groups yet.
    return false;
  }
}

function hasGroupsTable(): boolean {
  try {
    return groups.table !== undefined;
  } catch {
    // Expected: no table of the project has the type Groups, the case of a project with no group.
    return false;
  }
}
