import assert from "node:assert/strict";
import { test } from "node:test";

import { decide } from "./decide.ts";
import { activeProfiles, catalogueOf, profileGrants, readProfiles } from "./profiles-file.ts";

const valid = {
  version: 1,
  profiles: [
    { id: "p_seller", name: "Seller", autoGive: false, rights: { orders: ["read", "create"] } },
    { id: "p_sub", name: "Subscriber", autoGive: true, rights: {} },
  ],
};

function fileOf(document: unknown) {
  const result = readProfiles(document);
  assert.ok(result.ok, result.ok ? "" : result.errors.join("; "));
  return result.file;
}

test("a valid file is read", () => {
  assert.equal(readProfiles(valid).ok, true);
});

test("an invalid file is refused whole, with the path of each problem", () => {
  const result = readProfiles({
    version: 2,
    profiles: [
      { id: "p_a", name: "Seller", autoGive: "yes", rights: { orders: ["fly"] } },
      { id: "p_a", name: "Seller", autoGive: false, rights: {} },
    ],
  });
  assert.equal(result.ok, false);
  const errors = result.ok ? "" : result.errors.join("\n");
  assert.match(errors, /version must be 1/);
  assert.match(errors, /profiles\.0\.autoGive/);
  assert.match(errors, /profiles\.0\.rights\.orders/);
  assert.match(errors, /profiles\.1\.id p_a is used twice/);
  assert.match(errors, /profiles\.1\.name Seller is used twice/);
});

test("not an object is refused", () => {
  assert.equal(readProfiles(null).ok, false);
  assert.equal(readProfiles([]).ok, false);
});

test("the grants of the profiles a person holds feed the rule", () => {
  const file = fileOf(valid);
  assert.deepEqual(profileGrants(file, ["p_seller", "p_sub"], "orders", "create"), [true, false]);
  assert.equal(decide(undefined, profileGrants(file, ["p_seller"], "orders", "create")), true);
  assert.equal(decide(undefined, profileGrants(file, ["p_seller"], "orders", "delete")), false);
});

test("a profile removed from the file keeps its row but gives nothing", () => {
  const file = fileOf({ version: 1, profiles: [{ id: "p_sub", name: "Subscriber", autoGive: true, rights: {} }] });
  assert.deepEqual(activeProfiles(file, ["p_seller", "p_sub"]).map((p) => p.name), ["Subscriber"]);
  assert.deepEqual(profileGrants(file, ["p_seller"], "orders", "read"), []);
});

test("the catalogue knows the id, autoGive and unknown profiles", async () => {
  const catalogue = catalogueOf(fileOf(valid));
  assert.deepEqual(await catalogue.find("Subscriber"), { id: "p_sub", autoGrant: true });
  assert.deepEqual(await catalogue.find("Seller"), { id: "p_seller", autoGrant: false });
  assert.equal(await catalogue.find("Ghost"), null);
});
