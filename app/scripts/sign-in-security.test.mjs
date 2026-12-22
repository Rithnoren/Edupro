import { test } from "node:test";
import assert from "node:assert/strict";
import { createLoginLimiter } from "../src/lib/auth/login-limit.ts";
import { safeRedirectPath } from "../src/lib/auth/safe-redirect.ts";

const email = "someone@test.invalid";
const allowed = (limiter, address, count) =>
  Array.from({ length: count }, (_, i) => limiter.allow(address(i), email)).filter(Boolean).length;

test("one client gets five tries, and changing address cannot pass the account limit", () => {
  assert.equal(
    allowed(createLoginLimiter(), () => "10.0.0.1", 20),
    5,
  );
  assert.equal(
    allowed(createLoginLimiter(), (i) => `10.0.0.${i}`, 50),
    10,
  );
});

test("the limit resets after fifteen minutes or a successful sign-in", () => {
  let now = 0;
  const limiter = createLoginLimiter(() => now);
  assert.equal(
    allowed(limiter, () => "a", 6),
    5,
  );
  now = 15 * 60 * 1000 - 1;
  assert.equal(limiter.allow("a", email), false);
  now += 1;
  assert.equal(
    allowed(limiter, () => "a", 4),
    4,
  );
  limiter.clear("a", email);
  assert.equal(
    allowed(limiter, () => "a", 6),
    5,
  );
});

test("redirects stay on this site", () => {
  for (const next of ["/students", "/students?page=2#top", "/a%20b"]) assert.equal(safeRedirectPath(next), next);
  for (const next of [
    "",
    "students",
    "https://outside.invalid",
    "//outside.invalid",
    "/\\outside.invalid",
    "/\t/outside.invalid",
    "/.//outside.invalid",
    "/\\",
  ]) {
    assert.equal(safeRedirectPath(next), "/", JSON.stringify(next));
  }
});
