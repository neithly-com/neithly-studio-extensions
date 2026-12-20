import assert from "node:assert/strict";
import { test } from "node:test";

import { readToken, signToken } from "./token.ts";

const SECRET = "s".repeat(32);
const NOW = Date.UTC(2026, 11, 20);
const exp = NOW / 1000 + 60;

test("a token gives back its claims until it expires", () => {
  const token = signToken({ sub: "user-1", exp }, SECRET);
  assert.deepEqual(readToken(token, SECRET, NOW), { sub: "user-1", exp });
  assert.equal(readToken(token, SECRET, NOW + 60_000), null);
});

test("a token signed with another secret, changed or malformed, says nobody", () => {
  const token = signToken({ sub: "user-1", exp }, SECRET);
  assert.equal(readToken(token, "o".repeat(32), NOW), null);
  const [, signature] = token.split(".");
  const forged = `${Buffer.from(JSON.stringify({ sub: "admin", exp })).toString("base64url")}.${signature}`;
  assert.equal(readToken(forged, SECRET, NOW), null);
  assert.equal(readToken("not a token", SECRET, NOW), null);
  assert.equal(readToken(`${token}.more`, SECRET, NOW), null);
});
