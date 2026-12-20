import assert from "node:assert/strict";
import { test } from "node:test";

import { newState, stateMatches, STATE_COOKIE } from "./state.ts";

test("the state of the callback must be that of the cookie of this browser", () => {
  const { state, cookie } = newState(true);
  assert.match(cookie, /HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
  const header = `other=1; ${cookie.split(";")[0]}`;
  assert.equal(stateMatches(header, state), true);
  assert.equal(stateMatches(header, `${state}x`), false);
  assert.equal(stateMatches(`${STATE_COOKIE}=`, ""), false);
  assert.equal(stateMatches(undefined, state), false);
});

test("two sign-ins get two states, and an address in http no Secure cookie", () => {
  assert.notEqual(newState(true).state, newState(true).state);
  assert.doesNotMatch(newState(false).cookie, /Secure/);
});
