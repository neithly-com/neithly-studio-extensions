#!/bin/sh
# What a module that points at the people of a project does to PostgreSQL (ADR 0100): the module is built
# in a witness project of the tool whose people are a table that is NOT `auth_users` (`clients`, with a
# serial id), its tables are made by drizzle-kit, and the foreign key is tried: a role goes with its
# person, and none is given to someone with no row.
#   usage: witness-people.sh <module folder> <extension key>
# Needs: CLI (path of the built `neithly-studio.js` of the tool), PGURL (a superuser of a PostgreSQL).
# WITNESS_PREPARE: a program given the witness folder once it exists (only a sandbox with no access to the net needs it).
set -eu
module="$1"
key="$2"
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
  // What Basic Auth asks of the people; the other modules ask for no column.
  mail: text(),
});
TS
asked=""
[ "$key" = neithly-com--basic-auth ] && asked='email: "mail"'
# Scope also asks for a table of type Groups (ADR 0100): a table of the project, whose id is a number here.
extra_import=""; extra_type=""
if [ "$key" = neithly-com--scope ]; then
  cat > "$witness/packages/db/src/tables/crews.table.ts" <<'TS'
import { serial, snakeCase, text } from "drizzle-orm/pg-core";

export const crews = snakeCase.table("crews", {
  id: serial().primaryKey(),
  title: text(),
  parentId: text(),
});
TS
  grep -q crews.table "$witness/packages/db/src/schema.ts" || echo 'export * from "./tables/crews.table";' >> "$witness/packages/db/src/schema.ts"
  extra_import='import { crews } from "./tables/crews.table";'
  extra_type=', "neithly-com--scope:groups": [linked(crews, { id: "id", columns: { "neithly-com--scope": { name: "title", parent: "parentId" } } })]'
fi
cat > "$witness/packages/db/src/table-types.ts" <<TS
import { linked, tableTypes } from "@repo/extension-sdk/table-types";

import { clients } from "./tables/clients.table";
$extra_import

export const types = tableTypes({
  users: linked(clients, { id: "id", name: ["firstName"], columns: { "$key": { $asked } } })$extra_type,
});
TS
grep -q clients.table "$witness/packages/db/src/schema.ts" || echo 'export * from "./tables/clients.table";' >> "$witness/packages/db/src/schema.ts"
node "$CLI" extension check --level build
if [ "$key" = neithly-com--scope ]; then
  # Scope keeps no table of its own: its memberships are a table of the project (ADR 0100, optional type), so there is no key of its own to try.
  echo "witness-people: scope builds in a project with a table of groups, and keeps no table that follows a person"
  exit 0
fi
database="witness_$$"
psql "$PGURL" -q -c "create database $database"
url=$(node -e 'const u=new URL(process.argv[1]); u.pathname="/"+process.argv[2]; console.log(u.href)' "$PGURL" "$database")
(cd "$witness/packages/db" && DATABASE_URL="$url" node node_modules/drizzle-kit/bin.cjs push --force > /dev/null)
# What the module keeps for each person: its table, the columns, and a row for person 1 and one for person 2.
kept=permissions_user_roles; columns="user_id, role_id"; rows="(1, 'r_admin'), (2, 'r_seller')"; extra="(99, 'r_seller')"
if [ "$key" = neithly-com--basic-auth ]; then
  kept=basic_auth_passwords; columns="person_id, hash"; rows="(1, 'a'), (2, 'b')"; extra="(99, 'c')"
fi
psql "$url" -v ON_ERROR_STOP=1 -q <<SQL
insert into clients (first_name) values ('Ada'), ('Bob');
insert into $kept ($columns) values $rows;
delete from clients where id = 1;
do \$\$ begin
  if (select count(*) from $kept) <> 1 then raise exception 'what a deleted person had stayed'; end if;
  begin
    insert into $kept ($columns) values $extra;
    raise exception 'a row was kept for a person with no row';
  exception when foreign_key_violation then null;
  end;
end \$\$;
SQL
# What the module moves from its older version, such as the old roles of `auth_users`: a test of the
# module that runs its own code, in the `packages/db` of the witness, which already depends on it. The
# test setup of that package works in the database of the URL with `_test` after its name: made the
# same way.
for test in witness/*.test.ts; do
  [ -f "$test" ] || continue
  psql "$PGURL" -q -c "create database ${database}_test"
  test_url=$(node -e 'const u=new URL(process.argv[1]); u.pathname="/"+process.argv[2]+"_test"; console.log(u.href)' "$PGURL" "$database")
  (cd "$witness/packages/db" && DATABASE_URL="$test_url" node node_modules/drizzle-kit/bin.cjs push --force > /dev/null)
  name=$(basename "$test")
  cp "$test" "$witness/packages/db/src/$name"
  (cd "$witness/packages/db" && DATABASE_URL="$url" node node_modules/vitest/vitest.mjs run "src/$name")
  rm "$witness/packages/db/src/$name"
  psql "$PGURL" -q -c "drop database ${database}_test"
done
psql "$PGURL" -q -c "drop database $database"
echo "witness-people: what a module keeps goes with its person, and none is kept for a person with no row"
