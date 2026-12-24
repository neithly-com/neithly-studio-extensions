import assert from "node:assert/strict";
import { test } from "node:test";

import { decide } from "./decide.ts";
import { activeProfiles, catalogueOf, profileGrants, readProfiles } from "./profiles-file.ts";

const valid = {
  version: 1,
  profiles: {
    Seller: { autoGive: false, rights: { orders: ["read", "create"] } },
    Subscriber: { autoGive: true, rights: {} },
  },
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
    profiles: { Seller: { autoGive: "yes", rights: { orders: ["fly"] } }, "": {} },
  });
  assert.equal(result.ok, false);
  const errors = result.ok ? [] : result.errors.join("\n");
  assert.match(errors, /version must be 1/);
  assert.match(errors, /profiles\.Seller\.autoGive/);
  assert.match(errors, /profiles\.Seller\.rights\.orders/);
});

test("not an object is refused", () => {
  assert.equal(readProfiles(null).ok, false);
  assert.equal(readProfiles([]).ok, false);
});

test("the grants of the profiles a person holds feed the rule", () => {
  const file = fileOf(valid);
  assert.deepEqual(profileGrants(file, ["Seller", "Subscriber"], "orders", "create"), [true, false]);
  assert.equal(decide(undefined, profileGrants(file, ["Seller"], "orders", "create")), true);
  assert.equal(decide(undefined, profileGrants(file, ["Seller"], "orders", "delete")), false);
});

test("a profile removed from the file keeps its row but gives nothing", () => {
  const file = fileOf({ version: 1, profiles: { Subscriber: { autoGive: true, rights: {} } } });
  assert.deepEqual(activeProfiles(file, ["Seller", "Subscriber"]), ["Subscriber"]);
  assert.deepEqual(profileGrants(file, ["Seller"], "orders", "read"), []);
});

test("the catalogue knows autoGive and unknown profiles", async () => {
  const catalogue = catalogueOf(fileOf(valid));
  assert.deepEqual(await catalogue.find("Subscriber"), { autoGrant: true });
  assert.deepEqual(await catalogue.find("Seller"), { autoGrant: false });
  assert.equal(await catalogue.find("Ghost"), null);
});
