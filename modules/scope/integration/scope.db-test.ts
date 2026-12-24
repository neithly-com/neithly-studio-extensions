// Scope against a real PostgreSQL (`scripts/integration-setup.sh`, then `PGURL=postgres://… node --test`).
// What is proved here is the one thing that matters: a row out of a person's scope is not read, not
// changed and not deleted, by the same conditions an application writes in its queries.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { pgTable, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { pushSchema } from "drizzle-kit/api-postgres";
import pg from "pg";

import { permissionsRoles } from "../../permissions/src/roles.table.ts";
import { permissionsUserRoles } from "../../permissions/src/user-roles.table.ts";
import { scopeConfig } from "../src/config.table.ts";
import { scopeGroupPaths } from "../src/group-paths.table.ts";
import { scopeGroups } from "../src/groups.table.ts";
import { scopeRules } from "../src/rules.table.ts";
import { scopeTables } from "../src/tables-protected.table.ts";
import { scopeUserGroups } from "../src/user-groups.table.ts";
import { groupAdmin, TreeRefused } from "../src/group-admin.ts";
import { missingIndexes } from "../src/index-check.ts";
import { RuleRefused, rulesAdmin } from "../src/rules-admin.ts";
import { scopeFor } from "../src/scope.ts";

const orders = snakeCase.table("orders", {
  id: uuid().primaryKey().defaultRandom(),
  title: text().notNull(),
  ownerId: text(),
  teamId: text(),
});
const people = snakeCase.table("employees", { id: text().primaryKey(), teamId: text() });

const url = process.env["PGURL"];
if (url === undefined) throw new Error("PGURL is not set: the integration tests need a PostgreSQL");
const admin = new pg.Pool({ connectionString: url, max: 1 });
const databaseName = `scope_it_${process.pid}`;
// A database of its own: the schema is pushed into `public`, and dropped with the database.
const pool = new pg.Pool({ connectionString: withDatabase(url, databaseName), max: 8 });
// An idle connection cut by the drop of the database at the end is not an error of a test.
pool.on("error", () => {});
const db = drizzle({ client: pool });
const scope = scopeFor(db as never);
const groups = groupAdmin(db as never);
const rules = rulesAdmin(db as never);

