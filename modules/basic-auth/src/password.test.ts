import assert from "node:assert/strict";
import { test } from "node:test";

import { hashPassword, verifyPassword, weakPassword } from "./password.ts";

test("a password matches its hash, and no other", async () => {
  const stored = await hashPassword("correct horse battery");
  assert.match(stored, /^scrypt\$131072\$8\$1\$[\w-]+\$[\w-]+$/);
  assert.equal(await verifyPassword("correct horse battery", stored), true);
  assert.equal(await verifyPassword("correct horse batterY", stored), false);
});

test("two hashes of the same password differ by their salt", async () => {
  assert.notEqual(await hashPassword("same password"), await hashPassword("same password"));
});

test("a hash of another scheme, or cut, matches nothing", async () => {
  assert.equal(await verifyPassword("x", "bcrypt$whatever"), false);
  assert.equal(await verifyPassword("x", "scrypt$131072$8$1"), false);
});

test("a new password is not one everybody tries, nor made of the address", () => {
  for (const password of [
    "password123",
    "12345678910",
    "aaaaaaaaaa",
    "abcdefghij",
    "Password123",
  ]) {
    assert.ok(weakPassword(password, "ada@example.com"), password);
  }
  assert.ok(weakPassword("ada@example.com", "ada@example.com"));
  assert.equal(weakPassword("my-ada-secret!", "ada@example.com"), null);
  assert.ok(weakPassword("my-adalovelace-1", "adalovelace@example.com"));
  assert.equal(weakPassword("correct horse battery", "ada@example.com"), null);
});
