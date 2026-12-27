#!/bin/sh
# What the tests that use a real database (modules/*/integration) need: Drizzle and the PostgreSQL
# driver in node_modules, and a stand-in for the SDK, whose `define…()` only give a mark to what they
# take. Nothing is saved: the repository has no package.json, an extension runs in a project.
set -eu
cd "$(dirname "$0")/.."
npm install --no-save --no-package-lock --no-audit --no-fund drizzle-orm@1.0.0-rc.5 drizzle-kit@1.0.0-rc.5 pg@8
sdk=node_modules/@repo/extension-sdk
mkdir -p "$sdk"
echo '{"name":"@repo/extension-sdk","version":"0.0.0","type":"module","exports":"./index.js"}' > "$sdk/package.json"
echo 'export const defineTable = (table) => table;' > "$sdk/index.js"
# The people of a project (ADR 0100): a table `auth_users` and a column that points at it, deleting with it.
people=node_modules/@neithly-com/sdk
mkdir -p "$people"
echo '{"name":"@neithly-com/sdk","version":"0.0.0","type":"module","exports":{"./table":"./table.js"}}' > "$people/package.json"
cat > "$people/table.js" <<'JS'
import { snakeCase, text } from "drizzle-orm/pg-core";
// What a project links (ADR 0100), as a test chooses it: `globalThis.linking` = { group, groups }.
// `group` is the column of the people that answers "Group" (or none); `groups` is whether a table has the type.
const linking = () => globalThis.linking ?? { group: false, groups: true };
const table = snakeCase.table("auth_users", { id: text().primaryKey(), team: text() });
const link = (target, onDelete = "cascade") => () =>
  text().notNull().references(() => target.id, { onDelete });
export const column = (label, builder, options = {}) => ({ label, builder, options });
export const self = () => text();
export const users = {
  with: () => ({
    table,
    columns: { id: table.id, get group() { return linking().group ? table.team : undefined; } },
    has: (name) => name === "group" && linking().group,
    link: link(table),
  }),
};
const equipes = snakeCase.table("equipes", { id: text().primaryKey(), label: text(), parentId: text() });
const members = snakeCase.table("team_members", {
  userId: text().notNull().references(() => table.id, { onDelete: "cascade" }),
  groupId: text().notNull().references(() => equipes.id, { onDelete: "cascade" }),
});
const rowsOf = (t, columns) => ({ table: t, columns, has: () => true, link: link(t) });
export const tableType = (label) =>
  label === "Memberships"
    ? { table: () => (linking().memberships === false ? undefined : rowsOf(members, { person: members.userId, group: members.groupId })) }
    : {
        get table() {
          if (!linking().groups) throw new Error("No table of the project has the type Groups");
          return equipes;
        },
        columns: { id: equipes.id, name: equipes.label, parent: equipes.parentId },
        has: (name) => name !== "parent" || linking().parent !== false,
        link: link(equipes),
      };
JS