function withDatabase(connection: string, name: string) {
  const parsed = new URL(connection);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

const ids: Record<string, string> = {};
const titlesOf = async (where: ReturnType<typeof sql>) =>
  (await db.select({ title: orders.title }).from(orders).where(where).orderBy(orders.title)).map((r) => r.title);

before(async () => {
  await admin.query(`create database ${databaseName}`);
  const schema = { permissionsRoles, permissionsUserRoles, scopeConfig, scopeGroups, scopeGroupPaths, scopeUserGroups, scopeRules, scopeTables, orders, people };
  const { apply } = await pushSchema(schema, db as never);
  await apply();
  const roles = await db
    .insert(permissionsRoles)
    .values([
      { name: "Admin", system: true },
      { name: "Seller" },
      { name: "Manager" },
      { name: "Supervisor" },
      { name: "Nothing" },
    ])
    .returning();
  for (const role of roles) ids[role.name] = role.id;
  const roleOf = { ada: "Seller", bob: "Seller", cat: "Manager", dan: "Supervisor", eve: "Nothing", root: "Admin" };
  await db.insert(permissionsUserRoles).values(Object.entries(roleOf).map(([userId, name]) => ({ userId, roleId: ids[name]! })));

  // Direction > North > Lille, Paris; Lille > Sales.
  await db.insert(scopeConfig).values({ groupSource: "table", hierarchical: true });
  await groups.createGroup("dir", "Direction");
  await groups.createGroup("north", "North", "dir");
  await groups.createGroup("lille", "Lille", "north");
  await groups.createGroup("paris", "Paris", "north");
  await groups.createGroup("sales", "Sales", "lille");
  await groups.createGroup("south", "South", "dir");
  await db.insert(scopeUserGroups).values([
    { userId: "ada", groupId: "lille" },
    { userId: "bob", groupId: "paris" },
    { userId: "cat", groupId: "north" },
    { userId: "dan", groupId: "lille" },
    { userId: "dan", groupId: "south" }, // several groups for one person
  ]);

  await rules.protectTable("orders", "owner_id", "team_id");
  await rules.saveRule(ids["Seller"]!, "orders", { action: "row", scope: "own", levels: 0 });
  // The Manager sees the whole table but changes only what is in the group, with its sub-groups.
  await rules.saveRule(ids["Manager"]!, "orders", { action: "row", scope: "group", levels: 1 });
  await rules.saveRule(ids["Manager"]!, "orders", { action: "read", scope: "all", levels: 0 });
  await rules.saveRule(ids["Supervisor"]!, "orders", { action: "row", scope: "group", levels: -1 });

  await db.insert(orders).values([
    { title: "ada-lille", ownerId: "ada", teamId: "lille" },
    { title: "bob-paris", ownerId: "bob", teamId: "paris" },
    { title: "bob-lille", ownerId: "bob", teamId: "lille" },
    { title: "ada-sales", ownerId: "ada", teamId: "sales" },
    { title: "x-south", ownerId: "zed", teamId: "south" },
    { title: "x-dir", ownerId: "zed", teamId: "dir" },
    { title: "x-north", ownerId: "zed", teamId: "north" },
    { title: "x-none", ownerId: null, teamId: null },
  ]);
});

after(async () => {
  await pool.end();
  await admin.query(`drop database ${databaseName} with (force)`);
  await admin.end();
});

const all = async () => (await titlesOf(sql`true`)).length;

test("their own: a person reads only the rows that are theirs", async () => {
  assert.deepEqual(await titlesOf(await scope.scoped(orders, { id: "ada" })), ["ada-lille", "ada-sales"]);
  assert.deepEqual(await titlesOf(await scope.scoped(orders, { id: "bob" })), ["bob-lille", "bob-paris"]);
});

test("their own: a row of someone else is not changed, not deleted, not found by id", async () => {
  const [target] = await db.select().from(orders).where(eq(orders.title, "bob-lille"));
  const ada = { id: "ada" };
  const updated = await db
    .update(orders)
    .set({ title: "taken" })
    .where(and(eq(orders.id, target!.id), await scope.scoped(orders, ada, "update")))
    .returning();
  assert.equal(updated.length, 0);
  const deleted = await db
    .delete(orders)
    .where(and(eq(orders.id, target!.id), await scope.scoped(orders, ada, "delete")))
    .returning();
  assert.equal(deleted.length, 0);
  assert.equal(await scope.inScope(orders, ada, "read", target!.id), false);
  const [still] = await db.select().from(orders).where(eq(orders.id, target!.id));
  assert.equal(still?.title, "bob-lille");
  // Her own row, with the same conditions, goes through.
  const [mine] = await db.select().from(orders).where(eq(orders.title, "ada-lille"));
  assert.equal(await scope.inScope(orders, ada, "read", mine!.id), true);
  const changed = await db
    .update(orders)
    .set({ title: "ada-lille" })
    .where(and(eq(orders.id, mine!.id), await scope.scoped(orders, ada, "update")))
    .returning();
  assert.equal(changed.length, 1);
});

test("their own: a row cannot be created for someone else, nor handed over", async () => {
  const ada = { id: "ada" };
  assert.equal(await scope.canWrite(orders, ada, "create", { title: "t", ownerId: "ada" }), true);
  assert.equal(await scope.canWrite(orders, ada, "create", { title: "t", ownerId: "bob" }), false);
  assert.equal(await scope.canWrite(orders, ada, "create", { title: "t" }), false);
  assert.equal(await scope.canWrite(orders, ada, "update", { ownerId: "bob" }), false);
  assert.equal(await scope.canWrite(orders, ada, "update", { title: "only the title" }), true);
});

test("group, n+1: the group and the sub-groups one level below, and nothing else", async () => {
  // cat is in North: North, Lille, Paris (not Sales, not Direction, not South).
  assert.deepEqual(await titlesOf(await scope.scoped(orders, { id: "cat" }, "update")), [
    "ada-lille",
    "bob-lille",
    "bob-paris",
    "x-north",
  ]);
});

test("a per-action scope wins over the line: reads all, changes only the group", async () => {
  const cat = { id: "cat" };
  assert.equal(await all(), 8);
  assert.equal((await titlesOf(await scope.scoped(orders, cat, "read"))).length, 8);
  assert.equal(await scope.scopeOf(orders, cat, "read"), "all");
  assert.equal(await scope.scopeOf(orders, cat, "delete"), "group");
  const [south] = await db.select().from(orders).where(eq(orders.title, "x-south"));
  const gone = await db.delete(orders).where(and(eq(orders.id, south!.id), await scope.scoped(orders, cat, "delete"))).returning();
  assert.equal(gone.length, 0);
});

test("group, n-1: the group and the one above, several groups for a person added up", async () => {
  // dan is in Lille (above: North) and South (above: Direction).
  assert.deepEqual(await titlesOf(await scope.scoped(orders, { id: "dan" })), [
    "ada-lille",
    "bob-lille",
    "x-dir",
    "x-north",
    "x-south",
  ]);
});

test("closed: no role, a role with no rule, a rule on another table, and null scope columns", async () => {
  assert.deepEqual(await titlesOf(await scope.scoped(orders, { id: "stranger" })), []);
  assert.deepEqual(await titlesOf(await scope.scoped(orders, { id: "eve" })), []);
  // A row with no owner and no group is in no one's scope.
  for (const [user, action] of [["ada", "read"], ["bob", "read"], ["cat", "update"], ["dan", "read"]] as const) {
    assert.ok(!(await titlesOf(await scope.scoped(orders, { id: user }, action))).includes("x-none"));
  }
});

test("a table that is not protected is not narrowed; an Admin passes over the rules", async () => {
  assert.equal(await scope.scopeOf(people, { id: "eve" }), "all");
  assert.equal(await scope.scopeOf(orders, { id: "root" }, "delete"), "all");
});

test("a rule that cannot work is refused when saved", async () => {
  await assert.rejects(rules.saveRule(ids["Seller"]!, "orders", { action: "row", scope: "group", levels: 4 }), RuleRefused);
  await assert.rejects(rules.saveRule(ids["Seller"]!, "invoices", { action: "row", scope: "all", levels: 0 }), RuleRefused);
  await assert.rejects(rules.protectTable('orders"; drop table orders; --', null, null), RuleRefused);
  const rows = await db.select().from(scopeRules).where(eq(scopeRules.roleId, ids["Seller"]!));
  assert.equal(rows.length, 1);
});

test("moving a group changes who sees what, at once", async () => {
  // Paris moves under South: cat (North, n+1) no longer reaches it.
  await groups.moveGroup("paris", "south");
  assert.ok(!(await titlesOf(await scope.scoped(orders, { id: "cat" }, "update"))).includes("bob-paris"));
  await groups.moveGroup("paris", "north");
  assert.ok((await titlesOf(await scope.scoped(orders, { id: "cat" }, "update"))).includes("bob-paris"));
});

test("the tree refuses a cycle and a tree that is too tall, and keeps what it had", async () => {
  await assert.rejects(groups.moveGroup("dir", "sales"), (e) => e instanceof TreeRefused && e.reason === "cycle");
  // Ten levels below a root are allowed, the eleventh is refused with a message that says the limit.
  let parent = "sales"; // dir > north > lille > sales: 3 levels
  for (let level = 4; level <= 10; level++) {
    await groups.createGroup(`deep${level}`, `Deep ${level}`, parent);
    parent = `deep${level}`;
  }
  await assert.rejects(
    groups.createGroup("deep11", "Deep 11", parent),
    (e) => e instanceof TreeRefused && e.reason === "too-deep" && /at most 10 levels/.test(e.message),
  );
  // A person at the root still sees n+3 and no more, however tall the tree below.
  await db.insert(scopeUserGroups).values({ userId: "hal", groupId: "dir" });
  await db.insert(permissionsUserRoles).values({ userId: "hal", roleId: ids["Seller"]! });
  await rules.saveRule(ids["Seller"]!, "orders", { action: "read", scope: "group", levels: 3 });
  await db.insert(orders).values([
    { title: "d-sales", ownerId: "q", teamId: "sales" },
    { title: "d-deep4", ownerId: "q", teamId: "deep4" },
  ]);
  const seen = await titlesOf(await scope.scoped(orders, { id: "hal" }));
  assert.ok(seen.includes("d-sales") && !seen.includes("d-deep4"));
  await db.delete(scopeUserGroups).where(eq(scopeUserGroups.userId, "hal"));
  await rules.saveRule(ids["Seller"]!, "orders", { action: "read", scope: "own", levels: 0 });
  await db.delete(orders).where(sql`title in ('d-sales','d-deep4')`);
  await assert.rejects(groups.deleteGroup("north"), (e) => e instanceof TreeRefused && e.reason === "has-children");
  const [{ n }] = (await db.execute(sql`select count(*)::int as n from scope_group_paths`)).rows as { n: number }[];
  // 6 groups: 6 at 0, 5 at 1 (north, south, lille, paris, sales...), ... counted by the builder.
  assert.ok(n > 6);
});

test("two moves at once that would make a cycle together: one is refused", async () => {
  await groups.createGroup("a", "A");
  await groups.createGroup("b", "B");
  const results = await Promise.allSettled([groups.moveGroup("a", "b"), groups.moveGroup("b", "a")]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.filter((r) => r.status === "rejected").length, 1);
});

test("the groups can come from a column of the table of the people", async () => {
  await db.insert(people).values([{ id: "fay", teamId: "lille" }]);
  await db.insert(permissionsUserRoles).values({ userId: "fay", roleId: ids["Seller"]! });
  await rules.saveRule(ids["Nothing"]!, "orders", { action: "row", scope: "group", levels: 0 });
  await db.insert(permissionsUserRoles).values({ userId: "gil", roleId: ids["Nothing"]! });
  await db.update(scopeConfig).set({ groupSource: "column", peopleTable: "employees", peopleIdColumn: "id", peopleGroupColumn: "team_id" });
  await db.insert(people).values({ id: "gil", teamId: "paris" });
  assert.deepEqual(await titlesOf(await scope.scoped(orders, { id: "gil" })), ["bob-paris"]);
  // A name that is not a plain identifier is never put in a query.
  await db.update(scopeConfig).set({ peopleTable: 'employees"; drop table orders; --' });
  await assert.rejects(scope.scoped(orders, { id: "gil" }));
  assert.ok((await all()) > 0);
  await db.update(scopeConfig).set({ groupSource: "table", peopleTable: null, peopleIdColumn: null, peopleGroupColumn: null });
});

test("a big table with no index on its scope column is reported, one with an index is not", async () => {
  await db.execute(sql`create table big (id serial primary key, owner_id text, team_id text)`);
  await db.execute(sql`insert into big (owner_id, team_id) select 'u' || (i % 500), 't' || (i % 50) from generate_series(1, 5000) i`);
  await db.execute(sql`create index on big (team_id, id)`);
  await db.execute(sql`analyze big`);
  await rules.protectTable("big", "owner_id", "team_id");
  assert.deepEqual(await missingIndexes(db as never, 1000), [{ tableName: "big", column: "owner_id", rows: 5000 }]);
  await db.execute(sql`create index on big (owner_id)`);
  assert.deepEqual(await missingIndexes(db as never, 1000), []);
  // Small tables are not asked for one.
  assert.deepEqual(await missingIndexes(db as never), []);
});
