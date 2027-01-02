import { moveAccounts } from "@repo/neithly-com--basic-auth/src/move";
// Run by scripts/witness-people.sh in the `packages/db` of the witness project, on a real PostgreSQL,
// where the people are the table `clients`: the accounts of version 1 are moved to their person.
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, expect, it } from "vitest";

const pool = new pg.Pool({ connectionString: process.env["DATABASE_URL"], max: 2 });
const db = drizzle({ client: pool });
afterAll(() => pool.end());

const rows = async (query: string) => (await pool.query(query)).rows;

it("moves each account to the person who has its e-mail, once, and loses none", async () => {
  await pool.query("delete from clients");
  await pool.query(
    "insert into clients (id, first_name, mail) values (1, 'Ada', 'Ada@x.io'), (2, 'Bob', 'bob@x.io')",
  );
  await pool.query(
    `insert into basic_auth_users (email, password_hash, session_version) values
      ('ada@x.io', 'hash-ada', 3), ('bob@x.io', 'hash-bob', 0), ('gone@x.io', 'hash-gone', 0)`,
  );

  expect(await moveAccounts(db as never)).toEqual({ moved: 2, orphans: 1 });
  expect(
    await rows("select person_id, hash, version from basic_auth_passwords order by person_id"),
  ).toEqual([
    { person_id: 1, hash: "hash-ada", version: 3 },
    { person_id: 2, hash: "hash-bob", version: 0 },
  ]);
  // Nothing is made in the table of the project, and nothing is dropped.
  expect(await rows("select id from clients order by id")).toHaveLength(2);
  expect(await rows("select email from basic_auth_users")).toHaveLength(3);

  // A second start changes nothing: a password chosen since is not put back.
  await pool.query("update basic_auth_passwords set hash = 'new' where person_id = 1");
  expect(await moveAccounts(db as never)).toEqual({ moved: 0, orphans: 1 });
  expect(await rows("select hash from basic_auth_passwords where person_id = 1")).toEqual([
    { hash: "new" },
  ]);

  // A person who goes takes their password with them, the copy of version 1 included.
  await pool.query("delete from clients where id = 2");
  expect(await rows("select hash from basic_auth_passwords")).toEqual([{ hash: "new" }]);
  expect(await rows("select email from basic_auth_users where email = 'bob@x.io'")).toEqual([]);
});
