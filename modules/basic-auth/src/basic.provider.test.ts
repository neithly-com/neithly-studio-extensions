import assert from "node:assert/strict";
import { test } from "node:test";

import { databaseOf, requestWith } from "../../../scripts/provider-stubs.ts";
import { sessionOf, signToken } from "./token.ts";

// After the stubs: a static import would be resolved before them.
const { default: provider } = await import("./basic.provider.ts");
const { default: logout } = await import("./logout.route.ts");

const SECRET = "s".repeat(32);
const exp = Math.floor(Date.now() / 1000) + 60;
const account = (id: string, email: string) => ({
  id,
  email,
  passwordHash: `hash of ${id}`,
  sessionVersion: 0,
});
const tokenOf = (user: ReturnType<typeof account>, secret = SECRET, expires = exp) => {
  const ses = sessionOf({ passwordHash: user.passwordHash, version: user.sessionVersion }, secret);
  return signToken({ sub: user.id, ses, exp: expires }, secret);
};
const lea = account("user-1", "lea@example.com");
const token = tokenOf(lea);
const contextOf = (db: unknown, secret = SECRET) =>
  ({ env: { BASIC_AUTH_SECRET: secret }, services: { db } }) as never;
const ask = (request: unknown, context: never) => provider.authenticate(request as never, context);

test("the account of the token is named by its email", async () => {
  const { db } = databaseOf([account("user-0", "ada@example.com"), lea]);
  assert.deepEqual(await ask(requestWith(token), contextOf(db)), {
    id: "user-1",
    name: "lea@example.com",
  });
});

test("the token of a deleted account says nobody", async () => {
  const { db, asked } = databaseOf([]);
  assert.equal(await ask(requestWith(token), contextOf(db)), null);
  assert.equal(asked.length, 1);
});

test("without a token of the module, or its key, nobody is said and nothing is read", async () => {
  const { db, asked } = databaseOf([lea]);
  const other = tokenOf(lea, "o".repeat(32));
  const expired = tokenOf(lea, SECRET, 1);
  for (const given of [undefined, "not a token", other, expired]) {
    assert.equal(await ask(requestWith(given), contextOf(db)), null);
  }
  assert.equal(await ask(requestWith(token), contextOf(db, "short")), null);
  assert.deepEqual(asked, []);
});

test("a sign-out ends the tokens of the account, and of no other", async () => {
  const [ada, one] = [account("user-0", "ada@example.com"), { ...lea }];
  const { db } = databaseOf([ada, one]);
  const context = { ...(contextOf(db) as object), user: { id: one.id } } as never;

  assert.deepEqual(await logout.handle(context), { status: 204 });

  assert.equal(await ask(requestWith(token), contextOf(db)), null);
  assert.notEqual(await ask(requestWith(tokenOf(ada)), contextOf(db)), null);
  assert.notEqual(await ask(requestWith(tokenOf(one)), contextOf(db)), null);
});

test("a new password ends the tokens signed before it", async () => {
  const { db } = databaseOf([{ ...lea, passwordHash: "another" }]);
  assert.equal(await ask(requestWith(token), contextOf(db)), null);
});
