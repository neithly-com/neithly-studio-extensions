// The hook `api.person-created@1` of the core against a real PostgreSQL
// (`scripts/integration-setup.sh`, then `PGURL=postgres://… node --import ./scripts/resolve-ts.mjs --test`).
// What matters: the role of a person deleted is cleared when they come back, and a role given with the
// row, in the same moment, is never undone by a late call.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { drizzle } from "drizzle-orm/node-postgres";
import { pushSchema } from "drizzle-kit/api-postgres";
import pg from "pg";

import { clearRoleOfAbsent, drizzleStore } from "../src/drizzle-store.ts";
import { permissionsDone } from "../src/done.table.ts";
import { permissionsUserRoles } from "../src/user-roles.table.ts";

const url = process.env["PGURL"];
if (url === undefined) throw new Error("PGURL is not set: the integration tests need a PostgreSQL");
const admin = new pg.Pool({ connectionString: url, max: 1 });
const databaseName = `permissions_it_${process.pid}`;
const parsed = new URL(url);
parsed.pathname = `/${databaseName}`;
const pool = new pg.Pool({ connectionString: parsed.toString(), max: 4 });
// An idle connection cut by the drop of the database at the end is not an error of a test.
pool.on("error", () => {});
const db = drizzle({ client: pool });

before(async () => {
  await admin.query(`create database ${databaseName}`);
  const { apply } = await pushSchema({ permissionsUserRoles, permissionsDone }, db as never);
  await apply();
  await pool.query("create table auth_users (id text primary key)");
});

after(async () => {
  await pool.end();
  await admin.query(`drop database if exists ${databaseName} with (force)`);
  await admin.end();
});

const roleOf = async (id: string) =>
  (await pool.query("select role_id from permissions_user_roles where user_id = $1", [id])).rows[0]?.role_id;

test("the role kept under an id with no row is cleared", async () => {
  await drizzleStore(db as never).writeRoleId("deleted", "r_admin");
  await clearRoleOfAbsent(db as never, "deleted");
  assert.equal(await roleOf("deleted"), undefined);
});

test("a role given with the row is kept, whatever the late call of the hook", async () => {
  await pool.query("insert into auth_users (id) values ('fresh')");
  await drizzleStore(db as never).writeRoleId("fresh", "r_seller");
  await clearRoleOfAbsent(db as never, "fresh");
  assert.equal(await roleOf("fresh"), "r_seller");
});

test("two calls at once on an id with no row clear it once and fail neither", async () => {
  await drizzleStore(db as never).writeRoleId("twice", "r_manager");
  await Promise.all([clearRoleOfAbsent(db as never, "twice"), clearRoleOfAbsent(db as never, "twice")]);
  assert.equal(await roleOf("twice"), undefined);
});
