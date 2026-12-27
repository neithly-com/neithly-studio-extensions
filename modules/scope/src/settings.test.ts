import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

// After the stubs, which let the files import each other without their extension.
const { checkRule, parseSettings, readSettings, rulesOf, settingsProblems } = await import("./settings.ts");

const full = { groupsOn: true, ownerColumn: "owner_id", groupColumn: "team_id" };
const rule = (scope: "all" | "group" | "own", levels = 0, action: "row" | "read" = "row") =>
  ({ action, scope, levels }) as const;

test("a rule the table and the groups can carry out is accepted", () => {
  assert.equal(checkRule(rule("all"), full), null);
  assert.equal(checkRule(rule("own"), full), null);
  assert.equal(checkRule(rule("group", 3), full), null);
  assert.equal(checkRule(rule("group", -2, "read"), full), null);
});

test("levels stay within three and mean something only for a group", () => {
  assert.equal(checkRule(rule("group", 4), full), "levels");
  assert.equal(checkRule(rule("group", -4), full), "levels");
  assert.equal(checkRule(rule("group", 1.5), full), "levels");
  assert.equal(checkRule(rule("own", 1), full), "levels");
  assert.equal(checkRule(rule("all", -1), full), "levels");
});

test("a scope that cannot apply is refused, not saved to be closed in silence", () => {
  assert.equal(checkRule(rule("group"), { ...full, groupsOn: false }), "no-groups");
  assert.equal(checkRule(rule("group"), { ...full, groupColumn: null }), "no-column");
  assert.equal(checkRule(rule("own"), { ...full, ownerColumn: null }), "no-column");
  assert.equal(checkRule({ action: "x" as never, scope: "all", levels: 0 }, full), "unknown-action");
  assert.equal(checkRule({ action: "row", scope: "everyone" as never, levels: 0 }, full), "unknown-scope");
});

const sound = () => ({
  version: 1,
  tables: { orders: { ownerColumn: "owner_id", groupColumn: "team_id" } },
  rules: { orders: { r_seller: { row: "own", read: "group+2" } } },
});

test("a sound document has no problem, and its rules read back", () => {
  assert.deepEqual(settingsProblems(sound()), []);
  const settings = parseSettings(JSON.stringify(sound()));
  assert.deepEqual(rulesOf(settings, { kind: "role", id: "r_seller" }, "orders"), [
    { action: "row", scope: "own", levels: 0 },
    { action: "read", scope: "group", levels: 2 },
  ]);
  assert.deepEqual(rulesOf(settings, { kind: "role", id: "r_nobody" }, "orders"), []);
});

test("each fault of a document is named with its path", () => {
  const bad = sound() as Record<string, any>;
  bad.version = 2;
  bad.tables['orders"; drop'] = { ownerColumn: "o" };
  bad.tables.orders.ownerColumn = "owner id";
  bad.rules.invoices = { r_seller: { row: "all" } };
  bad.rules.orders.r_seller.read = "group+9";
  bad.rules.orders.r_ghost = { row: "all" };
  const lines = settingsProblems(bad, ["r_seller"]);
  for (const part of [
    "version",
    "tables.orders\"; drop",
    "tables.orders.ownerColumn",
    "rules.invoices: the table is not in",
    "rules.orders.r_seller.read: a scope is",
    "rules.orders.r_ghost: no such role id",
  ]) {
    assert.ok(lines.some((line) => line.includes(part)), `${part} in ${lines.join(" | ")}`);
  }
});

test("a group rule is refused when the project is known to have no groups", () => {
  assert.deepEqual(settingsProblems(sound()), []);
  assert.ok(settingsProblems(sound(), undefined, undefined, false).some((line) => line.includes("orders.r_seller.read: no-groups")));
});

test("a file that is not valid refuses to be read: the application will not start on it", () => {
  assert.throws(() => parseSettings("{"), /not valid JSON/);
  assert.throws(() => parseSettings("[]"), /not an object/);
  assert.throws(() => parseSettings(JSON.stringify({ ...sound(), tables: 3 })), /tables: missing/);
});

test("profile rules are checked like role rules, apart, and an older file without them is read as none", () => {
  const doc = sound() as Record<string, any>;
  assert.deepEqual(settingsProblems(doc), []);
  assert.deepEqual(parseSettings(JSON.stringify(doc)).profileRules, {});
  doc.profileRules = { orders: { p_courier: { read: "group+9" } }, ghosts: { p_courier: { row: "all" } } };
  const lines = settingsProblems(doc, undefined, ["p_seller"]);
  assert.ok(lines.some((line) => line.includes("profileRules.orders.p_courier.read: a scope is")));
  assert.ok(lines.some((line) => line.includes("profileRules.ghosts: the table is not in")));
  assert.ok(lines.some((line) => line.includes("profileRules.orders.p_courier: no such profile id")));
  const good = sound() as Record<string, any>;
  good.profileRules = { orders: { p_courier: { row: "own" } } };
  assert.deepEqual(rulesOf(parseSettings(JSON.stringify(good)), { kind: "profile", id: "p_courier" }, "orders"), [
    { action: "row", scope: "own", levels: 0 },
  ]);
});

test("a rule with no column, or on a table that is not in tables, is closed and the file still reads", () => {
  const noGroup = sound() as Record<string, any>;
  noGroup.tables.orders.groupColumn = null;
  const read = readSettings(JSON.stringify(noGroup));
  assert.equal(read.closed.length, 1);
  assert.equal(read.closed[0]!.table, "orders");
  assert.match(read.closed[0]!.message, /tables\.orders\.groupColumn/);
  assert.deepEqual(read.settings.tables.orders, { ownerColumn: "owner_id", groupColumn: null });

  const noOwner = sound() as Record<string, any>;
  noOwner.tables.orders.ownerColumn = null;
  noOwner.rules.orders.r_seller.row = "own";
  assert.ok(readSettings(JSON.stringify(noOwner)).closed.some((rule) => /ownerColumn/.test(rule.message)));

  // A table with rules and no entry is protected with no column: taken as unprotected it would open every row.
  const absent = sound() as Record<string, any>;
  absent.rules.invoices = { r_seller: { row: "all" } };
  const gone = readSettings(JSON.stringify(absent));
  assert.deepEqual(gone.settings.tables.invoices, { ownerColumn: null, groupColumn: null });
  assert.equal(gone.closed.length, 1);
});

test("only those two faults are tolerated: any other still refuses, even next to them", () => {
  const doc = sound() as Record<string, any>;
  doc.tables.orders.groupColumn = null;
  doc.rules.orders.r_seller.read = "group+9";
  assert.throws(() => readSettings(JSON.stringify(doc)), /not valid/);
  const noGroups = sound() as Record<string, any>;
  assert.deepEqual(readSettings(JSON.stringify(noGroups)).closed, []);
});
