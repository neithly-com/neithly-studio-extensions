import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// scrypt from Node itself: no native package to build in the project. The cost follows the
// OWASP minimum for scrypt (N = 2^17, r = 8, p = 1), and is written in each hash so that a
// stronger one later still reads the old hashes.
const COST = { N: 131_072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const LENGTH = 64;

function derive(password: string, salt: Buffer, cost: typeof COST) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, LENGTH, cost, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}

/** `scrypt$N$r$p$salt$hash`, salt and hash in base64url. */
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return [
    "scrypt",
    COST.N,
    COST.r,
    COST.p,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

/** Whether `password` is the one of `stored`, in a time that does not depend on where they differ. */
export async function verifyPassword(password: string, stored: string) {
  const [scheme, N, r, p, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || salt === undefined || hash === undefined) return false;
  const expected = Buffer.from(hash, "base64url");
  const key = await derive(password, Buffer.from(salt, "base64url"), {
    ...COST,
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

// Passwords that every list of leaked ones starts with (the ones of the tool's own sign-up rules,
// ADR 0061): a sign-in applies none, so an account made before this rule still opens.
const COMMON = new Set(
  `password1 password12 password123 password1234 passw0rd1 p@ssw0rd12 1234567890 12345678910
  123456789 qwerty123 qwertyuiop qwerty1234 azerty123 azertyuiop 1q2w3e4r5t iloveyou1 letmein123
  welcome123 admin12345 administrator abc1234567 changeme123 motdepasse motdepasse1 bonjour123
  passwordpassword`
    .split(/\s+/)
    .filter(Boolean),
);

/** Why a new password is refused beyond its length, or `null`: too common, or made of the address. */
export function weakPassword(password: string, email: string) {
  const lower = password.normalize("NFC").toLowerCase();
  const codes = Array.from(lower, (char) => char.codePointAt(0)!);
  const step = codes[1]! - codes[0]!;
  const pattern =
    new Set(lower).size <= 2 ||
    (Math.abs(step) === 1 && codes.every((code, at) => at === 0 || code - codes[at - 1]! === step));
  if (COMMON.has(lower) || pattern) {
    return "This password is one that everybody tries first: choose another";
  }
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  if (lower === email.toLowerCase() || (local.length >= 4 && lower.includes(local))) {
    return "This password holds your address: choose another";
  }
  return null;
}
