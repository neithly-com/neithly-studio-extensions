import assert from "node:assert/strict";
import { test } from "node:test";

import { tried } from "./attempts.ts";

const right = async () => "signed in";
const wrong = async () => undefined;

test("the owner of an account still gets in after others guessed wrong, a little later", async () => {
  const email = "lea@example.com";
  for (let count = 0; count < 5; count++) assert.equal(await tried(email, wrong), "wrong");
  // Past the free tries each one waits: the guesser is slowed, the account is not shut.
  const started = Date.now();
  assert.equal(await tried(email, wrong), "wrong");
  assert.ok(Date.now() - started >= 450);
  assert.deepEqual(await tried(email, right), { given: "signed in" });
  // A good sign-in forgets the wrong ones.
  const fast = Date.now();
  assert.equal(await tried(email, wrong), "wrong");
  assert.ok(Date.now() - fast < 450);
});

test("the tries of an email are checked one after the other, a few waiting, the rest told to retry", async () => {
  const all = await Promise.all(Array.from({ length: 6 }, () => tried("ada@example.com", wrong)));
  assert.deepEqual(all, ["wrong", "wrong", "wrong", "wrong", "busy", "busy"]);
});

test("the wrong tries of one email slow no other", async () => {
  for (let count = 0; count < 6; count++) await tried("bob@example.com", wrong);
  const started = Date.now();
  assert.equal(await tried("eve@example.com", wrong), "wrong");
  assert.ok(Date.now() - started < 450);
});
