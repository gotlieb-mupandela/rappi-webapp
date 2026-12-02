import assert from "node:assert/strict";
import test from "node:test";
import {
  CREATOR_COOKIE,
  creatorCommission,
  creatorLink,
  creatorSlugFromCookieHeader,
  isBotUserAgent,
  isCreatorSlug,
  normalizeCreatorSlug,
} from "../lib/creators";

test("creator slugs match the database rule", () => {
  for (const ok of ["flo", "f", "flo-2", "the-coach-na", "a".repeat(30)]) assert.equal(isCreatorSlug(ok), true, ok);
  for (const bad of ["", "-flo", "flo-", "fl o", "flo!", "Flo", "a".repeat(31), "flo/x"]) assert.equal(isCreatorSlug(bad), false, bad);
  assert.equal(normalizeCreatorSlug("  FLO "), "flo");
});

test("reads the creator cookie", () => {
  assert.equal(creatorSlugFromCookieHeader(`a=1; ${CREATOR_COOKIE}=flo; b=2`), "flo");
  assert.equal(creatorSlugFromCookieHeader(`${CREATOR_COOKIE}=FLO`), "flo");
  assert.equal(creatorSlugFromCookieHeader(`${CREATOR_COOKIE}=bad%20slug`), null);
  assert.equal(creatorSlugFromCookieHeader(`${CREATOR_COOKIE}=%E0%A4%A`), null);
  assert.equal(creatorSlugFromCookieHeader(`x${CREATOR_COOKIE}=flo`), null);
  assert.equal(creatorSlugFromCookieHeader(""), null);
  assert.equal(creatorSlugFromCookieHeader(null), null);
});

test("link previews and crawlers are not clicks", () => {
  assert.equal(isBotUserAgent("WhatsApp/2.23.20.0 A"), true);
  assert.equal(isBotUserAgent("facebookexternalhit/1.1"), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
  assert.equal(isBotUserAgent(""), true);
  assert.equal(
    isBotUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0"),
    false,
  );
  assert.equal(isBotUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"), false);
});

test("link and commission", () => {
  assert.equal(creatorLink("https://www.rappisportshub.com/", "flo"), "https://www.rappisportshub.com/r/flo");
  assert.equal(creatorCommission(900, 5), 45);
  assert.equal(creatorCommission(-10, 5), 0);
});
