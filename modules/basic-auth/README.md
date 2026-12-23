# Basic Auth

Sign in to a NestJS application of the project with an email and a password.

Added to an application, it brings:

- the table `basic_auth_users` (email in lower case, password hashed with scrypt). The hash is a
  secret column: the tool never shows it to anyone;
- `POST /auth/login` and, when **Let people sign up** is on, `POST /auth/register`: both take
  `{ "email", "password" }` (10 characters at least; a sign-up refuses the passwords everybody tries
  first and one made of the address, a sign-in applies no such rule) and answer `{ "token", "expiresAt" }`;
- `GET /auth/me`: the account of the user signed in;
- `POST /auth/logout`: signs the account out, on every device: its tokens stop working at once;
- an auth provider: a request with `Authorization: Bearer <token>` has its user, so the routes
  with `access: "user"`, of this module or of another, accept it, as does a route of the
  application that asks for a signed-in user. The name of the person is their email,
  so a workflow that answers `currentUser.name` to others shows it;
- two nodes for the workflows, in the group « Extensions · auth » of the visual editor: **Hash a
  password** gives the hash to keep for an account a workflow makes (10 characters at least, as
  sign-up), and **Check a password** says whether a password is the one of a kept hash.

The login answers the same for an unknown email and a wrong password, takes as long for both, and
accepts ten tries a minute from one address (five sign-ups).

## Settings

| Setting                | What it does                                                    |
| ---------------------- | --------------------------------------------------------------- |
| Let people sign up     | Adds `POST /auth/register`. Off, accounts are made another way. |
| `BASIC_AUTH_SECRET`    | The key that signs the tokens, 32 characters at least.          |
| `BASIC_AUTH_TOKEN_TTL` | How long a token lasts, in seconds: 3600 by default.            |

A token is signed, not stored: it ends when it expires, when its account is deleted, signs out or
changes its password (even by a workflow that writes a new hash), or for everyone when the secret
changes. Updating from a version that had no sign-out signs everyone out once.

## How it is made

`extension.ts` and the files of `src/` follow the SDK of the tool (`@repo/extension-sdk`, ADR 0051);
`plans/` holds one plan per value of `registration`, which the tool applies. The tests of
`src/*.test.ts` run with `node --test` and are not copied into the project.
