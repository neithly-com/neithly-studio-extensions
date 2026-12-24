import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

// After the stubs, which let the files import each other without their extension.
const { checkRule } = await import("./rules-check.ts");

const full = { groupsOn: true, ownerColumn: "owner_id", groupColumn: "team_id" };
const rule = (scope: "all" | "group" | "own", levels = 0, action: "row" | "read" = "row") =>
  ({ action, scope, levels }) as const;

test("a rule the table and the groups can carry out is saved", () => {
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
