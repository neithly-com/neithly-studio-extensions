import type { Db } from "@neithly-com/sdk/table";
import { eq, getTableName, isNull, sql } from "drizzle-orm";

import { passwords } from "./passwords.table";
import { people } from "./people";
import { basicAuthUsers } from "./users.table";

/** The table of the people a project has until it chooses one of its own (ADR 0100). */
const TOOL_TABLE = "auth_users";
const PROVIDER = "neithly-com--basic-auth";

type Account = typeof basicAuthUsers.$inferSelect;

/**
 * The person of an account of version 1. With `auth_users`, they keep their id, so that their role
 * stays theirs: the row is made when they never called, and given the e-mail. With a table of the
 * project, they are the row that has their e-mail, or nobody: no row is made there.
 */
async function personOf(tx: Db, account: Account) {
  if (getTableName(people.table) !== TOOL_TABLE) {
    return people.find(tx, { email: account.email });
  }
  const own = await people.find(tx, { id: account.id });
  if (own) {
    if (!own.email) await people.update(tx, own.id, { email: account.email });
    return own;
  }
  const known = await people.find(tx, { email: account.email });
  if (known) return known;
  // The two columns `auth_users` asks for beside the name, which the project did not link.
  const row = { id: account.id, provider: PROVIDER, name: account.email };
  await tx.insert(people.table).values(row);
  await people.update(tx, account.id, { email: account.email });
  return { id: account.id };
}

/**
 * Moves the accounts of version 1 that are not moved yet, in one transaction: each gets its person
 * and its password. An account that matches nobody stays as it is, is counted, and is tried again at
 * the next start, once its person is in the table.
 */
export async function moveAccounts(db: Db) {
  return db.transaction(async (tx) => {
    // Two applications that start at once move them one after the other.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('basic-auth-move'))`);
    const accounts = await tx.select().from(basicAuthUsers).where(isNull(basicAuthUsers.personId));
    let orphans = 0;
    for (const account of accounts) {
      const person = await personOf(tx, account);
      if (!person) {
        orphans += 1;
        continue;
      }
      await tx
        .insert(passwords)
        .values({
          personId: person.id,
          hash: account.passwordHash,
          version: account.sessionVersion,
        })
        .onConflictDoNothing();
      await tx
        .update(basicAuthUsers)
        .set({ personId: person.id })
        .where(eq(basicAuthUsers.id, account.id));
    }
    return { moved: accounts.length - orphans, orphans };
  });
}

let done: Promise<void> | undefined;

/**
 * The move, run once by this process and again after a failure: at start, and before the routes that
 * read a password, in case the database did not answer then.
 */
export function moved(db: Db) {
  done ??= moveAccounts(db).then(
    ({ orphans }) => {
      if (orphans > 0) {
        console.warn(
          `Basic Auth: ${orphans} account(s) of version 1 match no person by their e-mail and cannot sign in. Add each person to the table of type Users, then restart.`,
        );
      }
    },
    (error: unknown) => {
      done = undefined;
      throw error;
    },
  );
  return done;
}
