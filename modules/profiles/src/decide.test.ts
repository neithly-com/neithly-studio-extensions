import assert from "node:assert/strict";
import { test } from "node:test";

import { decide } from "./decide.ts";

test("the role allows: the profiles are not asked", () => {
  assert.equal(decide("allow", ["deny"]), true);
});

test("the role denies: no profile can open it", () => {
  assert.equal(decide("deny", ["allow", "allow"]), false);
});

test("the role writes nothing: one profile that allows opens it", () => {
  assert.equal(decide(undefined, [undefined, "allow"]), true);
});

test("several profiles add up: a right of any one of them counts", () => {
  assert.equal(decide(undefined, ["allow", undefined]), true);
  assert.equal(decide(undefined, [undefined, undefined]), false);
});

test("a profile that denies beats one that allows", () => {
  assert.equal(decide(undefined, ["allow", "deny"]), false);
});

test("nothing written anywhere is a refusal", () => {
  assert.equal(decide(undefined, []), false);
});

test("without the profiles the role alone decides, so removing the extension opens nothing", () => {
  for (const role of ["allow", "deny", undefined] as const) {
    const before = decide(role, ["allow"]);
    const after = decide(role, []);
    assert.equal(after && !before, false, `role ${role}: removing profiles opened a right`);
  }
});
