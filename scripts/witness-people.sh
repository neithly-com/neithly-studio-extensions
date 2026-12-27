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
# What the module keeps for each person: its table, the columns, and a row for person 1 and one for person 2.
case "$key" in
  neithly-com--scope)
    kept=scope_user_groups; columns="user_id, group_id"; rows="(1, 'g1'), (2, 'g1')"; extra="(99, 'g1')" ;;
  *)
    kept=permissions_user_roles; columns="user_id, role_id"; rows="(1, 'r_admin'), (2, 'r_seller')"; extra="(99, 'r_seller')" ;;
esac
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
psql "$PGURL" -q -c "drop database $database"
echo "witness-people: what a module keeps goes with its person, and none is kept for a person with no row"
