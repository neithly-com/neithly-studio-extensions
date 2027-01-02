import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const { linkTo } = await import("./links.ts");

test("the token goes in the query of the password page, which a journal never shows", () => {
  assert.equal(
    linkTo("https://app.example.com/password?lang=fr", "abc"),
    "https://app.example.com/password?lang=fr&token=abc",
  );
});

test("a link is not made for a page that is not a web address", () => {
  for (const page of ["", "/password", "javascript:alert(1)"]) {
    assert.throws(() => linkTo(page, "abc"), /BASIC_AUTH_PASSWORD_PAGE/);
  }
});
