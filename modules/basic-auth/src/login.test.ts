import assert from "node:assert/strict";
import { test } from "node:test";

import { databaseOf } from "../../../scripts/provider-stubs.ts";
import { hashPassword } from "./password.ts";

// After the stubs: a static import would be resolved before them.
const { default: login } = await import("./login.route.ts");

const SECRET = "s".repeat(32);
const passwordHash = await hashPassword("correct horse battery");
const user = { id: "user-1", email: "lea@example.com", passwordHash, sessionVersion: 0 };
const { db } = databaseOf([user]);
const tryWith = (email: string, password: string) =>
  login.handle({
    body: { email, password },
    env: { BASIC_AUTH_SECRET: SECRET },
    services: { db },
  } as never);

test("the owner of an account still gets in after others guessed wrong, a little later", async () => {
  const email = "lea@example.com";
  for (let wrong = 0; wrong < 5; wrong++) {
    assert.equal((await tryWith(email, "not it")).status, 401);
  }
  // Past the free tries each one waits: the guesser is slowed, the account is not shut.
  const started = Date.now();
  assert.equal((await tryWith(email, "still not it")).status, 401);
  assert.ok(Date.now() - started >= 450);
  assert.equal((await tryWith(email, "correct horse battery")).status, 200);
  // A good sign-in forgets the wrong ones.
  const fast = Date.now();
  assert.equal((await tryWith(email, "not it")).status, 401);
  assert.ok(Date.now() - fast < 450);
});

test("the tries of an email are checked one after the other, a few waiting, the rest told to retry", async () => {
  const email = "ada@example.com";
  const all = await Promise.all(Array.from({ length: 6 }, () => tryWith(email, "not it")));
  assert.deepEqual(
    all.map((answer) => answer.status),
    [401, 401, 401, 401, 429, 429],
  );
});

test("the wrong tries of one email slow no other", async () => {
  for (let wrong = 0; wrong < 6; wrong++) await tryWith("bob@example.com", "not it");
  const started = Date.now();
  assert.equal((await tryWith("eve@example.com", "not it")).status, 401);
  assert.ok(Date.now() - started < 450);
});
