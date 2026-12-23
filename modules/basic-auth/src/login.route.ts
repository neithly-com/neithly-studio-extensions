import { defineRoute } from "@repo/extension-sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { dbOf, secretOf, ttlOf } from "./context";
import { credentials, session } from "./credentials";
import { hashPassword, verifyPassword } from "./password";
import { sessionOf, signToken } from "./token";
import { basicAuthUsers } from "./users.table";

// Compared against when the email is unknown, so that an unknown email takes as long as a wrong
// password and does not tell which emails have an account.
const decoy = hashPassword("a password nobody has");

// Wrong passwords tried on one email, kept in this process. The limit by address below is shared
// by everybody behind a proxy that is not trusted, and does nothing against many addresses on one
// account: this one follows the email. It slows the guesser down instead of shutting the account,
// so the person who owns it still gets in: after FREE wrong tries each try waits a little longer,
// and the tries of an email are checked one after the other (a few may queue, the rest are told to
// try again), which also keeps many at once from guessing faster than the wait allows.
const FREE = 5;
const WINDOW_MS = 15 * 60_000;
const MAX_EMAILS = 5_000;
const QUEUE = 4;
const attempts = new Map<
  string,
  { wrong: number; since: number; queued: number; tail: Promise<unknown> }
>();

function attemptOf(email: string) {
  const now = Date.now();
  let attempt = attempts.get(email);
  if (!attempt || now - attempt.since > WINDOW_MS) {
    // The oldest goes when the table is full: a Map keeps the order of insertion.
    if (!attempt && attempts.size >= MAX_EMAILS) attempts.delete(attempts.keys().next().value!);
    attempt = { wrong: 0, since: now, queued: 0, tail: Promise.resolve() };
    attempts.set(email, attempt);
  }
  return attempt;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export default defineRoute({
  method: "POST",
  path: "/auth/login",
  summary: "Sign in with an email and a password",
  access: "public",
  input: { body: credentials },
  output: {
    200: session,
    401: z.object({ message: z.string() }),
    429: z.object({ message: z.string() }),
  },
  // Guessing passwords is slow: ten tries a minute from one address, and a growing wait for the
  // wrong tries on one email, whatever the address.
  rateLimit: { requests: 10, seconds: 60 },
  async handle(context) {
    const { email, password } = context.body;
    const attempt = attemptOf(email);
    if (attempt.queued >= QUEUE) {
      return { status: 429, body: { message: "Too many attempts: try again" } };
    }
    attempt.queued += 1;
    const turn = attempt.tail;
    let done!: () => void;
    attempt.tail = new Promise<void>((resolve) => (done = resolve));
    await turn;
    try {
      if (attempt.wrong >= FREE) await wait(Math.min((attempt.wrong - FREE + 1) * 500, 3000));
      const [user] = await dbOf(context)
        .select({
          id: basicAuthUsers.id,
          passwordHash: basicAuthUsers.passwordHash,
          sessionVersion: basicAuthUsers.sessionVersion,
        })
        .from(basicAuthUsers)
        .where(eq(basicAuthUsers.email, email))
        .limit(1);
      const valid = await verifyPassword(password, user?.passwordHash ?? (await decoy));
      if (!user || !valid) {
        attempt.wrong += 1;
        return { status: 401, body: { message: "Wrong email or password" } };
      }
      attempts.delete(email);
      const exp = Math.floor(Date.now() / 1000) + ttlOf(context);
      const secret = secretOf(context);
      const ses = sessionOf(
        { passwordHash: user.passwordHash, version: user.sessionVersion },
        secret,
      );
      return {
        status: 200,
        body: {
          token: signToken({ sub: user.id, ses, exp }, secret),
          expiresAt: new Date(exp * 1000).toISOString(),
        },
      };
    } finally {
      attempt.queued -= 1;
      done();
    }
  },
});
