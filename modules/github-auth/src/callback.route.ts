import { defineRoute, type RouteResult } from "@repo/extension-sdk";
import { z } from "zod";

import { dbOf, required, secretOf, ttlOf } from "./context";
import { accountOf } from "./github";
import { clearedState, stateMatches } from "./state";
import { signToken } from "./token";
import { githubAuthUsers } from "./users.table";

export default defineRoute({
  method: "GET",
  path: "/auth/github/callback",
  summary: "Where GitHub sends the person back: signs them in",
  access: "public",
  input: { query: z.object({ code: z.string().min(1).max(200), state: z.string().max(100) }) },
  output: {
    200: z.object({ token: z.string(), expiresAt: z.iso.datetime() }),
    401: z.object({ message: z.string() }),
  },
  rateLimit: { requests: 20, seconds: 60 },
  async handle(context): Promise<RouteResult> {
    const refused = (message: string): RouteResult => ({
      status: 401,
      body: { message },
      headers: { "set-cookie": clearedState },
    });
    // The state must be the one this browser started with: otherwise anyone could sign a victim
    // in to the attacker's account.
    if (!stateMatches(context.request.headers.cookie, context.query.state)) {
      return refused("This sign-in was not started here, or took too long: start again");
    }
    const account = await accountOf(context.query.code, {
      clientId: required(context, "GITHUB_AUTH_CLIENT_ID"),
      clientSecret: required(context, "GITHUB_AUTH_CLIENT_SECRET"),
      callbackUrl: required(context, "GITHUB_AUTH_CALLBACK_URL"),
    });
    if (!account) return refused("GitHub did not let this sign-in through: start again");

    const values = {
      githubId: account.id,
      login: account.login,
      name: account.name,
      email: account.email,
      avatarUrl: account.avatarUrl,
    };
    const [user] = await dbOf(context)
      .insert(githubAuthUsers)
      .values(values)
      .onConflictDoUpdate({ target: githubAuthUsers.githubId, set: values })
      .returning({ id: githubAuthUsers.id });
    const exp = Math.floor(Date.now() / 1000) + ttlOf(context);
    const token = signToken({ sub: user!.id, exp }, secretOf(context));
    const expiresAt = new Date(exp * 1000).toISOString();

    // An app of the project takes the token from the fragment, which no server log sees.
    const appUrl = context.env.GITHUB_AUTH_APP_URL;
    if (appUrl) {
      const fragment = new URLSearchParams({ token, expiresAt }).toString();
      return {
        status: 302,
        headers: { location: `${appUrl}#${fragment}`, "set-cookie": clearedState },
      };
    }
    return { status: 200, body: { token, expiresAt }, headers: { "set-cookie": clearedState } };
  },
});
