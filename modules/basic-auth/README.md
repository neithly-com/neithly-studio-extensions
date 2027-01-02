# Basic Auth

Sign in to a NestJS application of the project with an email and a password.

Basic Auth works on **the people of your project** (the table of type Users): your own table, such as
`clients`, or `auth_users`. Adding it asks which column holds the e-mail, and, if you have one, which
says an account is blocked. It needs an application with the workflow engine, and Neithly Studio
2026.12.28 or later.

Added to an application, it brings:

- the passwords, hashed with scrypt, in a table of the module (`basic_auth_passwords`) that points at
  the person and goes with them. Nothing is written in your table but the row of a new person;
- `POST /auth/login` and, when **Let people sign up** is on, `POST /auth/register` (10 characters at
  least; a sign-up refuses the passwords everybody tries first and one made of the address, a sign-in
  applies no such rule). Both answer `{ "token", "expiresAt" }`. A sign-up makes the person with the
  workflow « New person » of your project: send it the other fields that workflow declares, any other
  is refused;
- `GET /auth/me`: `{ "id", "email", "name" }` of the person signed in;
- `POST /auth/logout`: signs the account out, on every device: its tokens stop working at once;
- an auth provider: a request with `Authorization: Bearer <token>` has its person, so the routes with
  `access: "user"`, and a route of the application that asks for a signed-in user, accept it;
- [access links](#access-links), to choose a password;
- three nodes for the workflows: **Create an access link**, **Hash a password** and **Check a
  password**.

## Access links

For the people your table held before Basic Auth, those an admin adds, and a forgotten password.

1. Write a page in your front end that reads `token` from its address, asks for a password, and sends
   `{ "token", "password" }` to `POST /auth/access-link`.
2. Give the address of that page to `BASIC_AUTH_PASSWORD_PAGE`.
3. Create a link: with the block **Create an access link** in a workflow, which sends it (it gives
   `link`, `email` and `name`), or from the row of the person in the console, tab **Extensions**.

A link works once, for 24 hours, and a new one cancels the former. Only its hash is kept. Choosing a
password with it ends the sessions opened with the former one. The journal of a run never shows the
token, since it is in the query of the address. A person blocked by the column you matched cannot use
one: match that column, `auth_users.blocked` included.

## Sign-in

The login answers the same for an unknown email and a wrong password, takes as long for both, and
accepts ten tries a minute from one address (five sign-ups). Beyond five wrong passwords on one
email in fifteen minutes, each wrong try also waits a little longer (up to three seconds), and the
tries on that email are checked one after the other (four at most may wait; the others are told to
try again). Whoever guesses is slowed, and the owner of the account gets in, a little later while
somebody is guessing. A right password forgets the wrong ones. These counts live in the memory of the process:
with several instances, each keeps its own.

### Behind a proxy

The limit by address reads the address of the request. Behind a proxy that the application does not
trust, every visitor has the proxy's address and shares one count, so one person can make the others
wait. The generated application trusts the loopback and private-network addresses
(`app.setup.ts`: `trust proxy`); a proxy on a public address, or a host that adds its own hop, must
be added there (`"trust proxy"` takes an address list, a number of hops or `true` when nothing else
can reach the application), and the proxy must send `X-Forwarded-For`. Check by signing in from two
networks: the two must not share the count.

## Settings

| Setting                    | What it does                                                |
| -------------------------- | ----------------------------------------------------------- |
| Let people sign up         | Adds `POST /auth/register`. Off, people get an access link. |
| `BASIC_AUTH_SECRET`        | The key that signs the tokens, 32 characters at least.      |
| `BASIC_AUTH_TOKEN_TTL`     | How long a token lasts, in seconds: 3600 by default.        |
| `BASIC_AUTH_PASSWORD_PAGE` | The address of your password page, for access links.        |

A token is signed, not stored: it ends when it expires, when its person or their password is deleted,
when they sign out or choose a new password, or for everyone when the secret changes.

## Updating from version 1

At the first start of each environment, each account of version 1 is moved to its person, in one
transaction, and everybody keeps their password.

- With `auth_users`, a person keeps their identifier, so their role stays theirs; a missing row is
  made and the e-mail filled.
- With a table of your own, an account is matched to the row that has its e-mail, whatever the case of
  the letters. An account with no such row cannot sign in: the application says how many at start, and
  tries again at each start once you added them. Everybody signs in again after the update, since the
  identifiers change.

The table `basic_auth_users` stays, no longer written: putting version 1 back still opens the accounts,
with the passwords they had at the update. Its rows go with their person.

**Changed since version 1**: `GET /auth/me` gives `name` in place of `createdAt`, and the module keeps
no account of its own any more.

## How it is made

`extension.ts` and the files of `src/` follow the SDK of the tool (`@neithly-com/sdk`, ADR 0051 and
0100); `plans/` holds one plan per value of `registration`, which the tool applies. The tests of
`src/*.test.ts` run with `node --test`; `witness/` holds the one that moves accounts on a real
PostgreSQL (`scripts/witness-people.sh`). Neither is copied into the project.
