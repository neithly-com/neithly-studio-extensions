import assert from "node:assert/strict";
import { test } from "node:test";

import { addressOf, checkedSettings, contentTypeOf, errorCodeOf, isFilePath } from "./address.ts";

const settings = {
  bucket: "shop",
  region: "eu-west-3",
  endpoint: "",
  accessKeyId: "key",
  secretAccessKey: "secret",
};

test("asks AWS by the bucket in the host, and a bucket with dots by its path", () => {
  assert.equal(addressOf("a/b.txt", settings), "https://shop.s3.eu-west-3.amazonaws.com/a/b.txt");
  assert.equal(
    addressOf("a.txt", { ...settings, bucket: "shop.example" }),
    "https://s3.eu-west-3.amazonaws.com/shop.example/a.txt",
  );
});

test("asks another service by the bucket in the path", () => {
  assert.equal(
    addressOf("a.txt", { ...settings, endpoint: "http://localhost:9000/" }),
    "http://localhost:9000/shop/a.txt",
  );
});

test("keeps what would cut an address inside the name of the file", () => {
  assert.equal(
    addressOf("é t/a?b#c+d.txt", settings),
    "https://shop.s3.eu-west-3.amazonaws.com/%C3%A9%20t/a%3Fb%23c%2Bd.txt",
  );
});

test("refuses a path that would name another file than the one typed", () => {
  assert.equal(isFilePath("receipts/42.pdf"), true);
  for (const path of ["", "../other", "a/../../b", "/a", "a//b", "a\\b", "a\nb"]) {
    assert.equal(isFilePath(path), false, path);
  }
});

test("never tells a browser to show a page from the bucket", () => {
  assert.equal(contentTypeOf("a/Invoice.PDF"), "application/pdf");
  assert.equal(contentTypeOf("page.html"), "application/octet-stream");
  assert.equal(contentTypeOf("drawing.svg"), "application/octet-stream");
});

test("reads the code of an error, and nothing else of it", () => {
  const body =
    "<Error><Code>SignatureDoesNotMatch</Code><AWSAccessKeyId>k</AWSAccessKeyId></Error>";
  assert.equal(errorCodeOf(body), "SignatureDoesNotMatch");
  assert.equal(errorCodeOf("<html>502</html>"), undefined);
});

test("refuses settings a request cannot be made of, without saying their value", () => {
  assert.deepEqual(checkedSettings(settings), settings);
  for (const wrong of [
    { endpoint: "localhost:9000" },
    { endpoint: "http://name:hidden@localhost:9000" },
    { accessKeyId: "hidden\n" },
    { secretAccessKey: "hid den" },
    { region: "hidden region" },
  ]) {
    assert.throws(
      () => checkedSettings({ ...settings, ...wrong }),
      (error: Error) => error.message.startsWith("S3_") && !error.message.includes("hid"),
    );
  }
});

test("a space typed around the address of the service is left out", () => {
  const checked = checkedSettings({ ...settings, endpoint: " https://s3.example.com " });
  assert.equal(addressOf("a.txt", checked), "https://s3.example.com/shop/a.txt");
});
