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
const table = snakeCase.table("auth_users", { id: text().primaryKey() });
const rows = {
  table,
  columns: { id: table.id },
  link: () => text().notNull().references(() => table.id, { onDelete: "cascade" }),
};
export const users = { with: () => rows };
JS
