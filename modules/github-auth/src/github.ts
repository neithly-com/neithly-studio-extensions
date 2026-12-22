/** What the module asks of GitHub: the OAuth exchange and the account it opens. */

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** A GitHub account, as `GET /user` gives it. */
export type GitHubAccount = {
  id: number;
  login: string;
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
};

/** Where GitHub asks the person to let the app in: read-only, their public profile and email. */
export function authorizeUrl(clientId: string, callbackUrl: string, state: string) {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", callbackUrl);
  url.searchParams.set("scope", "read:user user:email");
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "true");
  return url.toString();
}

/** The account the code of the callback opens, or null when GitHub refuses the code. */
export async function accountOf(
  code: string,
  credentials: { clientId: string; clientSecret: string; callbackUrl: string },
  fetch: Fetch = globalThis.fetch,
): Promise<GitHubAccount | null> {
  const exchanged = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      code,
      redirect_uri: credentials.callbackUrl,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!exchanged.ok) return null;
  // GitHub answers 200 with `error` for a code that is used or expired.
  const token = ((await exchanged.json()) as { access_token?: string }).access_token;
  if (!token) return null;
  const answered = await fetch("https://api.github.com/user", {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "neithly-studio-github-auth",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!answered.ok) return null;
  const user = (await answered.json()) as {
    id: number;
    login: string;
    name?: string | null;
    email?: string | null;
    avatar_url?: string | null;
  };
  return {
    id: user.id,
    login: user.login,
    name: user.name ?? null,
    email: user.email ?? null,
    avatarUrl: user.avatar_url ?? null,
  };
}
