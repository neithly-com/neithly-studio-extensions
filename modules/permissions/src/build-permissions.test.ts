import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";
import type { Services } from "./access.ts";
import type { Permissions } from "./permissions-file.ts";
import type { RolesStore } from "./role-of.ts";

const { buildPermissions } = await import("./build-permissions.ts");

const file: Permissions = {
  version: 1,
  adminBypass: true,
  defaultRole: "r_user",
  tables: ["orders"],
  roles: [
    { id: "r_admin", name: "Admin", system: true },
    { id: "r_user", name: "User" },
  ],
  rules: { orders: { r_user: { read: "granted", delete: "denied" } } },
};
const roles: Record<string, string> = { ada: "r_admin" };
const store: RolesStore = {
  copyOldRolesOnce: async () => {},
  roleIdOf: async (id) => roles[id] ?? null,
  countWithRole: async () => 1,
  writeRoleId: async () => {},
};
const make = (services: Services = {}) =>
  buildPermissions({ file: () => file, store: () => store, services: () => services });

test("can and assertCan follow the one answer of the core", async () => {
  const permissions = make();
  assert.equal(await permissions.can("bob", "orders", "read"), true);
  assert.equal(await permissions.can("bob", "orders", "delete"), false);
  assert.equal(await permissions.can("ada", "orders", "delete"), true);
  await assert.rejects(permissions.assertCan("bob", "orders", "delete"), /refuses delete/);
  await permissions.assertCan("bob", "orders", "read");
});

test("scoped is undefined for all rows and throws when the person may not", async () => {
  const permissions = make();
  assert.equal(await permissions.scoped("bob", "orders", "read"), undefined);
  await assert.rejects(permissions.scoped("bob", "orders", "delete"), /refuses delete/);
});

test("scoped refuses a scope whose column the caller did not give, never widens it", async () => {
  const permissions = make({
    scope: { scopeOf: async () => ({ kind: "own", column: "owner_id", userId: "bob" }) },
  });
  await assert.rejects(permissions.scoped("bob", "orders", "read"), /needs the column owner_id/);
});

test("roleOf and hasRole read the name of the role, the default one when none was given", async () => {
  const permissions = make();
  assert.equal(await permissions.roleOf("bob"), "User");
  assert.equal(await permissions.hasRole("ada", "Admin"), true);
  assert.equal(await permissions.hasRole("bob", "Admin"), false);
});
