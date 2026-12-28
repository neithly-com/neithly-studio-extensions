import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const { readCalls } = await import("./calls.ts");

test("an id in the person is not an id of a row", () => {
  assert.deepEqual(readCalls(`await can("x.y", user.id)`), [{ name: "x.y", hasId: false }]);
  assert.deepEqual(readCalls(`await assertCan("x.y", { id: user.id })`), [
    { name: "x.y", hasId: false },
  ]);
});

test("an id in the options is a row", () => {
  assert.deepEqual(readCalls(`await can("x.y", user.id, { id: row })`), [
    { name: "x.y", hasId: true },
  ]);
  assert.deepEqual(readCalls(`await assertCan("x.y", user, { id })`), [
    { name: "x.y", hasId: true },
  ]);
});

test("a call inside a call is read to its end, and each call on its own", () => {
  const code = `
    await can("a.b", pick(user), { id: rowOf(order) });
    await can("c.d", pick(user));
  `;
  assert.deepEqual(readCalls(code), [
    { name: "a.b", hasId: true },
    { name: "c.d", hasId: false },
  ]);
});

test("a call that never closes, or a name held in a variable, is not read", () => {
  assert.deepEqual(readCalls(`can("a.b", user`), []);
  assert.deepEqual(readCalls(`can(NAME, user, { id })`), []);
});
