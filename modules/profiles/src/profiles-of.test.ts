import assert from "node:assert/strict";
import { test } from "node:test";

import {
  hasProfile,
  type ProfilesStore,
  peopleOfProfile,
  profilesOf,
  removalImpact,
} from "./profiles-of.ts";

const held: Record<string, string[]> = {
  ada: ["Seller", "Courier"],
  bob: ["Accounting"],
};

const store: ProfilesStore = {
  profileNamesOf: async (id) => held[id] ?? [],
  peopleOf: async (name) =>
    name === "Ghost"
      ? null
      : Object.keys(held).filter((id) => held[id]?.includes(name)),
};

test("a person can hold several profiles, listed by name", async () => {
  assert.deepEqual(await profilesOf(store, "ada"), ["Courier", "Seller"]);
});

test("a person with no profile has none", async () => {
  assert.deepEqual(await profilesOf(store, "nobody"), []);
});

test("hasProfile tells a held profile from one that is not", async () => {
  assert.equal(await hasProfile(store, "ada", "Seller"), true);
  assert.equal(await hasProfile(store, "bob", "Seller"), false);
  assert.equal(await hasProfile(store, "ada", "Ghost"), false);
});

test("the people of a profile, and none for a profile that does not exist", async () => {
  assert.deepEqual(await peopleOfProfile(store, "Seller"), ["ada"]);
  assert.deepEqual(await peopleOfProfile(store, "Ghost"), []);
});

test("removing a profile that is still given says how many people lose it", async () => {
  assert.equal(await removalImpact(store, "Seller"), 1);
  assert.equal(await removalImpact(store, "Ghost"), 0);
});
