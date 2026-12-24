import assert from "node:assert/strict";
import { test } from "node:test";

import { changeProfile, type ProfileCatalogue, type ProfileHolders } from "./change-profile.ts";

const catalogue: ProfileCatalogue = {
  find: async (name) =>
    name === "Subscriber" ? { autoGrant: true } : name === "Courier" ? { autoGrant: false } : null,
};

function holders() {
  const log: string[] = [];
  const store: ProfileHolders = {
    add: async (user, profile) => void log.push(`add ${user} ${profile}`),
    remove: async (user, profile) => void log.push(`remove ${user} ${profile}`),
  };
  return { store, log };
}

test("a profile marked automatic can be given with no one signed in", async () => {
  const { store, log } = holders();
  const result = await changeProfile(catalogue, store, {
    action: "give",
    userId: "lea",
    profile: "Subscriber",
    callerId: null,
  });
  assert.deepEqual(result, { done: true });
  assert.deepEqual(log, ["add lea Subscriber"]);
});

test("the same rule holds with a signed-in person", async () => {
  const { store, log } = holders();
  await changeProfile(catalogue, store, { action: "take", userId: "lea", profile: "Subscriber", callerId: "ada" });
  assert.deepEqual(log, ["remove lea Subscriber"]);
});

test("a profile not marked automatic is refused, for giving and taking, whoever asks", async () => {
  for (const action of ["give", "take"] as const) {
    for (const callerId of [null, "ada"]) {
      const { store, log } = holders();
      const result = await changeProfile(catalogue, store, { action, userId: "lea", profile: "Courier", callerId });
      assert.equal(result.done, false);
      assert.equal(!result.done && result.status, 403);
      assert.deepEqual(log, []);
    }
  }
});

test("a person cannot change their own profiles", async () => {
  const { store, log } = holders();
  const result = await changeProfile(catalogue, store, { action: "give", userId: "ada", profile: "Subscriber", callerId: "ada" });
  assert.equal(result.done, false);
  assert.deepEqual(log, []);
});

test("a profile that does not exist is refused and nothing is written", async () => {
  const { store, log } = holders();
  const result = await changeProfile(catalogue, store, { action: "give", userId: "lea", profile: "Ghost", callerId: null });
  assert.deepEqual(result, { done: false, status: 404, message: "No profile Ghost" });
  assert.deepEqual(log, []);
});
