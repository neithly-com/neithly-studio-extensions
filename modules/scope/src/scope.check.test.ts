import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const check = (await import("./scope.check.ts")).default as unknown as {
  run(project: {
    read(path: string): Promise<string | undefined>;
    list(prefix: string): Promise<string[]>;
  }): Promise<{ file: string; path?: string; message: string }[]>;
};

const FILE = "packages/neithly-com--scope/data/scope.json";
const project = (files: Record<string, string>) => ({
  read: async (path: string) => files[path],
  list: async (prefix: string) =>
    Object.keys(files)
      .filter((path) => path.startsWith(prefix))
      .sort(),
});
const doc = (over: object = {}) =>
  JSON.stringify({
    version: 1,
    tables: { orders: { ownerColumn: "owner_id", groupColumn: "team_id" } },
    rules: { orders: { r_mgr: { row: "group" } } },
    profileRules: {},
    ...over,
  });

test("a sound file has nothing to report, and a project without Scope's file neither", async () => {
  assert.deepEqual(await check.run(project({ [FILE]: doc() })), []);
  assert.deepEqual(await check.run(project({})), []);
});

test("a rule with no group column is said with the table and what to write", async () => {
  const problems = await check.run(
    project({ [FILE]: doc({ tables: { orders: { ownerColumn: "owner_id" } } }) }),
  );
  assert.equal(problems.length, 1);
  assert.equal(problems[0]!.file, FILE);
  assert.equal(problems[0]!.path, "rules.orders.r_mgr.row");
  assert.match(problems[0]!.message, /orders/);
  assert.match(problems[0]!.message, /group column in the Scope tab/);
  assert.match(problems[0]!.message, /no row/);
});

test("a rule with no owner column is said, and the common columns settle a table that is not in tables", async () => {
  const own = await check.run(
    project({
      [FILE]: doc({
        rules: { orders: { r_mgr: { read: "own" } } },
        tables: { orders: { groupColumn: "t" } },
      }),
    }),
  );
  assert.match(own[0]!.message, /owner column in the Scope tab/);
  const common = JSON.stringify({
    version: 1,
    ownerColumn: "owner_id",
    groupColumn: "team_id",
    tables: {},
    rules: { invoices: { r_mgr: { row: "group" } } },
    profileRules: {},
  });
  assert.deepEqual(await check.run(project({ [FILE]: common })), []);
});

test("what the application refuses to start on is said as such, and an unreadable file too", async () => {
  const bad = await check.run(
    project({ [FILE]: doc({ rules: { orders: { r_mgr: { row: "group+9" } } } }) }),
  );
  assert.match(bad[0]!.message, /will not start/);
  const broken = await check.run(project({ [FILE]: "{" }));
  assert.match(broken[0]!.message, /not valid JSON/);
});

const TYPES = "packages/db/src/table-types.ts";
const typesWith = (scope: string) =>
  `export const types = tableTypes({ users: linked(authUsersTable, { id: "id", columns: { "neithly-com--scope": ${scope} } }) });`;

test("a rule on the group of a person is said when no group is linked to the people", async () => {
  const none = await check.run(project({ [FILE]: doc(), [TYPES]: typesWith("{}") }));
  assert.equal(none.length, 1);
  assert.equal(none[0]!.file, TYPES);
  assert.match(none[0]!.message, /no group is linked to the people/);
  assert.match(none[0]!.message, /"Group"/);
  // The column linked, or a table of memberships, or no table types to read, or a rule that needs no group.
  assert.deepEqual(
    await check.run(project({ [FILE]: doc(), [TYPES]: typesWith('{ group: "group_id" }') })),
    [],
  );
  assert.deepEqual(
    await check.run(
      project({
        [FILE]: doc(),
        [TYPES]: `${typesWith("{}")} "neithly-com--scope:memberships": []`,
      }),
    ),
    [],
  );
  assert.deepEqual(await check.run(project({ [FILE]: doc() })), []);
  assert.deepEqual(
    await check.run(
      project({
        [FILE]: doc({ rules: { orders: { r_mgr: { read: "all" } } } }),
        [TYPES]: typesWith("{}"),
      }),
    ),
    [],
  );
});

