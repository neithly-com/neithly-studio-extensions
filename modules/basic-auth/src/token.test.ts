import assert from "node:assert/strict";
import { test } from "node:test";

import { readToken, sessionOf, signToken } from "./token.ts";

const SECRET = "s".repeat(32);
const NOW = Date.UTC(2026, 11, 20);
const exp = NOW / 1000 + 60;

test("a token gives back its claims until it expires", () => {
  const token = signToken({ sub: "user-1", ses: "a", exp }, SECRET);
  assert.deepEqual(readToken(token, SECRET, NOW), { sub: "user-1", ses: "a", exp });
  assert.equal(readToken(token, SECRET, NOW + 60_000), null);
});

test("a token signed with another secret, changed or malformed, says nobody", () => {
  const token = signToken({ sub: "user-1", ses: "a", exp }, SECRET);
  assert.equal(readToken(token, "o".repeat(32), NOW), null);
  const [, signature] = token.split(".");
  const forged = `${Buffer.from(JSON.stringify({ sub: "admin", ses: "a", exp })).toString("base64url")}.${signature}`;
  assert.equal(readToken(forged, SECRET, NOW), null);
  assert.equal(readToken("not a token", SECRET, NOW), null);
  assert.equal(readToken(`${token}.more`, SECRET, NOW), null);
});

test("a token that names no session says nobody", () => {
  const before = signToken({ sub: "user-1", exp } as never, SECRET);
  assert.equal(readToken(before, SECRET, NOW), null);
});

test("the session of an account is another after a sign-out or a new password", () => {
  const account = { passwordHash: "hash", version: 0 };
  const session = sessionOf(account, SECRET);
  assert.equal(sessionOf(account, SECRET), session);
  assert.notEqual(sessionOf({ ...account, version: 1 }, SECRET), session);
  assert.notEqual(sessionOf({ ...account, passwordHash: "other" }, SECRET), session);
});
