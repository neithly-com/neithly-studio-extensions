import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const { settingsForExistingRights, rightsWithoutScope } = await import("./adopt.ts");
const { settingsProblems } = await import("./settings.ts");

const files = {
  roles: [
    { id: "r_admin" },
    { id: "r_manager", rights: { clients: ["read", "update"], orders: ["read"] } },
    { id: "r_user", rights: { clients: [] } },
  ],
  profiles: [{ id: "p_seller", rights: { orders: ["read", "create"] } }],
};

test("adding Scope to a project with rights writes `all` for each right, so no one loses a row", () => {
  const settings = settingsForExistingRights(files);
  assert.deepEqual(settings.rules, {
    r_manager: { clients: { row: { scope: "all" } }, orders: { row: { scope: "all" } } },
  });
  assert.deepEqual(settings.profileRules, { p_seller: { orders: { row: { scope: "all" } } } });
  assert.deepEqual(Object.keys(settings.tables).sort(), ["clients", "orders"]);
  assert.equal(settings.groups.source, "none");
  // The file it writes is sound, and leaves no right without a scope.
  assert.deepEqual(settingsProblems(settings), []);
  assert.deepEqual(rightsWithoutScope(files, settings), []);
});

test("a role or profile with no right on a table gets no rule: it had no row before either", () => {
  const settings = settingsForExistingRights(files);
  assert.equal(settings.rules["r_admin"], undefined);
  assert.equal(settings.rules["r_user"], undefined);
});

test("without Profiles the profile rules are empty", () => {
  const settings = settingsForExistingRights({ roles: files.roles });
  assert.deepEqual(settings.profileRules, {});
});

test("a right with no scope, from a file edited by hand, is named", () => {
  const settings = settingsForExistingRights(files);
  delete settings.rules["r_manager"]!["orders"];
  settings.profileRules["p_seller"]!["orders"] = { create: { scope: "own" } };
  assert.deepEqual(rightsWithoutScope(files, settings), [
    { holder: "role", id: "r_manager", table: "orders", action: "read" },
    { holder: "profile", id: "p_seller", table: "orders", action: "read" },
  ]);
  // A scope for the line covers every action; one for an action covers only it.
  settings.profileRules["p_seller"]!["orders"] = { row: { scope: "own" } };
  assert.deepEqual(rightsWithoutScope(files, settings).filter((one) => one.holder === "profile"), []);
});

test("a table that is not protected is not Scope's business", () => {
  const settings = settingsForExistingRights(files);
  delete settings.tables["clients"];
  assert.ok(rightsWithoutScope(files, settings).every((one) => one.table !== "clients"));
});
