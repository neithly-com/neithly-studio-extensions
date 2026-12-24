import assert from "node:assert/strict";
import { test } from "node:test";

import { buildPaths, checkMove, MAX_DEPTH, type Parents } from "./groups.ts";

/** Direction, North, Lille and Paris below North, Sales below Lille. */
const tree = (): Parents =>
  new Map([
    ["dir", null],
    ["north", "dir"],
    ["lille", "north"],
    ["paris", "north"],
    ["sales", "lille"],
  ]);
const pairs = (parents: Parents) =>
  buildPaths(parents)
    .map((path) => `${path.ancestorId}>${path.groupId}:${path.depth}`)
    .sort();

test("each group is its own ancestor at 0, and every ancestor has its distance", () => {
  assert.deepEqual(pairs(tree()), [
    "dir>dir:0", "dir>lille:2", "dir>north:1", "dir>paris:2", "dir>sales:3",
    "lille>lille:0", "lille>sales:1",
    "north>lille:1", "north>north:0", "north>paris:1", "north>sales:2",
    "paris>paris:0",
    "sales>sales:0",
  ]);
});

test("a cycle already in the data is cut at the first return and the build ends", () => {
  const cycle: Parents = new Map([["a", "b"], ["b", "c"], ["c", "a"]]);
  const built = buildPaths(cycle);
  // Each group appears once as its own ancestor, and no pair twice.
  assert.equal(new Set(built.map((p) => `${p.ancestorId}>${p.groupId}`)).size, built.length);
  assert.ok(built.filter((p) => p.depth === 0).length === 3);
});

test("a parent that does not exist ends the chain instead of breaking it", () => {
  assert.deepEqual(pairs(new Map([["a", "ghost"]])), ["a>a:0"]);
});

test("a group under itself or under its own descendant is refused as a cycle", () => {
  assert.equal(checkMove(tree(), "north", "north"), "cycle");
  assert.equal(checkMove(tree(), "dir", "sales"), "cycle");
  assert.equal(checkMove(tree(), "north", "lille"), "cycle");
});

test("a move that keeps the tree within the depth is allowed, even to become a root", () => {
  assert.equal(checkMove(tree(), "sales", "paris"), null);
  assert.equal(checkMove(tree(), "lille", null), null);
});

test("a move that makes the tree taller than the limit is refused", () => {
  const tall = tree();
  assert.equal(MAX_DEPTH, 3);
  // sales is at distance 3 from dir: a child of sales would be 4.
  tall.set("extra", null);
  assert.equal(checkMove(tall, "extra", "sales"), "too-deep");
  // Moving north (with lille and sales below) under a new root deepens the whole branch.
  tall.set("holding", null);
  assert.equal(checkMove(tall, "dir", "holding"), "too-deep");
});

test("unknown groups are refused", () => {
  assert.equal(checkMove(tree(), "ghost", null), "unknown-group");
  assert.equal(checkMove(tree(), "sales", "ghost"), "unknown-parent");
});
