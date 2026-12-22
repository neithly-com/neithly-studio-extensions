import assert from "node:assert/strict";
import { test } from "node:test";

import { databaseOf, requestWith } from "../../../scripts/provider-stubs.ts";
import { signToken } from "./token.ts";

// After the stubs: a static import would be resolved before them.
const { default: provider } = await import("./github.provider.ts");

const SECRET = "s".repeat(32);
const exp = Math.floor(Date.now() / 1000) + 60;
const token = signToken({ sub: "user-1", exp }, SECRET);
const contextOf = (db: unknown, secret = SECRET) =>
  ({ env: { GITHUB_AUTH_SECRET: secret }, services: { db } }) as never;
const ask = (request: unknown, context: never) => provider.authenticate(request as never, context);

test("the account of the token is named as on GitHub, or by its login", async () => {
  for (const [name, said] of [
    ["Octo Cat", "Octo Cat"],
    [null, "octo"],
  ]) {
    const { db } = databaseOf([
      { id: "user-0", login: "ada", name: "Ada" },
      { id: "user-1", login: "octo", name },
    ]);
    assert.deepEqual(await ask(requestWith(token), contextOf(db)), { id: "user-1", name: said });
  }
});

test("the token of a deleted account says nobody", async () => {
  const { db, asked } = databaseOf([]);
  assert.equal(await ask(requestWith(token), contextOf(db)), null);
  assert.equal(asked.length, 1);
});

test("without a token of the module, or its key, nobody is said and nothing is read", async () => {
  const { db, asked } = databaseOf([{ id: "user-1", login: "octo", name: null }]);
  const other = signToken({ sub: "user-1", exp }, "o".repeat(32));
  const expired = signToken({ sub: "user-1", exp: 1 }, SECRET);
  for (const given of [undefined, "not a token", other, expired]) {
    assert.equal(await ask(requestWith(given), contextOf(db)), null);
  }
  // Signed with the short key: only the check of its length refuses it.
  const weak = signToken({ sub: "user-1", exp }, "short");
  assert.equal(await ask(requestWith(weak), contextOf(db, "short")), null);
  assert.deepEqual(asked, []);
});
