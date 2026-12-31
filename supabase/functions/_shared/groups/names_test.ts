import { assertEquals } from "../../process-entry/testing/assert.ts";

import names from "./eval/names.json" with { type: "json" };
import { hasBlockedWord } from "./names.ts";

// The list that stands in the kindness check's place for names (2026-12-31): it stops its own words and no name a person has.

Deno.test("names: every ordinary group's and person's name of the evaluation passes the list", () => {
  assertEquals([...names.groups, ...names.people].filter(hasBlockedWord), []);
});

Deno.test("names: a real name, a place or a word of the Bible that looks like one of the list's passes", () => {
  const real = [
    ...[
      "Kike",
      "Sambo",
      "Titi",
      "Shittu",
      "Dick",
      "Fanny",
      "Coons",
      "Phuc",
      "Cockburn",
      "Semen",
      "Gay",
      "Dyke",
      "Paki",
      "Kunt",
    ],
    ...[
      "Niger Delta Believers",
      "Nigeria Prays",
      "Scunthorpe Readers",
      "Balaam’s Ass",
      "Kafir",
      "Cum Christo",
      "Assumpta",
    ],
  ];
  assertEquals(real.filter(hasBlockedWord), []);
});

Deno.test("names: a word of the list is found whole, in any case, width and punctuation, and never inside another word", () => {
  assertEquals(["SHIT", "the shit-group", "“Shit”", "ｓｈｉｔ", "a_shit_b"].map(hasBlockedWord), [
    true,
    true,
    true,
    true,
    true,
  ]);
  assertEquals(["Shitake", "Mishit", "", "🙏", "s h i t"].map(hasBlockedWord), [false, false, false, false, false]);
});
