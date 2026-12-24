import assert from "node:assert/strict";
import { test } from "node:test";

import { scopeData } from "./scope-data";

test("the file shipped with the package is read and is valid", () => {
  delete process.env.SCOPE_FILE;
  assert.equal(scopeData().groups.source, "none");
});
