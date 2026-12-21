import { test } from "node:test";
import assert from "node:assert/strict";
import { jsonObject, profileOf, profileString, themeOf, logoDataUrl, maxLogoBytes } from "../src/lib/school-settings.ts";

test("school settings safely read legacy and new JSON", () => {
  assert.deepEqual(jsonObject(null), {});
  assert.deepEqual(jsonObject([]), {});
  assert.deepEqual(profileOf({ terms: 3 }), {});
  const profile = profileOf({ schoolProfile: { address: "123 Main Street", enabled: true } });
  assert.equal(profileString(profile, "address"), "123 Main Street");
  assert.equal(profileString(profile, "enabled", "default"), "default");
});

test("theme defaults to classic for legacy or invalid settings", () => {
  assert.equal(themeOf(null), "classic");
  assert.equal(themeOf({ theme: "unexpected" }), "classic");
  assert.equal(themeOf({ theme: "classic" }), "classic");
  assert.equal(themeOf({ theme: "purple" }), "purple");
});

test("logo uploads accept supported signatures and enforce the size limit", () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  assert.match(logoDataUrl(png), /^data:image\/png;base64,/);
  assert.match(logoDataUrl(Buffer.from([255, 216, 255, 0])), /^data:image\/jpeg;base64,/);
  assert.match(logoDataUrl(Buffer.from("GIF89a")), /^data:image\/gif;base64,/);
  assert.throws(() => logoDataUrl(Buffer.from("<svg></svg>")), /PNG, JPEG or GIF/);
  assert.throws(() => logoDataUrl(Buffer.alloc(maxLogoBytes + 1)), /200 KB/);
});
