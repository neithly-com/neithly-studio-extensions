# GitHub Auth

Sign in to a NestJS application of the project with GitHub (OAuth).

Added to an application, it brings:

- the table `github_auth_users`, an account by its GitHub id, with its login, name, email and
  avatar, kept up to date at each sign-in;
- `GET /auth/github`: redirects to GitHub, with a state kept in a cookie of ten minutes;
- `GET /auth/github/callback`: where GitHub sends the person back. With `GITHUB_AUTH_APP_URL`, it
  redirects there with `#token=…&expiresAt=…`; without, it answers `{ "token", "expiresAt" }`;
- `GET /auth/github/me`: the GitHub account of the user signed in;
- an auth provider `github`: a request with `Authorization: Bearer <token>` has its user, named as on
  GitHub, or by their login. The token of a deleted account is refused.

It goes beside Basic Auth in the same application: each signs its tokens with its own key, and
each provider recognises only its own.

## Settings

| Variable                    | What it is                                                              |
| --------------------------- | ----------------------------------------------------------------------- |
| `GITHUB_AUTH_CLIENT_ID`     | The client ID of an OAuth app of GitHub (Settings › Developer settings) |
| `GITHUB_AUTH_CLIENT_SECRET` | Its client secret                                                       |
| `GITHUB_AUTH_CALLBACK_URL`  | The public address of `/auth/github/callback`, as the OAuth app has it  |
| `GITHUB_AUTH_APP_URL`       | The page of the project that receives the token, optional               |
| `GITHUB_AUTH_SECRET`        | The key that signs the tokens, 32 characters at least                   |
| `GITHUB_AUTH_TOKEN_TTL`     | How long a token lasts, in seconds: 3600 by default                     |

The application reaches `github.com` and `api.github.com`. It asks GitHub to read the profile and
the email only.

## How it is made

One plan, `plans/default.json`. The tests of `src/*.test.ts` run with `node --test` and are not
copied into the project.
