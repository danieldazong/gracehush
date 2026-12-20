import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import { INVITE_ALPHABET, INVITE_LENGTH } from "./constants.ts";
import { makeInviteCode, normalizeCode } from "./code.ts";
import { hasLink } from "./links.ts";

// Reading groups (prompt 47): the links rule of a post (Decision 7) and the invitation code (Decision 5).

Deno.test("links: a web address in any of its shapes is a link", () => {
  for (
    const text of [
      "see https://example.org/page",
      "HTTP://EXAMPLE.ORG",
      "go to www.example",
      "WWW.example",
      "find it on example.com",
      "my-site.net is lovely",
      "visit shop.example.io/x",
      "email me at someone@example.com",
      "example.com",
    ]
  ) {
    assert(hasLink(text), text);
  }
});

Deno.test("links: words, verses, abbreviations and a dot between sentences are not links", () => {
  for (
    const text of [
      "Genesis 24 reminded me that God guides ordinary errands.",
      "Read Ps. 23 and John 3:16 today.",
      "Gen.1:1 and Rom.8:28 were the verses, e.g. the first and the last.",
      "We meet at 7 p.m. on Sunday, i.e. after church.",
      "I was so tired...really tired.",
      "Amen.Thank you all for praying.",
      "Day 3. Genesis 4-6.",
      "The flood.",
      "",
    ]
  ) {
    assert(!hasLink(text), text);
  }
});

Deno.test("code: eight characters of the alphabet, with no 0, O, 1, I or L", () => {
  assertEquals(INVITE_LENGTH, 8);
  for (const confusing of ["0", "O", "1", "I", "L"]) assert(!INVITE_ALPHABET.includes(confusing), confusing);
  assertEquals(new Set(INVITE_ALPHABET).size, INVITE_ALPHABET.length);
  const codes = new Set<string>();
  for (let n = 0; n < 200; n += 1) {
    const code = makeInviteCode();
    assertEquals(code.length, 8);
    assert([...code].every((char) => INVITE_ALPHABET.includes(char)), code);
    codes.add(code);
  }
  assert(codes.size > 195, "the codes are random");
});

Deno.test("code: a byte the alphabet cannot take evenly is drawn again, so no character is more likely", () => {
  // 248 = 31 × 8: bytes 248 to 255 would favour the first eight characters, so they are thrown away.
  const bytes = [255, 250, 248, 0, 30, 31, 247, 249, 1, 2, 3, 4, 5];
  let at = 0;
  const code = makeInviteCode((buffer) => {
    for (let index = 0; index < buffer.length; index += 1) buffer[index] = bytes[at++ % bytes.length];
    return buffer;
  });
  const expected = [0, 30, 31, 247, 1, 2, 3, 4].map((byte) => INVITE_ALPHABET[byte % INVITE_ALPHABET.length]).join("");
  assertEquals(code, expected);
});

Deno.test("code: a typed code is trimmed and upper-cased; anything else is not a code", () => {
  assertEquals(normalizeCode(" abcd2345 "), "ABCD2345");
  assertEquals(normalizeCode("WXYZ9876"), "WXYZ9876");
  for (const bad of ["ABCD234", "ABCD23456", "ABCD234O", "ABCD2341", "ABCDI234", "abcd-234", "", 12345678, null]) {
    assertEquals(normalizeCode(bad), null, String(bad));
  }
});
