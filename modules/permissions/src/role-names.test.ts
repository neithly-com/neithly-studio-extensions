import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const { readPermissions } = await import("./permissions-file.ts");

/** A file whose only custom role carries this name: the app starts only if the file reads. */
const withRole = (name: string) =>
  readPermissions(
    JSON.stringify({
      version: 1,
      adminBypass: true,
      defaultRole: "r_user",
      tables: [],
      roles: [
        { id: "r_admin", name: "Admin", system: true },
        { id: "r_user", name: "User" },
        { id: "r_x", name },
      ],
      rules: {},
    }),
  );

for (const name of [
  "Chargé de la relation client",
  "L'équipe",
  "L’équipe",
  "Support niveau 2 - nuit_FR",
  "a".repeat(100),
]) {
  test(`a role may be named ${name.length > 40 ? `${name.length} characters long` : name}`, () => {
    assert.ok("permissions" in withRole(name), `${name} must be accepted`);
  });
}

test("a name that would break the quoted code still refuses, and so does one with no letter first", () => {
  for (const name of ['Say "hi"', "back\\slash", "a".repeat(101), "-start", " space", ""]) {
    assert.ok(!("permissions" in withRole(name)), `${name} must be refused`);
  }
});
