import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";
import type { GroupStore, ProtectedTable, Question, Rule, ScopeStore } from "./resolve.ts";

// After the stubs, which let the files import each other without their extension.
const { allowsRow, decide, decideCode, union, kindOf, decideForGroup } =
  await import("./resolve.ts");
const { columnsOf } = await import("./settings.ts");

type World = {
  tables?: Record<string, ProtectedTable>;
  rules?: Record<string, Rule[]>; // by `role:table`
  groups?: Record<string, number[] | string[]>;
};
const ORDERS: ProtectedTable = { ownerColumn: "owner_id", groupColumn: "team_id" };

/** A store held in memory: what the rules do is tested without a database. */
function storeOf(world: World) {
  const asked: number[] = [];
  const store: ScopeStore = {
    // As the store of the database reads them: a table the file does not name takes the common columns.
    protectedTable: (name) =>
      columnsOf(
        { ownerColumn: "owner_id", groupColumn: "team_id", tables: world.tables ?? {} },
        name,
      ),
    rulesOf: (who, table) => world.rules?.[`${who.id}:${table}`] ?? [],
    visibleGroups: async (_, levels) => {
      asked.push(levels);
      return (world.groups?.[String(levels)] ?? []).map(String);
    },
  };
  return { store, asked };
}
const base = (rules: Rule[], extra: World = {}): World => ({
  tables: { orders: ORDERS },
  rules: { "r_seller:orders": rules },
  ...extra,
});
const ask = (over: Partial<Question> = {}): Question => ({
  userId: "ada",
  roleId: "r_seller",
  table: "orders",
  action: "read",
  bypass: false,
  ...over,
});
const decideFor = (world: World, over: Partial<Question> = {}) =>
  decide(storeOf(world).store, ask(over));

test("a table with no rule at all gives no row, to a role, a profile or nobody", async () => {
  const world = base([{ action: "row", scope: "all", levels: 0 }]);
  for (const action of ["read", "create", "update", "delete"] as const) {
    assert.deepEqual(await decideFor(world, { table: "notes", action }), { kind: "none" });
  }
  assert.deepEqual(await decideFor(world, { table: "notes", roleId: null }), { kind: "none" });
  assert.deepEqual(await decideFor(world, { table: "notes", ...profiles("p_courier") }), {
    kind: "none",
  });
  assert.deepEqual(await decideFor({}, { table: "notes" }), { kind: "none" });
});

test("an explicit all is what gives every row", async () => {
  const world = base([], {
    rules: { "r_seller:notes": [{ action: "row", scope: "all", levels: 0 }] },
  });
  assert.deepEqual(await decideFor(world, { table: "notes" }), { kind: "all" });
});

test("a protected table with no role, or no rule for the role, is closed", async () => {
  assert.deepEqual(await decideFor(base([]), { roleId: null }), { kind: "none" });
  assert.deepEqual(await decideFor(base([])), { kind: "none" });
});

test("a rule of another table does not open this one", async () => {
  const world = base([], {
    rules: { "r_seller:invoices": [{ action: "row", scope: "all", levels: 0 }] },
  });
  assert.deepEqual(await decideFor(world), { kind: "none" });
});

test("the scope of the line applies to every action without its own", async () => {
  const world = base([{ action: "row", scope: "own", levels: 0 }]);
  for (const action of ["read", "create", "update", "delete"] as const) {
    assert.deepEqual(await decideFor(world, { action }), {
      kind: "own",
      column: "owner_id",
      userId: "ada",
    });
  }
});

test("the scope of an action wins over the line, either way", async () => {
  const wider = base([
    { action: "row", scope: "own", levels: 0 },
    { action: "read", scope: "all", levels: 0 },
  ]);
  assert.deepEqual(await decideFor(wider, { action: "read" }), { kind: "all" });
  assert.equal((await decideFor(wider, { action: "update" })).kind, "own");
  const narrower = base([
    { action: "row", scope: "all", levels: 0 },
    { action: "delete", scope: "own", levels: 0 },
  ]);
  assert.equal((await decideFor(narrower, { action: "read" })).kind, "all");
  assert.equal((await decideFor(narrower, { action: "delete" })).kind, "own");
});

test("a group asks for its levels once and carries the groups", async () => {
  const { store, asked } = storeOf(
    base([{ action: "row", scope: "group", levels: 2 }], {
      groups: { "2": ["lille", "north", "paris"] },
    }),
  );
  assert.deepEqual(await decide(store, ask()), {
    kind: "group",
    column: "team_id",
    groups: ["lille", "north", "paris"],
  });
  assert.deepEqual(asked, [2]);
});

test("a person in no group sees no group rows", async () => {
  assert.deepEqual(await decideFor(base([{ action: "row", scope: "group", levels: 0 }])), {
    kind: "none",
  });
});

