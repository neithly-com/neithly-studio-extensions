import { createHmac, timingSafeEqual } from "node:crypto";

/** What a token says: who, and until when (seconds since 1970). */
export type TokenClaims = { sub: string; exp: number };

const sign = (payload: string, secret: string) =>
  createHmac("sha256", secret).update(payload).digest("base64url");

/**
 * A token signed with the secret of the application: its claims in base64url, a dot, their
 * HMAC-SHA256. Stateless, so nothing to store; it ends when it expires, or when the secret changes.
 */
export function signToken(claims: TokenClaims, secret: string) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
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
    if (typeof claims.sub !== "string" || typeof claims.exp !== "number") return null;
    return claims.exp * 1000 > now ? { sub: claims.sub, exp: claims.exp } : null;
  } catch {
    return null;
  }
}
