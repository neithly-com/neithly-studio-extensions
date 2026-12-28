import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

// After the stubs, which let the files import each other without their extension.
const { checkRule, columnsOf, parseSettings, readSettings, rulesOf, settingsProblems } =
  await import("./settings.ts");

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
  assert.equal(
    checkRule({ action: "x" as never, scope: "all", levels: 0 }, full),
    "unknown-action",
  );
  assert.equal(
    checkRule({ action: "row", scope: "everyone" as never, levels: 0 }, full),
    "unknown-scope",
  );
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
    'tables.orders"; drop',
    "tables.orders.ownerColumn",
    "rules.orders.r_seller.read: a scope is",
    "rules.orders.r_ghost: no such role id",
  ]) {
    assert.ok(
      lines.some((line) => line.includes(part)),
      `${part} in ${lines.join(" | ")}`,
    );
  }
});

test("a group rule is refused when the project is known to have no groups", () => {
  assert.deepEqual(settingsProblems(sound()), []);
  assert.ok(
    settingsProblems(sound(), undefined, undefined, false).some((line) =>
      line.includes("orders.r_seller.read: no-groups"),
    ),
  );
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
  doc.profileRules = {
    orders: { p_courier: { read: "group+9" } },
    ghosts: { p_courier: { row: "all" } },
  };
  const lines = settingsProblems(doc, undefined, ["p_seller"]);
  assert.ok(lines.some((line) => line.includes("profileRules.orders.p_courier.read: a scope is")));
  // A table with rules and not in "tables" is no fault any more: the common columns apply to it.
  assert.ok(!lines.some((line) => line.includes("the table is not in")));
  assert.ok(
    lines.some((line) => line.includes("profileRules.orders.p_courier: no such profile id")),
  );
  const good = sound() as Record<string, any>;
  good.profileRules = { orders: { p_courier: { row: "own" } } };
  assert.deepEqual(
    rulesOf(parseSettings(JSON.stringify(good)), { kind: "profile", id: "p_courier" }, "orders"),
    [{ action: "row", scope: "own", levels: 0 }],
  );
});

test("a rule with no column is closed and the file still reads; the common columns apply to every table", () => {
  const noGroup = sound() as Record<string, any>;
  noGroup.tables.orders.groupColumn = null;
  const read = readSettings(JSON.stringify(noGroup));
  assert.equal(read.closed.length, 1);
  assert.equal(read.closed[0]!.table, "orders");
  assert.match(read.closed[0]!.message, /group column in the Scope tab/);
  assert.match(read.closed[0]!.message, /tables\.orders\.groupColumn/);
  assert.deepEqual(read.settings.tables.orders, { ownerColumn: "owner_id", groupColumn: null });

  // The same names for every table: a table not in "tables" with a rule is protected with them.
  const common = sound() as Record<string, any>;
  common.ownerColumn = "owner_id";
  common.groupColumn = "team_id";
  common.tables = {};
  common.rules.invoices = { r_seller: { row: "group" } };
  const all = readSettings(JSON.stringify(common));
  assert.deepEqual(all.closed, []);
  assert.deepEqual(all.settings.tables.invoices, {
    ownerColumn: "owner_id",
    groupColumn: "team_id",
  });
  assert.deepEqual(all.settings.tables.orders, { ownerColumn: "owner_id", groupColumn: "team_id" });
  // A table named by hand keeps its own names over the common ones.
  common.tables = { orders: { ownerColumn: "created_by", groupColumn: null } };
  assert.deepEqual(readSettings(JSON.stringify(common)).settings.tables.orders, {
    ownerColumn: "created_by",
    groupColumn: "team_id",
  });

  // No common column and none for the table: the rule is closed, never the table unprotected.
  const none = sound() as Record<string, any>;
  none.tables = {};
  none.rules.invoices = { r_seller: { row: "all" } };
  const bare = readSettings(JSON.stringify(none));
  assert.deepEqual(bare.settings.tables.invoices, { ownerColumn: null, groupColumn: null });
  assert.ok(bare.closed.every((rule) => /Scope tab/.test(rule.message)));
});

test("a common column name must be a column name", () => {
  const doc = sound() as Record<string, any>;
  doc.groupColumn = "team id";
  assert.ok(
    settingsProblems(doc).some((line) => line.includes("groupColumn: not a valid column name")),
  );
  assert.throws(() => readSettings(JSON.stringify(doc)), /not valid/);
});

test("only the closed rules are tolerated: any other fault still refuses, even next to them", () => {
  const doc = sound() as Record<string, any>;
  doc.tables.orders.groupColumn = null;
  doc.rules.orders.r_seller.read = "group+9";
  assert.throws(() => readSettings(JSON.stringify(doc)), /not valid/);
  assert.deepEqual(readSettings(JSON.stringify(sound())).closed, []);
});

test("a common column the person emptied is no column: the rules close, the file still reads", () => {
  const doc = sound() as Record<string, any>;
  doc.ownerColumn = "";
  doc.groupColumn = "";
  doc.tables = {};
  const read = readSettings(JSON.stringify(doc));
  assert.deepEqual(read.settings.tables.orders, { ownerColumn: null, groupColumn: null });
  assert.ok(read.closed.length > 0);
});

test("the file Scope ships names owner_id and group_id and has no rule: nothing to warn about, nothing to read", async () => {
  const { readFileSync } = await import("node:fs");
  const read = readSettings(readFileSync(new URL("../data/scope.json", import.meta.url), "utf8"));
  assert.equal(read.settings.ownerColumn, "owner_id");
  assert.equal(read.settings.groupColumn, "group_id");
  assert.deepEqual(read.closed, []);
  // No table has a rule, so none is protected and the database is not asked about any column.
  assert.deepEqual(read.settings.tables, {});
  // A table that gets a rule takes the shipped names.
  const doc = JSON.parse(
    readFileSync(new URL("../data/scope.json", import.meta.url), "utf8"),
  ) as Record<string, any>;
  doc.rules.orders = { r_a: { row: "group" } };
  assert.deepEqual(readSettings(JSON.stringify(doc)).settings.tables.orders, {
    ownerColumn: "owner_id",
    groupColumn: "group_id",
  });
});

test("every table has columns, so none is left unprotected: its own when named, else the common ones", () => {
  const settings = parseSettings(
    JSON.stringify({ ...sound(), ownerColumn: "author_id", groupColumn: "" }),
  );
  assert.deepEqual(columnsOf(settings, "orders"), {
    ownerColumn: "owner_id",
    groupColumn: "team_id",
  });
  assert.deepEqual(columnsOf(settings, "notes"), { ownerColumn: "author_id", groupColumn: null });
  // A column taken out of a table (not found in the database) is not brought back by the common one.
  const taken = { ...settings, tables: { orders: { ownerColumn: null, groupColumn: null } } };
  assert.deepEqual(columnsOf(taken, "orders"), { ownerColumn: null, groupColumn: null });
});