test("a scope the table cannot express is closed, not widened", async () => {
  const noOwner = {
    ...base([{ action: "row", scope: "own", levels: 0 }]),
    tables: { orders: { ownerColumn: null, groupColumn: "t" } },
  };
  assert.deepEqual(await decideFor(noOwner), { kind: "none" });
  const noGroup = {
    ...base([{ action: "row", scope: "group", levels: 0 }], { groups: { "0": ["a"] } }),
    tables: { orders: { ownerColumn: "o", groupColumn: null } },
  };
  assert.deepEqual(await decideFor(noGroup), { kind: "none" });
});

test("the bypass of the core passes over the rules; with it off an Admin follows them", async () => {
  const world = base([{ action: "row", scope: "own", levels: 0 }]);
  assert.deepEqual(await decideFor(world, { bypass: true, action: "delete" }), { kind: "all" });
  assert.equal((await decideFor(world, { bypass: false, roleId: "r_seller" })).kind, "own");
  // No rule for the Admin role and the bypass off: closed like anyone.
  assert.deepEqual(await decideFor(world, { roleId: "r_admin", bypass: false }), { kind: "none" });
  // A table with no rule: every row with the bypass, none without it.
  assert.deepEqual(await decideFor(world, { table: "notes", bypass: true }), { kind: "all" });
  assert.deepEqual(await decideFor(world, { table: "notes" }), { kind: "none" });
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

const profiles = (...profileIds: string[]) =>
  ({ grantedBy: { by: "profiles", profileIds } }) as const;

test("a right from a profile takes the scope the profile writes, never the role's", async () => {
  const world = base([{ action: "row", scope: "all", levels: 0 }], {
    rules: {
      "r_seller:orders": [{ action: "row", scope: "all", levels: 0 }],
      "p_courier:orders": [{ action: "row", scope: "own", levels: 0 }],
    },
  });
  assert.deepEqual(await decideFor(world), { kind: "all" });
  assert.deepEqual(await decideFor(world, profiles("p_courier")), {
    kind: "own",
    column: "owner_id",
    userId: "ada",
  });
});

test("a profile with no rule for the table gives the right and no row: closed, never the role's scope", async () => {
  const world = base([{ action: "row", scope: "all", levels: 0 }]);
  assert.deepEqual(await decideFor(world, profiles("p_courier")), { kind: "none" });
  assert.deepEqual(await decideFor(world, profiles()), { kind: "none" });
});

test("the scopes of several profiles add up, and all absorbs the rest", async () => {
  const rules = {
    "p_a:orders": [{ action: "row", scope: "own", levels: 0 }] as Rule[],
    "p_b:orders": [{ action: "row", scope: "group", levels: 0 }] as Rule[],
    "p_c:orders": [{ action: "row", scope: "all", levels: 0 }] as Rule[],
  };
  const world = base([], { rules, groups: { "0": ["lille"] } });
  assert.deepEqual(await decideFor(world, profiles("p_a", "p_b")), {
    kind: "any",
    of: [
      { kind: "own", column: "owner_id", userId: "ada" },
      { kind: "group", column: "team_id", groups: ["lille"] },
    ],
  });
  assert.deepEqual(await decideFor(world, profiles("p_a", "p_c")), { kind: "all" });
  assert.deepEqual(await decideFor(world, profiles("p_a", "p_unknown")), {
    kind: "own",
    column: "owner_id",
    userId: "ada",
  });
});

test("union of nothing is nothing, and the rows to write must fit one of the scopes", () => {
  assert.deepEqual(union([]), { kind: "none" });
  const any = {
    kind: "any",
    of: [
      { kind: "own", column: "owner_id", userId: "ada" },
      { kind: "group", column: "team_id", groups: ["a"] },
    ],
  } as const;
  assert.equal(allowsRow(any, { owner_id: "ada", team_id: "z" }), true);
  assert.equal(allowsRow(any, { owner_id: "bob", team_id: "a" }), true);
  assert.equal(allowsRow(any, { owner_id: "bob", team_id: "z" }), false);
});

test("a scope given as a code asks the groups and the columns, whatever the rules say", async () => {
  const world = base([], { groups: { "1": ["lille", "paris"], "0": ["lille"] } });
  const { store } = storeOf(world);
  const parse = (code: string) =>
    (
      {
        own: { scope: "own", levels: 0 },
        "group+1": { scope: "group", levels: 1 },
        group: { scope: "group", levels: 0 },
      } as const
    )[code as "own"] ?? null;
  const q = (table: string, code: string) =>
    decideCode(store, { userId: "ada", table, code }, parse);
  assert.deepEqual(await q("orders", "own"), { kind: "own", column: "owner_id", userId: "ada" });
  assert.deepEqual(await q("orders", "group+1"), {
    kind: "group",
    column: "team_id",
    groups: ["lille", "paris"],
  });
  assert.deepEqual(await q("orders", "nonsense"), { kind: "none" });
  // A table with no rule is narrowed by the code like any other, with the common columns.
  assert.deepEqual(await q("notes", "own"), { kind: "own", column: "owner_id", userId: "ada" });
  assert.deepEqual(await q("notes", "group"), {
    kind: "group",
    column: "team_id",
    groups: ["lille"],
  });
  assert.deepEqual(await q("notes", "nonsense"), { kind: "none" });
});

// ---- the simulation ----

const groupStore = (world: World): GroupStore => ({
  ...storeOf(world).store,
  expandGroups: async (ids, levels) => [...ids, ...(levels === 0 ? [] : [`below${levels}`])],
  membersOf: async (id) => (id === "empty" ? [] : [`${id}-a`, `${id}-b`]),
});
const rule = (action: Rule["action"], scope: Rule["scope"], levels = 0): Rule => ({
  action,
  scope,
  levels,
});
const withProfiles = (): World => ({
  tables: { orders: ORDERS },
  rules: {
    "r_seller:orders": [rule("row", "own")],
    "p_lead:orders": [rule("read", "group", 1)],
    "p_boss:orders": [rule("row", "all")],
  },
});
const who = (over: object = {}) => ({
  roleId: "r_seller",
  profileIds: [],
  table: "orders",
  action: "read" as const,
  ...over,
});

test("simulation: the kind is the one the role writes, else the widest of the profiles, else none", () => {
  const store = groupStore(withProfiles());
  assert.equal(kindOf(store, who()), "own");
  assert.equal(
    kindOf(store, who({ profileIds: ["p_boss"] })),
    "own",
    "the role wins over the profiles",
  );
  assert.equal(kindOf(store, who({ roleId: "r_other", profileIds: ["p_lead"] })), "group");
  assert.equal(kindOf(store, who({ roleId: "r_other", profileIds: ["p_lead", "p_boss"] })), "all");
  assert.equal(kindOf(store, who({ roleId: "r_other" })), "none");
  assert.equal(kindOf(store, who({ table: "notes" })), "none", "a table with no rule gives no row");
  assert.equal(
    kindOf(
      groupStore({
        tables: { orders: { ownerColumn: null, groupColumn: null } },
        rules: { "r_seller:orders": [rule("row", "own")] },
      }),
      who(),
    ),
    "none",
  );
});

test("simulation: a group reaches its members' own rows, or its groups with the levels", async () => {
  const store = groupStore(withProfiles());
  assert.deepEqual(await decideForGroup(store, { ...who(), groupId: "g1" }), {
    kind: "members",
    column: "owner_id",
    userIds: ["g1-a", "g1-b"],
  });
  assert.deepEqual(
    await decideForGroup(store, {
      ...who({ roleId: "r_other", profileIds: ["p_lead"] }),
      groupId: "g1",
    }),
    {
      kind: "group",
      column: "team_id",
      groups: ["g1", "below1"],
    },
  );
  assert.deepEqual(
    await decideForGroup(store, {
      ...who({ roleId: "r_other", profileIds: ["p_boss"] }),
      groupId: "g1",
    }),
    { kind: "all" },
  );
  assert.deepEqual(await decideForGroup(store, { ...who(), groupId: "empty" }), { kind: "none" });
  assert.deepEqual(await decideForGroup(store, { ...who({ roleId: "r_other" }), groupId: "g1" }), {
    kind: "none",
  });
  assert.deepEqual(
    await decideForGroup(store, {
      ...who({ table: "notes", profileIds: ["p_boss"] }),
      groupId: "g1",
    }),
    { kind: "none" },
  );
});

test("a closed rule gives no row to read, change, delete or create, and does not close the valid rule of another holder", async () => {
  // Two profiles: one asks for the group of a table that has no group column, the other for its own rows.
  const rules = {
    "p_group:orders": [{ action: "row", scope: "group", levels: 0 }] as Rule[],
    "p_own:orders": [{ action: "row", scope: "own", levels: 0 }] as Rule[],
  };
  const world = {
    tables: { orders: { ownerColumn: "owner_id", groupColumn: null } },
    rules,
    groups: { "0": ["lille"] },
  };
  for (const action of ["read", "update", "delete", "create"] as const) {
    const closed = await decideFor(world, { action, ...profiles("p_group") });
    assert.deepEqual(closed, { kind: "none" });
    assert.equal(allowsRow(closed, { team_id: "lille", owner_id: "ada" }), false);
    const kept = await decideFor(world, { action, ...profiles("p_group", "p_own") });
    assert.deepEqual(kept, { kind: "own", column: "owner_id", userId: "ada" });
    assert.equal(allowsRow(kept, { team_id: "lille", owner_id: "bob" }), false);
  }
  // A table with rules and no column at all, as the file reads it when it is not in "tables": closed for everyone.
  const bare = {
    tables: { orders: { ownerColumn: null, groupColumn: null } },
    rules: { "r_seller:orders": [{ action: "row", scope: "all" as const, levels: 0 }] as Rule[] },
  };
  assert.deepEqual(await decideFor(bare), { kind: "all" });
  const nobody = {
    ...bare,
    rules: { "r_seller:orders": [{ action: "row", scope: "own" as const, levels: 0 }] as Rule[] },
  };
  assert.deepEqual(await decideFor(nobody), { kind: "none" });
});
