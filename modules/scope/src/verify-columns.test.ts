import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const { judgeColumns, verifyColumns, withoutColumns } = await import("./verify-columns.ts");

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
