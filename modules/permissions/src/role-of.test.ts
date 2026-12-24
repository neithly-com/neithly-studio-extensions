import assert from "node:assert/strict";
import { test } from "node:test";

import { giveRole, type RolesStore, roleOf } from "./role-of.ts";

/** A store held in memory: the people with a role, the default one, and who came after the install. */
function storeOf(given: Record<string, string>, standard: string | null = "User") {
  const calls: string[] = [];
  const store: RolesStore = {
    ensureDefaults: async () => void calls.push("ensure"),
    roleNameOf: async (id) => given[id] ?? null,
    defaultRoleName: async () => standard,
    roleExists: async (name) => ["Admin", "User", "Manager"].includes(name),
    writeRole: async (id, name) => {
      calls.push(`write ${id} ${name}`);
      if (name === null) delete given[id];
      else given[id] = name;
    },
  };
  return { store, calls };
}

test("a person with a role has that role", async () => {
  const { store } = storeOf({ ada: "Manager" });
  assert.equal(await roleOf(store, "ada"), "Manager");
});

test("a person without a row has the default role, whenever they came", async () => {
  const { store } = storeOf({});
  assert.equal(await roleOf(store, "lea"), "User");
});

test("the default role is never one a person did not have: here it is not Admin", async () => {
  const { store } = storeOf({ ada: "Admin" });
  assert.equal(await roleOf(store, "bob"), "User");
});

test("there is no role when there is no default role", async () => {
  const { store } = storeOf({}, null);
  assert.equal(await roleOf(store, "lea"), null);
});

test("the defaults are made before the first answer", async () => {
  const { store, calls } = storeOf({ ada: "Manager" });
  await roleOf(store, "ada");
  assert.deepEqual(calls, ["ensure"]);
});

test("an error of the store is not hidden: the application takes it as no role", async () => {
  const store: RolesStore = {
    ensureDefaults: async () => {},
    roleNameOf: async () => {
      throw new Error("down");
    },
    defaultRoleName: async () => "User",
    roleExists: async () => true,
    writeRole: async () => {},
  };
  await assert.rejects(roleOf(store, "ada"), /down/);
});

test("giving a role writes it; a role that does not exist is refused and nothing is written", async () => {
  const { store, calls } = storeOf({});
  await giveRole(store, "ada", "Manager");
  assert.equal(await roleOf(store, "ada"), "Manager");
  await assert.rejects(giveRole(store, "bob", "Nope"), /No role Nope/);
  assert.equal(calls.filter((call) => call.startsWith("write")).length, 1);
});

test("taking the role away gives the default role back, never Admin", async () => {
  const { store } = storeOf({ ada: "Admin" });
  await giveRole(store, "ada", null);
  assert.equal(await roleOf(store, "ada"), "User");
});
