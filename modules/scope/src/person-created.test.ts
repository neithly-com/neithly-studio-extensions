import assert from "node:assert/strict";
import test from "node:test";

import "../../../scripts/provider-stubs.ts";

test("a person made again has the groups kept under their id cleared, only while they have no row", async () => {
  const { default: hook } = await import("./person-created.hook.ts");
  assert.equal(hook.at, "api.person-created@1");
  const statements: { text: string }[] = [];
  const db = { execute: async (statement: { text: string }) => void statements.push(statement) };
  await hook.run({ id: "ada", provider: "basic", name: null }, { services: { db } } as never);
  // One statement, so that a group given with the row is never undone by a late call.
  assert.equal(statements.length, 1);
  assert.match(statements[0]!.text, /delete from scope_user_groups/);
  assert.match(statements[0]!.text, /not exists/);
});
