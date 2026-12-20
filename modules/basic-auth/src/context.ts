import type { ExtensionContext } from "@repo/extension-sdk";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

/** The database the application lends its extensions. */
export const dbOf = (context: ExtensionContext) =>
  context.services.db as PgAsyncDatabase<NodePgQueryResultHKT>;

/** The key that signs the tokens: the application does not start a route without it. */
export function secretOf(context: ExtensionContext) {
  const secret = context.env.BASIC_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("BASIC_AUTH_SECRET is missing or shorter than 32 characters");
  }
  return secret;
}

/** How long a token lasts, in seconds: an hour unless BASIC_AUTH_TOKEN_TTL says otherwise. */
export function ttlOf(context: ExtensionContext) {
  const ttl = Number(context.env.BASIC_AUTH_TOKEN_TTL ?? 3600);
  return Number.isInteger(ttl) && ttl > 0 ? ttl : 3600;
}
