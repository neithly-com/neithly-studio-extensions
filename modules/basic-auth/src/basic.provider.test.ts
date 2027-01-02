import assert from "node:assert/strict";
import { test } from "node:test";

import { requestWith } from "../../../scripts/provider-stubs.ts";
import { signToken } from "./token.ts";

// After the stubs: a static import would be resolved before them.
const { sessionKey } = await import("./session.ts");
const { default: provider } = await import("./basic.provider.ts");

const SECRET = "s".repeat(32);
const exp = Math.floor(Date.now() / 1000) + 60;
const lea = { id: "7", name: "Lea Morel", email: "lea@example.com" };
const password = { personId: "7", hash: "hash of lea", version: 0 };
const tokenOf = (secret = SECRET, expires = exp) =>
  signToken({ sub: lea.id, ses: sessionKey(password, secret), exp: expires }, secret);

/** A project where the table of people and the passwords hold what is given. */
const dbOf = (person: object | undefined, kept: object | undefined) => ({
  person: () => person,
  select: () => ({ from: () => ({ where: async () => (kept ? [kept] : []) }) }),
});
const ask = (token: string | undefined, db: object, secret = SECRET) =>
  provider.authenticate(requestWith(token) as never, { db, settings: { secret } } as never);

test("the person of the token is named as their row says, or by their email", async () => {
  assert.deepEqual(await ask(tokenOf(), dbOf(lea, password)), { id: "7", name: "Lea Morel" });
  assert.deepEqual(await ask(tokenOf(), dbOf({ ...lea, name: null }, password)), {
    id: "7",
    name: "lea@example.com",
  });
});

test("the token of a deleted person, or of one with no password, says nobody", async () => {
  assert.equal(await ask(tokenOf(), dbOf(undefined, password)), null);
  assert.equal(await ask(tokenOf(), dbOf(lea, undefined)), null);
});

test("a sign-out or a new password ends the tokens signed before it", async () => {
  assert.equal(await ask(tokenOf(), dbOf(lea, { ...password, version: 1 })), null);
  assert.equal(await ask(tokenOf(), dbOf(lea, { ...password, hash: "another" })), null);
});

test("without a token of the module, or its key, nobody is said", async () => {
  const db = dbOf(lea, password);
  for (const given of [undefined, "not a token", tokenOf("o".repeat(32)), tokenOf(SECRET, 1)]) {
    assert.equal(await ask(given, db), null);
  }
  const unset = {
    get secret(): string {
      throw new Error("BASIC_AUTH_SECRET is missing");
    },
  };
  const answer = await provider.authenticate(
    requestWith(tokenOf()) as never,
    { db, settings: unset } as never,
  );
  assert.equal(answer, null);
});
