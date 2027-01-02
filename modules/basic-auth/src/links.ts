import { createHash, randomBytes } from "node:crypto";

import { error } from "@neithly-com/sdk";
import type { Db } from "@neithly-com/sdk/table";
import { and, eq, gt } from "drizzle-orm";

import { accessLinks } from "./access-links.table";
import { passwords } from "./passwords.table";

const LIFETIME_MS = 24 * 60 * 60_000;

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * The address of the page that chooses a password, with its token. The token is in the query, which
 * the journal of a run never shows, alone or in a longer text.
 */
export function linkTo(page: string, token: string) {
  const address = URL.canParse(page) ? new URL(page) : undefined;
  if (address?.protocol !== "https:" && address?.protocol !== "http:") {
    throw error(409, "Set BASIC_AUTH_PASSWORD_PAGE to the address of your password page");
  }
  address.searchParams.set("token", token);
  return address.href;
}

/** A new link for a person, which cancels the former one. Only the hash of its token is kept. */
export async function createLink(db: Db, personId: string, page: string) {
  const token = randomBytes(32).toString("base64url");
  const link = linkTo(page, token);
  const kept = { tokenHash: hashOf(token), expiresAt: new Date(Date.now() + LIFETIME_MS) };
  await db
    .insert(accessLinks)
    .values({ personId, ...kept })
    .onConflictDoUpdate({ target: accessLinks.personId, set: kept });
  return link;
}

/**
 * The person of a link still good, which is used from then on: deleted as it is read, so that two
 * uses at once give one success.
 */
export async function takeLink(tx: Db, token: string) {
  const [link] = await tx
    .delete(accessLinks)
    .where(and(eq(accessLinks.tokenHash, hashOf(token)), gt(accessLinks.expiresAt, new Date())))
    .returning();
  return link?.personId;
}

/** Writes the password a person chose; the sessions opened with the former one end. */
export async function setPassword(tx: Db, personId: string, hash: string) {
  const [former] = await tx.select().from(passwords).where(eq(passwords.personId, personId));
  await tx
    .insert(passwords)
    .values({ personId, hash })
    .onConflictDoUpdate({
      target: passwords.personId,
      set: { hash, version: (former?.version ?? 0) + 1 },
    });
}
