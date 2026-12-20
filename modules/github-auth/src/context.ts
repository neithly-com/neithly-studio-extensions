import type { ExtensionContext } from "@repo/extension-sdk";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core";

/** The database the application lends its extensions. */
export const dbOf = (context: ExtensionContext) =>
  context.services.db as PgAsyncDatabase<NodePgQueryResultHKT>;

/** A variable the module cannot work without: a route that needs it fails, and says which. */
export function required(context: ExtensionContext, name: string) {
  const value = context.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** The key that signs the tokens. */
export function secretOf(context: ExtensionContext) {
  const secret = required(context, "GITHUB_AUTH_SECRET");
  if (secret.length < 32) throw new Error("GITHUB_AUTH_SECRET is shorter than 32 characters");
  return secret;
}

/** How long a token lasts, in seconds: an hour unless GITHUB_AUTH_TOKEN_TTL says otherwise. */
export function ttlOf(context: ExtensionContext) {
  const ttl = Number(context.env.GITHUB_AUTH_TOKEN_TTL ?? 3600);
  return Number.isInteger(ttl) && ttl > 0 ? ttl : 3600;
}
