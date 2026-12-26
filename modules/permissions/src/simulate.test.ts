import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const { readPermissions } = await import("./permissions-file.ts");
const { simulatePermissions } = await import("./simulate.ts");

const parse = (value: object) => {
  const result = readPermissions(JSON.stringify(value));
  assert.ok("permissions" in result);
  return result.permissions;
};
const base = {
  version: 1,
  adminBypass: true,
  defaultRole: "r_user",
  tables: ["orders", "clients"],
  roles: [
    { id: "r_admin", name: "Admin", system: true },
    { id: "r_user", name: "User" },
    { id: "r_mgr", name: "Manager" },
  ],
  rules: {
    orders: { r_mgr: { read: "granted", update: "granted", delete: "denied" } },
  },
};
const row = (rows: { table: string }[], table: string) => rows.find((r) => r.table === table) as never as {
  actions: Record<string, string>;
  from?: Record<string, string>;
  refused?: string[];
};

test("a role alone: what its rules grant, what they refuse, and nothing else", async () => {
  const { rows } = await simulatePermissions(parse(base), {}, { role: "r_mgr", profiles: [] });
  assert.deepEqual(row(rows, "orders").actions, { read: "yes", create: "no", update: "yes", delete: "no" });
  assert.deepEqual(row(rows, "orders").refused, ["delete"]);
  assert.deepEqual(row(rows, "orders").from, { read: "role", update: "role" });
  assert.deepEqual(row(rows, "clients").actions, { read: "no", create: "no", update: "no", delete: "no" });
});

test("Admin passes everywhere and says nothing came from a rule", async () => {
  const { rows } = await simulatePermissions(parse(base), {}, { role: "r_admin", profiles: [] });
  assert.deepEqual(row(rows, "orders").actions, { read: "yes", create: "yes", update: "yes", delete: "yes" });
  assert.equal(row(rows, "orders").from, undefined);
});

test("profiles chosen with no person could grant what the role does not decide: depends", async () => {
  const { rows } = await simulatePermissions(parse(base), {}, { role: "r_mgr", profiles: ["p_seller"] });
  assert.deepEqual(row(rows, "orders").actions, { read: "yes", create: "depends", update: "yes", delete: "no" });
});

test("a person: the profiles of that person are asked, and name where a right comes from", async () => {
  const services = {
    profiles: {
      grant: async (q: { action: string }) =>
        q.action === "create" ? { granted: true, profileIds: ["p_seller"] } : { granted: false, profileIds: [] },
    },
  };
  const { rows } = await simulatePermissions(parse(base), services, { role: "r_mgr", profiles: [], person: "ada" });
  assert.deepEqual(row(rows, "orders").actions, { read: "yes", create: "yes", update: "yes", delete: "no" });
  assert.deepEqual(row(rows, "orders").from, { read: "role", create: "p_seller", update: "role" });
});

test("rules narrowed by Scope: with no person the rows reached depend on who it is", async () => {
  const { rows } = await simulatePermissions(parse({ ...base, scoped: true }), {}, { role: "r_mgr", profiles: [] });
  assert.deepEqual(row(rows, "orders").actions, { read: "depends", create: "no", update: "depends", delete: "no" });
});

test("a role that the rules do not have is an error, never an empty answer", async () => {
  await assert.rejects(simulatePermissions(parse(base), {}, { role: "r_ghost", profiles: [] }), /not in the rules/);
});
