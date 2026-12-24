import assert from "node:assert/strict";
import { test } from "node:test";

import { type Caller, changeProfile, type ProfileCatalogue, type ProfileHolders } from "./change-profile.ts";

const catalogue: ProfileCatalogue = {
  find: async (name) =>
    name === "Subscriber"
      ? { id: "p_sub", autoGrant: true }
      : name === "Courier"
        ? { id: "p_cou", autoGrant: false }
        : null,
};

function holders() {
  const log: string[] = [];
  const store: ProfileHolders = {
    add: async (user, id) => void log.push(`add ${user} ${id}`),
    remove: async (user, id) => void log.push(`remove ${user} ${id}`),
  };
  return { store, log };
}

const manager: Caller = { id: "max", isAdmin: false, canGive: ["p_cou"] };
const admin: Caller = { id: "ada", isAdmin: true, canGive: [] };

const run = (caller: Caller | null, profile: string, action: "give" | "take" = "give", userId = "lea") => {
  const { store, log } = holders();
  return changeProfile(catalogue, store, { action, userId, profile, caller }).then((result) => ({ result, log }));
};

test("a signed-in role that lists the profile can give and take it away", async () => {
  assert.deepEqual((await run(manager, "Courier")).log, ["add lea p_cou"]);
  assert.deepEqual((await run(manager, "Courier", "take")).log, ["remove lea p_cou"]);
});

test("a role that does not list the profile is refused, even if the profile is automatic", async () => {
  const { result, log } = await run(manager, "Subscriber");
  assert.equal(result.done, false);
  assert.equal(!result.done && result.status, 403);
  assert.deepEqual(log, []);
});

test("the Admin of the application can give any profile", async () => {
  assert.deepEqual((await run(admin, "Courier")).log, ["add lea p_cou"]);
});

test("a signed-in person never changes their own profiles, Admin included", async () => {
  for (const caller of [manager, admin]) {
    const { result, log } = await run(caller, "Courier", "give", caller.id);
    assert.equal(result.done, false);
    assert.deepEqual(log, []);
  }
});

test("with no one signed in, only a profile marked automatic can be changed", async () => {
  assert.deepEqual((await run(null, "Subscriber")).log, ["add lea p_sub"]);
  const { result, log } = await run(null, "Courier");
  assert.equal(result.done, false);
  assert.equal(!result.done && result.status, 403);
  assert.deepEqual(log, []);
});

test("a profile that does not exist is refused and nothing is written", async () => {
  const { result, log } = await run(admin, "Ghost");
  assert.deepEqual(result, { done: false, status: 404, message: "No profile Ghost" });
  assert.deepEqual(log, []);
});
