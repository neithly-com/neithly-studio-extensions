#!/bin/sh
# What a module that points at the people of a project does to PostgreSQL (ADR 0100): the module is built
# in a witness project of the tool whose people are a table that is NOT `auth_users` (`clients`, with a
# serial id), its tables are made by drizzle-kit, and the foreign key is tried: a role goes with its
# person, and none is given to someone with no row.
#   usage: witness-people.sh <module folder> <extension key> [table [column value]]
#   the table defaults to permissions_user_roles (role_id, r_seller); another module names its own.
# Needs: CLI (path of the built `neithly-studio.js` of the tool), PGURL (a superuser of a PostgreSQL).
# WITNESS_PREPARE: a program given the witness folder once it exists (only a sandbox with no access to the net needs it).
set -eu
module="$1"
key="$2"
table="${3:-permissions_user_roles}"
column="${4:-role_id}"
value="${5:-r_seller}"
: "${CLI:?the built neithly-studio.js of the tool}"
: "${PGURL:?a superuser of a PostgreSQL}"
cd "$module"
# The first pass makes the witness project; it stops at the tables, since the project has no table of
# people yet. A project of the tool says its choice in packages/db/src/table-types.ts, written by the console.
node "$CLI" extension check --level build > /dev/null 2>&1 || true
witness=$(ls -dt "${TMPDIR:-/tmp}"/neithly-studio-check/*/check-project | head -1)
"${WITNESS_PREPARE:-true}" "$witness"
mkdir -p "$witness/packages/db/src/tables"
cat > "$witness/packages/db/src/tables/clients.table.ts" <<'TS'
import { serial, snakeCase, text } from "drizzle-orm/pg-core";

export const clients = snakeCase.table("clients", {
  id: serial().primaryKey(),
  firstName: text(),
});
TS
cat > "$witness/packages/db/src/table-types.ts" <<TS
import { linked, tableTypes } from "@repo/extension-sdk/table-types";

import { clients } from "./tables/clients.table";

export const types = tableTypes({
  users: linked(clients, { id: "id", name: ["firstName"], columns: { "$key": {} } }),
});
TS
grep -q clients.table "$witness/packages/db/src/schema.ts" || echo 'export * from "./tables/clients.table";' >> "$witness/packages/db/src/schema.ts"
node "$CLI" extension check --level build
database="witness_$$"
psql "$PGURL" -q -c "create database $database"
url=$(node -e 'const u=new URL(process.argv[1]); u.pathname="/"+process.argv[2]; console.log(u.href)' "$PGURL" "$database")
(cd "$witness/packages/db" && DATABASE_URL="$url" node node_modules/drizzle-kit/bin.cjs push --force > /dev/null)
psql "$url" -v ON_ERROR_STOP=1 -q <<SQL
insert into clients (first_name) values ('Ada'), ('Bob');
insert into $table (user_id, $column) values (1, '$value'), (2, '$value');
delete from clients where id = 1;
do \$\$ begin
  if (select count(*) from $table) <> 1 then raise exception 'the role of a deleted person stayed'; end if;
  begin
    insert into $table (user_id, $column) values (99, '$value');
    raise exception 'a role was given to a person with no row';
  exception when foreign_key_violation then null;
  end;
end \$\$;
SQL
# The old roles of `auth_users`, copied once and only for people who have a row: a test of the module
# that runs its own code, in the `packages/db` of the witness, which already depends on it. The test
# setup of that package works in the database of the URL with `_test` after its name: made the same way.
if [ -f witness/old-roles.test.ts ]; then
  psql "$PGURL" -q -c "create database ${database}_test"
  test_url=$(node -e 'const u=new URL(process.argv[1]); u.pathname="/"+process.argv[2]+"_test"; console.log(u.href)' "$PGURL" "$database")
  (cd "$witness/packages/db" && DATABASE_URL="$test_url" node node_modules/drizzle-kit/bin.cjs push --force > /dev/null)
  cp witness/old-roles.test.ts "$witness/packages/db/src/old-roles.test.ts"
  (cd "$witness/packages/db" && DATABASE_URL="$url" node node_modules/vitest/vitest.mjs run src/old-roles.test.ts)
  rm "$witness/packages/db/src/old-roles.test.ts"
  psql "$PGURL" -q -c "drop database ${database}_test"
fi
psql "$PGURL" -q -c "drop database $database"
echo "witness-people: a role goes with its person, and none is given to a person with no row"
