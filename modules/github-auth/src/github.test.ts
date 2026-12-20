import assert from "node:assert/strict";
import { test } from "node:test";

import { accountOf, authorizeUrl } from "./github.ts";

const credentials = {
  clientId: "id",
  clientSecret: "secret",
  callbackUrl: "https://api.example.com/auth/github/callback",
};

/** GitHub, answering the exchange of `code` "good" and the profile of its token. */
function github(asked: string[] = []) {
  return async (url: string, init?: RequestInit) => {
    asked.push(url);
    if (url === "https://github.com/login/oauth/access_token") {
      const { code } = JSON.parse(String(init?.body)) as { code: string };
      return Response.json(
        code === "good" ? { access_token: "gho_x" } : { error: "bad_verification_code" },
      );
    }
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer gho_x");
    return Response.json({
      id: 42,
      login: "ada",
      name: "Ada",
      email: null,
      avatar_url: "https://a",
    });
  };
}

test("asks GitHub to let the app read the profile, with the state and the callback", () => {
  const url = new URL(authorizeUrl("id", credentials.callbackUrl, "s1"));
  assert.equal(url.origin + url.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(url.searchParams.get("state"), "s1");
  assert.equal(url.searchParams.get("redirect_uri"), credentials.callbackUrl);
  assert.equal(url.searchParams.get("scope"), "read:user user:email");
});

test("opens the account of a good code, and nothing for a refused one", async () => {
  const asked: string[] = [];
  assert.deepEqual(await accountOf("good", credentials, github(asked)), {
    id: 42,
    login: "ada",
    name: "Ada",
    email: null,
    avatarUrl: "https://a",
  });
  assert.deepEqual(asked, [
    "https://github.com/login/oauth/access_token",
    "https://api.github.com/user",
  ]);
  assert.equal(await accountOf("used", credentials, github()), null);
});
