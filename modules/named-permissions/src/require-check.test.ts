import assert from "node:assert/strict";
import { test } from "node:test";

import "../../../scripts/provider-stubs.ts";

const { refusalOf } = await import("./require-check.ts");

const service = (held: string[]) => ({ can: async (name: string) => held.includes(name) });
const ada = { id: "ada" };

test("a route is let in when the person holds the permission, or any of several", async () => {
  assert.equal(await refusalOf(service(["orders.cancel"]), ["orders.cancel"], ada), undefined);
  assert.equal(await refusalOf(service(["b.y"]), ["a.x", "b.y"], ada), undefined);
});

test("without the permission, the route refuses with 403", async () => {
  assert.equal(await refusalOf(service([]), ["orders.cancel"], ada), 403);
});

test("without a caller the route answers 401", async () => {
  assert.equal(await refusalOf(service(["orders.cancel"]), ["orders.cancel"], undefined), 401);
});

test("without the extension's service, everyone is refused", async () => {
  assert.equal(await refusalOf(undefined, ["orders.cancel"], ada), 403);
});

test("a route marked with no name refuses everyone", async () => {
  assert.equal(await refusalOf(service(["orders.cancel"]), [], ada), 403);
});

test("a failure to read the rules is an error, and lets nothing in", async () => {
  const broken = {
    can: async () => {
      throw new Error("db down");
    },
  };
  await assert.rejects(refusalOf(broken, ["orders.cancel"], ada), /db down/);
});
