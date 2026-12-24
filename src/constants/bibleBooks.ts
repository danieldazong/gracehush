// The 66 books of the Berean Standard Bible for the Bible tab's picker (prompt 43) and its search (prompt 53): the USFM id, the
// name shown, the number of chapters, the testament and the other spellings the server accepts ("jn", "1 cor"), in the Bible's
// order. Written by `node supabase/tests/bible-books/run.cjs --write` from the server's list
// (supabase/functions/_shared/bible/books.ts), which the same script checks it against: change the server's list and write this
// one again, never by hand. Names and numbers only: every word of scripture comes from the server.

export type BibleTestament = "old" | "new";

export type BibleBookInfo = {
  id: string;
  name: string;
  chapters: number;
  testament: BibleTestament;
  aliases: readonly string[];
};

export const BIBLE_BOOKS: readonly BibleBookInfo[] = [
  { id: "GEN", name: "Genesis", chapters: 50, testament: "old", aliases: ["gen", "genesis", "ge", "gn"] },
  { id: "EXO", name: "Exodus", chapters: 40, testament: "old", aliases: ["exo", "exodus", "ex", "exod"] },
  { id: "LEV", name: "Leviticus", chapters: 27, testament: "old", aliases: ["lev", "leviticus", "le", "lv"] },
  { id: "NUM", name: "Numbers", chapters: 36, testament: "old", aliases: ["num", "numbers", "nu", "nm", "nb"] },
  { id: "DEU", name: "Deuteronomy", chapters: 34, testament: "old", aliases: ["deu", "deuteronomy", "deut", "dt", "de"] },
  { id: "JOS", name: "Joshua", chapters: 24, testament: "old", aliases: ["jos", "joshua", "josh", "jsh"] },
  { id: "JDG", name: "Judges", chapters: 21, testament: "old", aliases: ["jdg", "judges", "judg", "jg"] },
  { id: "RUT", name: "Ruth", chapters: 4, testament: "old", aliases: ["rut", "ruth", "ru", "rth"] },
  { id: "1SA", name: "1 Samuel", chapters: 31, testament: "old", aliases: ["1 sa", "1 samuel", "1 sam", "1 sm"] },
  { id: "2SA", name: "2 Samuel", chapters: 24, testament: "old", aliases: ["2 sa", "2 samuel", "2 sam", "2 sm"] },
  { id: "1KI", name: "1 Kings", chapters: 22, testament: "old", aliases: ["1 ki", "1 kings", "1 kgs", "1 kin"] },
  { id: "2KI", name: "2 Kings", chapters: 25, testament: "old", aliases: ["2 ki", "2 kings", "2 kgs", "2 kin"] },
  { id: "1CH", name: "1 Chronicles", chapters: 29, testament: "old", aliases: ["1 ch", "1 chronicles", "1 chr", "1 chron"] },
  { id: "2CH", name: "2 Chronicles", chapters: 36, testament: "old", aliases: ["2 ch", "2 chronicles", "2 chr", "2 chron"] },
  { id: "EZR", name: "Ezra", chapters: 10, testament: "old", aliases: ["ezr", "ezra"] },
  { id: "NEH", name: "Nehemiah", chapters: 13, testament: "old", aliases: ["neh", "nehemiah", "ne"] },
  { id: "EST", name: "Esther", chapters: 10, testament: "old", aliases: ["est", "esther", "esth"] },
  { id: "JOB", name: "Job", chapters: 42, testament: "old", aliases: ["job", "jb"] },
  { id: "PSA", name: "Psalms", chapters: 150, testament: "old", aliases: ["psa", "psalms", "ps", "psalm", "pss", "psm"] },
  { id: "PRO", name: "Proverbs", chapters: 31, testament: "old", aliases: ["pro", "proverbs", "prov", "prv", "pr"] },
  { id: "ECC", name: "Ecclesiastes", chapters: 12, testament: "old", aliases: ["ecc", "ecclesiastes", "eccl", "eccles", "qoh", "qoheleth"] },
  { id: "SNG", name: "Song of Solomon", chapters: 8, testament: "old", aliases: ["sng", "song of solomon", "song", "song of songs", "sos", "ss", "cant", "canticles", "canticle of canticles"] },
  { id: "ISA", name: "Isaiah", chapters: 66, testament: "old", aliases: ["isa", "isaiah", "is"] },
  { id: "JER", name: "Jeremiah", chapters: 52, testament: "old", aliases: ["jer", "jeremiah", "je"] },
  { id: "LAM", name: "Lamentations", chapters: 5, testament: "old", aliases: ["lam", "lamentations", "la"] },
  { id: "EZK", name: "Ezekiel", chapters: 48, testament: "old", aliases: ["ezk", "ezekiel", "eze", "ezek"] },
  { id: "DAN", name: "Daniel", chapters: 12, testament: "old", aliases: ["dan", "daniel", "da", "dn"] },
  { id: "HOS", name: "Hosea", chapters: 14, testament: "old", aliases: ["hos", "hosea", "ho"] },
  { id: "JOL", name: "Joel", chapters: 3, testament: "old", aliases: ["jol", "joel", "joe", "jl"] },
  { id: "AMO", name: "Amos", chapters: 9, testament: "old", aliases: ["amo", "amos", "am"] },
  { id: "OBA", name: "Obadiah", chapters: 1, testament: "old", aliases: ["oba", "obadiah", "obad", "ob"] },
  { id: "JON", name: "Jonah", chapters: 4, testament: "old", aliases: ["jon", "jonah", "jnh"] },
  { id: "MIC", name: "Micah", chapters: 7, testament: "old", aliases: ["mic", "micah", "mc"] },
  { id: "NAM", name: "Nahum", chapters: 3, testament: "old", aliases: ["nam", "nahum", "nah", "na"] },
  { id: "HAB", name: "Habakkuk", chapters: 3, testament: "old", aliases: ["hab", "habakkuk", "hb"] },
  { id: "ZEP", name: "Zephaniah", chapters: 3, testament: "old", aliases: ["zep", "zephaniah", "zeph", "zp"] },
  { id: "HAG", name: "Haggai", chapters: 2, testament: "old", aliases: ["hag", "haggai", "hg"] },
  { id: "ZEC", name: "Zechariah", chapters: 14, testament: "old", aliases: ["zec", "zechariah", "zech", "zc"] },
  { id: "MAL", name: "Malachi", chapters: 4, testament: "old", aliases: ["mal", "malachi", "ml"] },
  { id: "MAT", name: "Matthew", chapters: 28, testament: "new", aliases: ["mat", "matthew", "matt", "mt"] },
  { id: "MRK", name: "Mark", chapters: 16, testament: "new", aliases: ["mrk", "mark", "mar", "mk", "mr"] },
  { id: "LUK", name: "Luke", chapters: 24, testament: "new", aliases: ["luk", "luke", "lk"] },
  { id: "JHN", name: "John", chapters: 21, testament: "new", aliases: ["jhn", "john", "jn"] },
  { id: "ACT", name: "Acts", chapters: 28, testament: "new", aliases: ["act", "acts", "ac"] },
  { id: "ROM", name: "Romans", chapters: 16, testament: "new", aliases: ["rom", "romans", "ro", "rm"] },
  { id: "1CO", name: "1 Corinthians", chapters: 16, testament: "new", aliases: ["1 co", "1 corinthians", "1 cor"] },
  { id: "2CO", name: "2 Corinthians", chapters: 13, testament: "new", aliases: ["2 co", "2 corinthians", "2 cor"] },
  { id: "GAL", name: "Galatians", chapters: 6, testament: "new", aliases: ["gal", "galatians", "ga"] },
  { id: "EPH", name: "Ephesians", chapters: 6, testament: "new", aliases: ["eph", "ephesians", "ephes"] },
  { id: "PHP", name: "Philippians", chapters: 4, testament: "new", aliases: ["php", "philippians", "phil"] },
  { id: "COL", name: "Colossians", chapters: 4, testament: "new", aliases: ["col", "colossians"] },
  { id: "1TH", name: "1 Thessalonians", chapters: 5, testament: "new", aliases: ["1 th", "1 thessalonians", "1 thes", "1 thess"] },
  { id: "2TH", name: "2 Thessalonians", chapters: 3, testament: "new", aliases: ["2 th", "2 thessalonians", "2 thes", "2 thess"] },
  { id: "1TI", name: "1 Timothy", chapters: 6, testament: "new", aliases: ["1 ti", "1 timothy", "1 tim", "1 tm"] },
  { id: "2TI", name: "2 Timothy", chapters: 4, testament: "new", aliases: ["2 ti", "2 timothy", "2 tim", "2 tm"] },
  { id: "TIT", name: "Titus", chapters: 3, testament: "new", aliases: ["tit", "titus"] },
  { id: "PHM", name: "Philemon", chapters: 1, testament: "new", aliases: ["phm", "philemon", "phlm", "philem"] },
  { id: "HEB", name: "Hebrews", chapters: 13, testament: "new", aliases: ["heb", "hebrews"] },
  { id: "JAS", name: "James", chapters: 5, testament: "new", aliases: ["jas", "james", "jm"] },
  { id: "1PE", name: "1 Peter", chapters: 5, testament: "new", aliases: ["1 pe", "1 peter", "1 pet", "1 pt"] },
  { id: "2PE", name: "2 Peter", chapters: 3, testament: "new", aliases: ["2 pe", "2 peter", "2 pet", "2 pt"] },
  { id: "1JN", name: "1 John", chapters: 5, testament: "new", aliases: ["1 jn", "1 john", "1 jhn"] },
  { id: "2JN", name: "2 John", chapters: 1, testament: "new", aliases: ["2 jn", "2 john", "2 jhn"] },
  { id: "3JN", name: "3 John", chapters: 1, testament: "new", aliases: ["3 jn", "3 john", "3 jhn"] },
  { id: "JUD", name: "Jude", chapters: 1, testament: "new", aliases: ["jud", "jude"] },
  { id: "REV", name: "Revelation", chapters: 22, testament: "new", aliases: ["rev", "revelation", "revelations"] },
];
