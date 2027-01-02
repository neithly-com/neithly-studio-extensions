import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const { codeColumns, judgeColumns, verifyColumns, withoutColumns } =
  await import("./verify-columns.ts");

const settings = {
  version: 1 as const,
  tables: {
    orders: { ownerColumn: "owner_id", groupColumn: "team_id" },
    notes: { ownerColumn: "owner_id", groupColumn: null },
  },
  rules: {
    orders: { r_a: { row: "own", read: "group" } },
    notes: { r_a: { row: "own" } },
  },
  profileRules: {},
};
const fact = (table: string, column: string, type: string) => ({ table, column, type });
const ids = { owner: "uuid", group: "int4" };

test("columns that are there with the type of the id raise nothing", () => {
  const facts = [
    fact("orders", "owner_id", "uuid"),
    fact("orders", "team_id", "int8"),
    fact("notes", "owner_id", "uuid"),
  ];
  assert.deepEqual(judgeColumns(settings, facts, ids), []);
});

test("a column that is missing is named with its table and what to do", () => {
  const facts = [fact("orders", "owner_id", "uuid"), fact("notes", "owner_id", "uuid")];
  const problems = judgeColumns(settings, facts, ids);
  assert.equal(problems.length, 1);
  assert.deepEqual(
    [problems[0]!.table, problems[0]!.column, problems[0]!.kind],
    ["orders", "team_id", "group"],
  );
  assert.match(problems[0]!.message, /orders has no column "team_id"/);
  assert.match(problems[0]!.message, /Scope tab/);
});

test("a column of another type than the id is refused, and text or numbers of any size fit their kind", () => {
  const facts = [
    fact("orders", "owner_id", "text"),
    fact("orders", "team_id", "text"),
    fact("notes", "owner_id", "uuid"),
  ];
  const problems = judgeColumns(settings, facts, ids);
  assert.deepEqual(
    problems.map((one) => `${one.table}.${one.column}`),
    ["orders.owner_id", "orders.team_id"],
  );
  assert.match(problems[0]!.message, /is text but the id of a person is uuid/);
  assert.deepEqual(
    judgeColumns(
      settings,
      [
        fact("orders", "owner_id", "varchar"),
        fact("orders", "team_id", "int2"),
        fact("notes", "owner_id", "text"),
      ],
      { owner: "text", group: "int8" },
    ),
    [],
  );
});

test("a column that failed is taken out, the others stay: the rule that needs it gives no row", () => {
  const problems = judgeColumns(
    settings,
    [fact("orders", "owner_id", "uuid"), fact("notes", "owner_id", "uuid")],
    ids,
  );
  assert.deepEqual(withoutColumns(settings, problems).tables, {
    orders: { ownerColumn: "owner_id", groupColumn: null },
    notes: { ownerColumn: "owner_id", groupColumn: null },
  });
});

test("when the database cannot answer, every column is taken out and the call says it did not answer", async () => {
  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (message: string) => warned.push(message);
  try {
    const db = {
      execute: async () => {
        throw new Error("connection refused");
      },
    };
    const result = await verifyColumns(db as never, settings, {
      owner: { table: "people", column: "id" },
      group: { table: "teams", column: "id" },
    });
    assert.equal(result.answered, false);
    assert.deepEqual(result.settings.tables.orders, { ownerColumn: null, groupColumn: null });
    assert.deepEqual(result.settings.tables.notes, { ownerColumn: null, groupColumn: null });
    assert.match(warned[0]!, /connection refused/);
  } finally {
    console.warn = warn;
  }
});

test("a column that no rule of the table uses is not asked for: no warning", () => {
  const unused = {
    ...settings,
    rules: { orders: { r_a: { row: "all" } }, notes: { r_a: { read: "own" } } },
  };
  // orders uses no column at all; notes uses the owner column only.
  const problems = judgeColumns(unused, [fact("notes", "owner_id", "uuid")], ids);
  assert.deepEqual(problems, []);
  assert.deepEqual(
    judgeColumns(unused, [], ids).map((one) => `${one.table}.${one.column}`),
    ["notes.owner_id"],
  );
});

/** A database that answers the columns of the tables, then those of the ids, as `verifyColumns` asks. */
function columnsDatabase(columns: [string, string, string][]) {
  let queries = 0;
  const answers = [
    columns.map(([table_name, column_name, udt_name]) => ({ table_name, column_name, udt_name })),
    [{ table_name: "people", column_name: "id", udt_name: "uuid" }],
  ];
  return { db: { execute: async () => answers[queries++ % 2] } as never, queries: () => queries };
}
const idColumns = {
  owner: { table: "people", column: "id" },
  group: { table: "groups", column: "id" },
};
const bare = {
  version: 1 as const,
  ownerColumn: "owner_id",
  groupColumn: "team_id",
  tables: {},
  rules: {},
  profileRules: {},
};

test("a code on a table with no rule whose column is missing closes, and says so once", async () => {
  const { db, queries } = columnsDatabase([["invoices", "id", "uuid"]]);
  const said: string[] = [];
  const settingsFor = codeColumns(
    db,
    () => bare,
    idColumns,
    (message) => said.push(message),
  );
  const read = await settingsFor("invoices", "own");
  assert.deepEqual(read.tables.invoices, { ownerColumn: null, groupColumn: "team_id" });
  await settingsFor("invoices", "own");
  assert.equal(queries(), 2);
  assert.equal(said.length, 1);
  assert.match(said[0]!, /invoices has no column "owner_id"/);
});

test("a code on a table that has the column keeps it, and a code that reads no column asks nothing", async () => {
  const { db, queries } = columnsDatabase([["invoices", "owner_id", "uuid"]]);
  const said: string[] = [];
  const settingsFor = codeColumns(
    db,
    () => bare,
    idColumns,
    (message) => said.push(message),
  );
  assert.equal(await settingsFor("invoices", "all"), bare);
  assert.equal(await settingsFor("invoices", "nonsense"), bare);
  assert.equal(queries(), 0);
  assert.deepEqual((await settingsFor("invoices", "own")).tables.invoices, {
    ownerColumn: "owner_id",
    groupColumn: "team_id",
  });
  assert.deepEqual(said, []);
});

test("a first read that failed does not stay: the named columns are verified once the database is back", async () => {
  const { db } = columnsDatabase([["invoices", "owner_id", "uuid"]]);
  const answer = (db as { execute: () => Promise<unknown> }).execute;
  let down = true;
  const flaky = {
    execute: async () => {
      if (down) throw new Error("connection refused");
      return answer();
    },
  };
  const named = { ...bare, tables: { invoices: { ownerColumn: "owner_id", groupColumn: null } } };
  const warn = console.warn;
  console.warn = () => {};
  try {
    const settingsFor = codeColumns(
      flaky as never,
      () => named,
      idColumns,
      () => {},
    );
    assert.equal((await settingsFor("invoices", "own")).tables.invoices!.ownerColumn, null);
    down = false;
    assert.equal((await settingsFor("invoices", "own")).tables.invoices!.ownerColumn, "owner_id");
  } finally {
    console.warn = warn;
  }
});
