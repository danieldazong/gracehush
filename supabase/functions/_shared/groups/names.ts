// The words no name may hold (2026-12-31, the lead): a group's name, the name a person appears as in groups and the name friends
// see. A model used to judge names too, and it refused ordinary ones it did not know ("Lords People"), so none does any more: a
// name in any language is taken as it is typed, unless one of its words is a slur or a sexual word of this short list.
//
// A word is matched whole and exactly, never inside another one, and nothing is guessed from its spelling. A word that is also
// somebody's name, or stands in the Bible, is never added (Kike, Sambo and Titi are Nigerian names; Dick, Fanny, Coons and Phuc are
// names too): names_test.ts holds the list to them. Reports and the leader's tools are there for the rest.
const BLOCKED: ReadonlySet<string> = new Set([
  // Obscene and sexual words.
  "arsehole",
  "arseholes",
  "asshole",
  "assholes",
  "bitch",
  "bitches",
  "blowjob",
  "blowjobs",
  "bullshit",
  "cocksucker",
  "cocksuckers",
  "cunt",
  "cunts",
  "dickhead",
  "dildo",
  "dildos",
  "fuck",
  "fucked",
  "fucker",
  "fuckers",
  "fucking",
  "fucks",
  "handjob",
  "hentai",
  "milf",
  "milfs",
  "motherfucker",
  "motherfuckers",
  "motherfucking",
  "porn",
  "porno",
  "pussies",
  "pussy",
  "shit",
  "shitty",
  "slut",
  "sluts",
  "wanker",
  "wankers",
  // Slurs.
  "beaners",
  "faggot",
  "faggots",
  "gooks",
  "kaffir",
  "kaffirs",
  "nigga",
  "niggas",
  "nigger",
  "niggers",
  "raghead",
  "ragheads",
  "towelhead",
  "towelheads",
  "trannies",
  "tranny",
  "wetback",
  "wetbacks",
]);

export function hasBlockedWord(name: string): boolean {
  return name.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).some((word) => BLOCKED.has(word));
}
