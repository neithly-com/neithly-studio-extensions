import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const check = (await import("./scope.check.ts")).default as unknown as {
  run(project: { read(path: string): Promise<string | undefined>; list(prefix: string): Promise<string[]> }): Promise<
    { file: string; path?: string; message: string }[]
  >;
};

const FILE = "packages/neithly-com--scope/data/scope.json";
const project = (files: Record<string, string>) => ({
  read: async (path: string) => files[path],
  list: async (prefix: string) => Object.keys(files).filter((path) => path.startsWith(prefix)).sort(),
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
  const problems = await check.run(project({ [FILE]: doc({ tables: { orders: { ownerColumn: "owner_id" } } }) }));
  assert.equal(problems.length, 1);
  assert.equal(problems[0]!.file, FILE);
  assert.equal(problems[0]!.path, "rules.orders.r_mgr.row");
  assert.match(problems[0]!.message, /orders/);
  assert.match(problems[0]!.message, /tables\.orders\.groupColumn/);
  assert.match(problems[0]!.message, /no row/);
});

test("a rule with no owner column, and a rule on a table that is not in tables, are said too", async () => {
  const own = await check.run(project({ [FILE]: doc({ rules: { orders: { r_mgr: { read: "own" } } }, tables: { orders: { groupColumn: "t" } } }) }));
  assert.match(own[0]!.message, /tables\.orders\.ownerColumn/);
  const absent = await check.run(project({ [FILE]: doc({ rules: { invoices: { r_mgr: { row: "all" } } } }) }));
  assert.equal(absent.length, 1);
  assert.match(absent[0]!.message, /invoices is not in "tables"/);
});

test("what the application refuses to start on is said as such, and an unreadable file too", async () => {
  const bad = await check.run(project({ [FILE]: doc({ rules: { orders: { r_mgr: { row: "group+9" } } } }) }));
  assert.match(bad[0]!.message, /will not start/);
  const broken = await check.run(project({ [FILE]: "{" }));
  assert.match(broken[0]!.message, /not valid JSON/);
});
