import "../../../scripts/provider-stubs.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const { groupLinked } = await import("./group-link.ts");

const file = (scope: string) =>
  `columns: { "neithly-com--permissions": {}, "neithly-com--scope": ${scope} }`;

test("a column Group given for Scope, or a table of memberships, links the groups", () => {
  assert.equal(groupLinked(file("{}")), false);
  assert.equal(groupLinked(file('{ group: "group_id" }')), true);
  assert.equal(groupLinked(file('{ "group": "group_id" }')), true);
  assert.equal(
    groupLinked(`${file("{}")} "neithly-com--scope:memberships": [linked(m, { id: "id" })]`),
    true,
  );
});

test("a column of another extension called group does not count", () => {
  assert.equal(
    groupLinked(
      'columns: { "neithly-com--permissions": { group: "g" }, "neithly-com--scope": {} }',
    ),
    false,
  );
});
