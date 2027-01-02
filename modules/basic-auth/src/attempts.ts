// Wrong passwords tried on one email, kept in this process. The limit by address of the route is
// shared by everybody behind a proxy that is not trusted, and does nothing against many addresses on
// one account: this one follows the email. It slows the guesser down instead of shutting the account,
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

/**
 * One try of a password on an email: `check` answers what a right password gives, or nothing for a
 * wrong one. "busy" when too many tries of that email are waiting already.
 */
export async function tried<T>(email: string, check: () => Promise<T | undefined>) {
  const attempt = attemptOf(email);
  if (attempt.queued >= QUEUE) return "busy" as const;
  attempt.queued += 1;
  const turn = attempt.tail;
  let done!: () => void;
  attempt.tail = new Promise<void>((resolve) => (done = resolve));
  await turn;
  try {
    if (attempt.wrong >= FREE) await wait(Math.min((attempt.wrong - FREE + 1) * 500, 3000));
    const given = await check();
    if (given === undefined) {
      attempt.wrong += 1;
      return "wrong" as const;
    }
    attempts.delete(email);
    return { given };
  } finally {
    attempt.queued -= 1;
    done();
  }
}
