import { defineRoute } from "@repo/extension-sdk";

import { required } from "./context";
import { authorizeUrl } from "./github";
import { newState } from "./state";

export default defineRoute({
  method: "GET",
  path: "/auth/github",
  summary: "Start signing in with GitHub: redirects to GitHub",
  access: "public",
  rateLimit: { requests: 20, seconds: 60 },
  handle(context) {
    const callbackUrl = required(context, "GITHUB_AUTH_CALLBACK_URL");
    const { state, cookie } = newState(callbackUrl.startsWith("https://"));
    return {
      status: 302,
      headers: {
        location: authorizeUrl(required(context, "GITHUB_AUTH_CLIENT_ID"), callbackUrl, state),
        "set-cookie": cookie,
        "cache-control": "no-store",
      },
    };
  },
});
