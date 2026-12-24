import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const { parseRules } = await import("./rules.ts");


const file = (extra: object = {}) =>
  JSON.stringify({
    version: 1,
    permissions: [
      { id: "p1", name: "orders.cancel", table: "orders" },
      { id: "p2", name: "invoices.export" },
    ],
    roles: { r_manager: { p1: { allow: true, scope: "group" } } },
    profiles: { pf_seller: { p1: { scope: "own" } } },
    ...extra,
  });

test("a valid file is read as written", () => {
  const rules = parseRules(file());
  assert.equal(rules.permissions[0]?.name, "orders.cancel");
  assert.deepEqual(rules.roles.r_manager?.p1, { allow: true, scope: "group" });
});

test("a file that is not JSON, or has another version, is refused with a sentence", () => {
  assert.throws(() => parseRules("{"), /not valid JSON/);
  assert.throws(() => parseRules(file({ version: 2 })), /version must be 1/);
});

test("a name must look like orders.cancel, and ids and names are unique", () => {
  assert.throws(() => parseRules(file({ permissions: [{ id: "a", name: "cancel" }] })), /orders.cancel/);
  assert.throws(
    () => parseRules(file({ permissions: [{ id: "a", name: "a.b" }, { id: "a", name: "a.c" }] })),
    /used twice/,
  );
  assert.throws(
    () => parseRules(file({ permissions: [{ id: "a", name: "a.b" }, { id: "b", name: "a.b" }] })),
    /used twice/,
  );
});

test("a grant to a permission that does not exist is refused", () => {
  assert.throws(() => parseRules(file({ roles: { r: { nope: { allow: true } } } })), /no permission has this id/);
});

test("a scope other than all needs a table, and a refusal has none", () => {
  assert.throws(
    () => parseRules(file({ roles: { r: { p2: { allow: true, scope: "own" } } } })),
    /no table, so no scope/,
  );
  assert.throws(
    () => parseRules(file({ roles: { r: { p1: { allow: false, scope: "own" } } } })),
    /refusal has no scope/,
  );
  assert.throws(() => parseRules(file({ profiles: { p: { p1: { scope: "mine" } } } })), /all, group or own/);
});

test("a role grant says allow or deny", () => {
  assert.throws(() => parseRules(file({ roles: { r: { p1: {} } } })), /allow must be/);
});
