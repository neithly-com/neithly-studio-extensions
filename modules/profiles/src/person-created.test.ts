import assert from "node:assert/strict";
import test from "node:test";

import "../../../scripts/provider-stubs.ts";

test("a person made again has what was kept under their id cleared, only while they have no row", async () => {
  const { default: hook } = await import("./person-created.hook.ts");
  assert.equal(hook.at, "api.person-created@1");
  const statements: string[] = [];
  const db = {
    execute: async (query: { text: string }) => {
      statements.push(query.text);
    },
  };
  await hook.run({ id: "ada", provider: "basic", name: null }, { services: { db } } as never);
  assert.equal(statements.length, 1);
  // One statement, guarded by the absence of the row: a profile given with the new row is never undone.
  assert.match(statements[0] ?? "", /delete from profiles_user_profiles[\s\S]*not exists \(select 1 from auth_users/);
});
