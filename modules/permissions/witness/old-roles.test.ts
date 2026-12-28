import { drizzleStore } from "@repo/neithly-com--permissions/src/drizzle-store";
import { sql } from "drizzle-orm";
// Run by scripts/witness-people.sh in the `packages/db` of the witness project, on a real PostgreSQL,
// where the people are the table `clients` and `auth_users` still holds the old `role` column
// (ADR 0092, ADR 0100): the one place where data could be lost.
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, expect, it, vi } from "vitest";

const pool = new pg.Pool({ connectionString: process.env["DATABASE_URL"], max: 2 });
const db = drizzle({ client: pool });
afterAll(() => pool.end());

const rolesOf = async () =>
  Object.fromEntries(
    (
      await pool.query("select user_id, role_id from permissions_user_roles order by user_id")
    ).rows.map((row: { user_id: number; role_id: string }) => [String(row.user_id), row.role_id]),
  );

it("copies the old roles of people who have a row, says the others, and loses nothing", async () => {
  await pool.query("create table auth_users (id text primary key, role text)");
  await pool.query(
    "insert into clients (id, first_name) values (1, 'Ada'), (2, 'Bob'), (3, 'Cat')",
  );
  // 99 has no row in `clients`; 3 has a role the file no longer has.
  await pool.query(
    "insert into auth_users (id, role) values ('1', 'Manager'), ('2', 'Seller'), ('3', 'Wizard'), ('99', 'Seller')",
  );
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  const ids: Record<string, string> = { Manager: "r_manager", Seller: "r_seller" };
  await drizzleStore(db as never).copyOldRolesOnce((name) => ids[name]);
  expect(await rolesOf()).toEqual({ "1": "r_manager", "2": "r_seller", "3": "unknown:Wizard" });
  const lines = said.mock.calls.map((call) => String(call[0]));
  expect(lines.some((line) => /1 old role\(s\) belong to people with no row/.test(line))).toBe(
    true,
  );
  expect(lines.some((line) => /old role Wizard/.test(line))).toBe(true);
  // Nothing is lost: the old column is untouched, so the role of 99 can still be read and given by hand.
  const old = await db.execute(sql`select id, role from auth_users order by id`);
  expect((Array.isArray(old) ? old : old.rows).length).toBe(4);
  // Once only: a role taken away later never comes back at the next start.
  await pool.query("delete from permissions_user_roles where user_id = 1");
  await drizzleStore(db as never).copyOldRolesOnce((name) => ids[name]);
  expect(await rolesOf()).toEqual({ "2": "r_seller", "3": "unknown:Wizard" });
  said.mockRestore();
});
