import { assertEquals } from "../../process-entry/testing/assert.ts";
import {
  ENCOURAGEMENT_LINES,
  encouragementWords,
  friendAcceptedWords,
  friendRequestWords,
  isEncouragementLine,
  replyWords,
  requestWords,
  waitingWords,
  welcomeWords,
} from "./words.ts";

// The words of a notification (prompt 48, Decisions 3 and 8). The app's copy of the three lines is kept equal to these by
// supabase/tests/reading-groups/app.cjs.

Deno.test("words: a reply and an encouragement, as Decision 3 writes them", () => {
  assertEquals(replyWords("Dana R.", "Morning readers"), "Dana R. replied to your post in Morning readers.");
  assertEquals(
    encouragementWords("Dana R.", "keep_going"),
    "Dana R. sent you encouragement: Keep going. You’re doing well.",
  );
  assertEquals(encouragementWords("Dana R.", "praying"), "Dana R. sent you encouragement: Praying for you today.");
  assertEquals(
    encouragementWords("Dana R.", "together"),
    "Dana R. sent you encouragement: So glad we’re reading together.",
  );
});

Deno.test("words: the three lines by key, and nothing else is a line", () => {
  assertEquals(ENCOURAGEMENT_LINES, {
    keep_going: "Keep going. You’re doing well.",
    praying: "Praying for you today.",
    together: "So glad we’re reading together.",
  });
  for (const key of ["keep_going", "praying", "together"]) assertEquals(isEncouragementLine(key), true, key);
  for (const other of ["", "Keep going", "__proto__", "toString", "constructor", null, undefined, 1, {}]) {
    assertEquals(isEncouragementLine(other), false, String(other));
  }
});

Deno.test("words (prompt 50c): a post that waits, to the leader: the group alone, no name and no words", () => {
  assertEquals(waitingWords("Evening readers"), "A post is waiting for you in Evening readers.");
});

Deno.test("words (prompt 55): a person who asks and one who said yes, by the name friends see and nothing else", () => {
  assertEquals(friendRequestWords("Dana R."), "Dana R. would like to be friends.");
  assertEquals(friendAcceptedWords("Dana R."), "Dana R. is now your friend.");
});

Deno.test("words (prompt 50): a request to the leader and a welcome, as Decision 13 writes them", () => {
  assertEquals(requestWords("Dana R.", "Evening readers"), "Dana R. asked to join Evening readers.");
  assertEquals(welcomeWords("Evening readers"), "You’re in Evening readers.");
});
