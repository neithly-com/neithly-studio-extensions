import { sessionOf, signToken } from "./token";

/** What the tokens of a person follow: their password, and how many times they signed out. */
type Password = { hash: string; version: number };

export const sessionKey = ({ hash, version }: Password, secret: string) =>
  sessionOf({ passwordHash: hash, version }, secret);

/** The token of a person who just proved who they are, and when it expires. */
export function sessionFor(person: string, password: Password, secret: string, tokenTtl: number) {
  const ttl = Number.isInteger(tokenTtl) && tokenTtl > 0 ? tokenTtl : 3600;
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const token = signToken({ sub: person, ses: sessionKey(password, secret), exp }, secret);
  return { token, expiresAt: new Date(exp * 1000).toISOString() };
}
