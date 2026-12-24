import assert from "node:assert/strict";
import { test } from "node:test";

import { type RolesStore, roleOf } from "./role-of.ts";

/** A store held in memory: the people with a role, the default one, and who came after the install. */
function storeOf(given: Record<string, string>, standard: string | null = "User") {
  const calls: string[] = [];
  const store: RolesStore = {
    ensureDefaults: async () => void calls.push("ensure"),
    roleNameOf: async (id) => given[id] ?? null,
    defaultRoleName: async () => standard,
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
  };
  await assert.rejects(roleOf(store, "ada"), /down/);
});
