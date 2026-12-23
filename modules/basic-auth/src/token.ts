import { createHmac, timingSafeEqual } from "node:crypto";

/** What a token says: who, which session of the account, until when (seconds since 1970). */
export type TokenClaims = { sub: string; ses: string; exp: number };

const sign = (payload: string, secret: string) =>
  createHmac("sha256", secret).update(payload).digest("base64url");

/**
 * A token signed with the secret of the application: its claims in base64url, a dot, their
 * HMAC-SHA256. Nothing is stored for it; it ends when it expires, when the secret changes, or when
 * the session of its account does.
 */
export function signToken(claims: TokenClaims, secret: string) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/**
 * The session of an account, as its tokens say it: another after a sign-out (`version`) or a new
 * password, whoever wrote it, so that no code that changes a password has to think of the tokens.
 */
export function sessionOf(account: { passwordHash: string; version: number }, secret: string) {
  return sign(`${account.version}:${account.passwordHash}`, secret).slice(0, 22);
}

/** The claims of a token signed with `secret` and not expired at `now`, or null. */
export function readToken(token: string, secret: string, now = Date.now()): TokenClaims | null {
  const [payload, signature, extra] = token.split(".");
  if (payload === undefined || signature === undefined || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as Partial<TokenClaims>;
    const { sub, ses, exp } = claims;
    if (typeof sub !== "string" || typeof ses !== "string" || typeof exp !== "number") return null;
    return exp * 1000 > now ? { sub, ses, exp } : null;
  } catch {
    return null;
  }
}
