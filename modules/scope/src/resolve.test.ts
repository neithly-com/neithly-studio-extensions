import assert from "node:assert/strict";
import { test } from "node:test";

import { type Action, allowsRow, decide, type ProtectedTable, type Role, type Rule, type ScopeStore } from "./resolve.ts";

type World = {
  tables?: Record<string, ProtectedTable>;
  roles?: Record<string, Role>;
  rules?: Record<string, Rule[]>; // by `role:table`
  groups?: Record<string, number[] | string[]>;
};
const ORDERS: ProtectedTable = { ownerColumn: "owner_id", groupColumn: "team_id" };

/** A store held in memory: what the rules do is tested without a database. */
function storeOf(world: World) {
  const asked: number[] = [];
  const store: ScopeStore = {
    protectedTable: async (name) => world.tables?.[name] ?? null,
    roleOf: async (id) => world.roles?.[id] ?? null,
    rulesOf: async (role, table) => world.rules?.[`${role}:${table}`] ?? [],
    visibleGroups: async (_, levels) => {
      asked.push(levels);
      return (world.groups?.[String(levels)] ?? []).map(String);
    },
  };
  return { store, asked };
}
const base = (rules: Rule[], extra: World = {}): World => ({
  tables: { orders: ORDERS },
  roles: { ada: { id: "r1", system: false } },
  rules: { "r1:orders": rules },
  ...extra,
});
const decideFor = (world: World, action: Action = "read", user = "ada", table = "orders") =>
  decide(storeOf(world).store, user, table, action);

test("a table Scope does not protect is not narrowed", async () => {
  assert.deepEqual(await decideFor({}, "read", "ada", "notes"), { kind: "all" });
});

test("a protected table with no role, or no rule for the role, is closed", async () => {
  assert.deepEqual(await decideFor(base([]), "read", "nobody"), { kind: "none" });
  assert.deepEqual(await decideFor(base([])), { kind: "none" });
});

test("a rule of another table does not open this one", async () => {
  const world = base([], { rules: { "r1:invoices": [{ action: "row", scope: "all", levels: 0 }] } });
  assert.deepEqual(await decideFor(world), { kind: "none" });
});

test("the scope of the line applies to every action without its own", async () => {
  const world = base([{ action: "row", scope: "own", levels: 0 }]);
  for (const action of ["read", "create", "update", "delete"] as const) {
    assert.deepEqual(await decideFor(world, action), { kind: "own", column: "owner_id", userId: "ada" });
  }
});

test("the scope of an action wins over the line, either way", async () => {
  const wider = base([
    { action: "row", scope: "own", levels: 0 },
    { action: "read", scope: "all", levels: 0 },
  ]);
  assert.deepEqual(await decideFor(wider, "read"), { kind: "all" });
  assert.equal((await decideFor(wider, "update")).kind, "own");
  const narrower = base([
    { action: "row", scope: "all", levels: 0 },
    { action: "delete", scope: "own", levels: 0 },
  ]);
  assert.equal((await decideFor(narrower, "read")).kind, "all");
  assert.equal((await decideFor(narrower, "delete")).kind, "own");
});

test("a group asks for its levels once and carries the groups", async () => {
  const { store, asked } = storeOf(
    base([{ action: "row", scope: "group", levels: 2 }], { groups: { "2": ["lille", "north", "paris"] } }),
  );
  assert.deepEqual(await decide(store, "ada", "orders", "read"), {
    kind: "group",
    column: "team_id",
    groups: ["lille", "north", "paris"],
  });
  assert.deepEqual(asked, [2]);
});

test("a person in no group sees no group rows", async () => {
  assert.deepEqual(await decideFor(base([{ action: "row", scope: "group", levels: 0 }])), { kind: "none" });
});

test("a scope the table cannot express is closed, not widened", async () => {
  const noOwner = { ...base([{ action: "row", scope: "own", levels: 0 }]), tables: { orders: { ownerColumn: null, groupColumn: "t" } } };
  assert.deepEqual(await decideFor(noOwner), { kind: "none" });
  const noGroup = { ...base([{ action: "row", scope: "group", levels: 0 }], { groups: { "0": ["a"] } }), tables: { orders: { ownerColumn: "o", groupColumn: null } } };
  assert.deepEqual(await decideFor(noGroup), { kind: "none" });
});

test("a system role (Admin) passes over the rules", async () => {
  const world = base([], { roles: { root: { id: "r0", system: true } } });
  assert.deepEqual(await decideFor(world, "delete", "root"), { kind: "all" });
});

test("the rows to create or to change into must be inside the decision", () => {
  const own = { kind: "own", column: "owner_id", userId: "ada" } as const;
  assert.equal(allowsRow(own, { owner_id: "ada" }), true);
  assert.equal(allowsRow(own, { owner_id: "bob" }), false);
  assert.equal(allowsRow(own, {}), false);
  const group = { kind: "group", column: "team_id", groups: ["a", "b"] } as const;
  assert.equal(allowsRow(group, { team_id: "a" }), true);
  assert.equal(allowsRow(group, { team_id: 2 }), false);
  assert.equal(allowsRow(group, { team_id: null }), false);
  assert.equal(allowsRow({ kind: "none" }, { owner_id: "ada" }), false);
  assert.equal(allowsRow({ kind: "all" }, {}), true);
});