test("a column name with a space is said with its path, as what stops the application, and an empty one is not", async () => {
  const bad = await check.run(
    project({
      [FILE]: JSON.stringify({
        version: 1,
        ownerColumn: "owner_id",
        groupColumn: "Team Id!",
        tables: {},
        rules: {},
        profileRules: {},
      }),
    }),
  );
  assert.equal(bad.length, 1);
  assert.match(bad[0]!.message, /groupColumn: not a valid column name/);
  assert.match(bad[0]!.message, /will not start/);
  assert.deepEqual(
    await check.run(
      project({
        [FILE]: JSON.stringify({
          version: 1,
          ownerColumn: "",
          groupColumn: "team_id",
          tables: {},
          rules: {},
          profileRules: {},
        }),
      }),
    ),
    [],
  );
});

const ROLES = "packages/neithly-com--permissions/data/permissions.json";
const PROFILES = "packages/neithly-com--profiles/data/profiles.json";
const rights = (over: object = {}) =>
  JSON.stringify({
    adminBypass: true,
    tables: ["orders", "notes"],
    roles: [
      { id: "r_admin", name: "Admin" },
      { id: "r_mgr", name: "Manager" },
    ],
    rules: {
      orders: { r_mgr: { read: "granted", delete: "denied" }, r_admin: { read: "granted" } },
      notes: { r_mgr: { create: "granted", update: "granted" } },
      drafts: { r_mgr: { read: "granted" } },
    },
    ...over,
  });
const profiles = JSON.stringify({
  profiles: [{ id: "p_seller", name: "Seller" }],
  rules: { notes: { p_seller: { read: "granted" } } },
});
const sentence = (who: string, action: string, table: string) =>
  `The ${who} may ${action} ${table} but has no scope on it: no row. Choose its rows in the Rights tab.`;

test("each right with no scope is said by the name of its role or profile, on a table with rules or none", async () => {
  const problems = await check.run(
    project({
      [FILE]: doc({ rules: { orders: { r_mgr: { create: "all" } } } }),
      [ROLES]: rights(),
      [PROFILES]: profiles,
    }),
  );
  assert.deepEqual(
    problems.map((one) => [one.file, one.path, one.message]),
    [
      [FILE, "rules.orders.r_mgr.read", sentence("role Manager", "read", "orders")],
      [FILE, "rules.notes.r_mgr.create", sentence("role Manager", "create", "notes")],
      [FILE, "rules.notes.r_mgr.update", sentence("role Manager", "update", "notes")],
      [FILE, "profileRules.notes.p_seller.read", sentence("profile Seller", "read", "notes")],
    ],
  );
});

test("a right whose scope is written says nothing, by the line or by the action", async () => {
  const scoped = doc({
    ownerColumn: "owner_id",
    rules: { orders: { r_mgr: { read: "all" } }, notes: { r_mgr: { row: "own" } } },
    profileRules: { notes: { p_seller: { row: "own" } } },
  });
  assert.deepEqual(
    await check.run(project({ [FILE]: scoped, [ROLES]: rights(), [PROFILES]: profiles })),
    [],
  );
});

test("the Admin is said only when it does not pass over the rules", async () => {
  const only = { rules: { orders: { r_admin: { read: "granted" } } } };
  assert.deepEqual(await check.run(project({ [FILE]: doc(), [ROLES]: rights(only) })), []);
  const problems = await check.run(
    project({ [FILE]: doc(), [ROLES]: rights({ ...only, adminBypass: false }) }),
  );
  assert.deepEqual(
    problems.map((one) => one.message),
    [sentence("role Admin", "read", "orders")],
  );
});
