import { createAdmin } from "../admin.ts";
import { assert, assertEquals, expectAppError } from "../../process-entry/testing/assert.ts";
import { installWorld, seedDevotional, unscopedRequests, type World } from "../../process-entry/testing/fakes.ts";
import { BSB_BOOKS } from "../bible/books.ts";
import { befriend, seedAsked, seedFriend, seedHeart, seedShare } from "../friends/testing.ts";
import { hoursAgo, seedGroup, seedMember, seedPost, seedWaiting } from "../groups/testing.ts";
import { collectUserData } from "./userData.ts";

// Reading everything of one person for the export (step 31): the profile, every entry oldest first in pages of 500, and each
// entry's affirmations under it, with every query filtered by that person.

const USER = "user_test";

function flow(work: (world: World) => Promise<void>) {
  return async () => {
    const world = installWorld();
    try {
      await work(world);
    } finally {
      world.restore();
    }
  };
}

function affirm(world: World, userId: string, entryId: string, slots: string[]) {
  for (const slot of slots) {
    world.affirmations.push({
      id: crypto.randomUUID(),
      user_id: userId,
      entry_id: entryId,
      time_slot: slot,
      headline: `${slot} headline`,
      affirmation_text: `${slot} words`,
      is_delivered: false,
      is_favorite: false,
      scheduled_for: null,
      created_at: world.now(),
    });
  }
}

Deno.test(
  "collect: the profile, 1,203 entries oldest first in pages of 500, and the affirmations under their own entry",
  flow(async (world) => {
    world.seedUser(USER);
    const ids: string[] = [];
    for (let index = 0; index < 1203; index += 1) ids.push(String(seedDevotional(world, USER).id));
    // Affirmations in the order evening, morning, afternoon: they come back morning, afternoon, evening.
    for (const id of ids.slice(0, 400)) affirm(world, USER, id, ["evening", "morning", "afternoon"]);
    const theirs = seedDevotional(world, "user_other");
    affirm(world, "user_other", String(theirs.id), ["morning"]);

    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.profile?.id, USER);
    assertEquals(data.entries.length, 1203);
    assertEquals(data.entries.map((entry) => entry.id), ids, "oldest first, every one once");
    assert(data.entries.every((entry) => entry.user_id === USER));
    assertEquals(data.entries[0].affirmations.map((row) => row.time_slot), ["morning", "afternoon", "evening"]);
    assertEquals(data.entries[399].affirmations.length, 3);
    assertEquals(data.entries[400].affirmations, []);

    const pages = world.requests.filter((request) => request.url.pathname === "/rest/v1/journal_entries");
    assertEquals(pages.map((request) => request.url.searchParams.get("offset")), ["0", "500", "1000"]);
    assert(pages.every((request) => request.url.searchParams.get("limit") === "500"));
    assert(pages.every((request) => request.url.searchParams.get("order") === "created_at.asc,id.asc"));
    const affirmationPages = world.requests.filter((request) => request.url.pathname === "/rest/v1/daily_affirmations");
    assertEquals(affirmationPages.map((request) => request.url.searchParams.get("offset")), ["0", "500", "1000"]);
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect: a person with no profile row and no entries reads as nothing, after one request per table",
  flow(async (world) => {
    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data, {
      profile: null,
      entries: [],
      conversations: [],
      readingPlans: [],
      planBookmarks: [],
      readingGroups: [],
      groupRequests: [],
      bibleMarks: [],
      friends: null,
      bibleDays: [],
    });
    // Prompt 47: the memberships and the posts are read too; with no membership, no group is. Prompt 48: and the encouragements
    // sent and received. Prompt 50: and the requests to join sent; with none, no group is read for them.
    // Prompt 54: and the plans saved for later. Prompt 52: and the verses highlighted or saved. Prompt 50c: and the posts that wait.
    // Prompt 55: and the person's row in Friends; with none, no friendship and no request is. Prompt 59: and the days with the Bible.
    assertEquals(world.requests.length, 17);
  }),
);

Deno.test(
  "collect (prompt 55): the person among friends is their own name, their day, and the dates alone, oldest first, with nobody's name or id",
  flow(async (world) => {
    seedFriend(world, USER, { display_name: "Dana R.", code: "FRNDMEM2", created_at: "2026-12-01T08:00:00.000Z" });
    // One friend's id comes before the person's and one after, so the person is on either side of the pair.
    for (
      const [id, name, since] of [["user_anna", "Annabel", "2026-12-20T09:00:00.000Z"], [
        "user_zoe",
        "Zoe",
        "2026-12-05T09:00:00.000Z",
      ]]
    ) {
      seedFriend(world, id, { display_name: name });
      befriend(world, USER, id, { created_at: since });
    }
    befriend(world, "user_anna", "user_zoe", { created_at: "2026-12-09T09:00:00.000Z" });
    seedAsked(world, USER, "user_later", { created_at: "2026-12-22T09:00:00.000Z" });
    seedAsked(world, USER, "user_first", {
      created_at: "2026-12-21T09:00:00.000Z",
      passed_at: "2026-12-21T10:00:00.000Z",
    });
    seedAsked(world, "user_anna", "user_first");
    seedAsked(world, "user_zoe", USER);
    // Prompt 56: two requests of their own, one taken away by reports; Anna's; and who prayed for which.
    const ask = (n: number, user_id: string, fields: Record<string, unknown> = {}) => {
      const id = `9d000000-0000-4000-8000-00000000000${n}`;
      world.prayerRequests.push({
        id,
        user_id,
        words: `Request ${n}.`,
        answered_at: null,
        answer_line: null,
        hidden_at: null,
        ...fields,
      });
      return id;
    };
    const second = ask(1, USER, { created_at: "2026-12-21T09:00:00.000Z", hidden_at: "2026-12-22T09:00:00.000Z" });
    const first = ask(2, USER, {
      created_at: "2026-12-10T09:00:00.000Z",
      answered_at: "2026-12-12T09:00:00.000Z",
      answer_line: "It went well.",
    });
    const hers = ask(3, "user_anna", { created_at: "2026-12-11T09:00:00.000Z" });
    const day = (request_id: string, user_id: string, on: string) =>
      world.prayerResponses.push({ request_id, user_id, day: on, prayed_at: `${on}T12:00:00.000Z` });
    day(first, "user_zoe", "2026-12-12");
    day(first, "user_anna", "2026-12-11");
    day(second, "user_anna", "2026-12-21");
    day(hers, "user_zoe", "2026-12-13");
    day(hers, USER, "2026-12-14");
    day(hers, USER, "2026-12-12");
    // Prompt 57: a plan and a verse of their own with hearts, and a heart on Anna's.
    const plan = seedShare(world, USER, { plan_id: "traditional-order", created_at: "2026-12-22T09:00:00.000Z" });
    seedHeart(world, plan, "user_zoe", { created_at: "2026-12-23T09:00:00.000Z" });
    seedHeart(world, plan, "user_anna", { created_at: "2026-12-22T12:00:00.000Z" });
    seedShare(world, USER, { last_verse: 17, created_at: "2026-12-20T09:00:00.000Z" });
    seedHeart(world, seedShare(world, "user_anna"), USER, { created_at: "2026-12-24T09:00:00.000Z" });
    const { friends } = await collectUserData(createAdmin(), USER);
    assertEquals(friends, {
      name: "Dana R.",
      joined_at: "2026-12-01T08:00:00.000Z",
      friendships: ["2026-12-05T09:00:00.000Z", "2026-12-20T09:00:00.000Z"],
      requests: ["2026-12-21T09:00:00.000Z", "2026-12-22T09:00:00.000Z"],
      prayer_requests: [
        {
          words: "Request 2.",
          created_at: "2026-12-10T09:00:00.000Z",
          answered_at: "2026-12-12T09:00:00.000Z",
          answer_line: "It went well.",
          days: ["2026-12-11", "2026-12-12"],
        },
        {
          words: "Request 1.",
          created_at: "2026-12-21T09:00:00.000Z",
          answered_at: null,
          answer_line: null,
          days: ["2026-12-21"],
        },
      ],
      prayed: ["2026-12-12", "2026-12-14"],
      shares: [
        {
          book: "JHN",
          chapter: 3,
          first_verse: 16,
          last_verse: 17,
          plan_id: null,
          created_at: "2026-12-20T09:00:00.000Z",
          hearts: [],
        },
        {
          book: null,
          chapter: null,
          first_verse: null,
          last_verse: null,
          plan_id: "traditional-order",
          created_at: "2026-12-22T09:00:00.000Z",
          hearts: ["2026-12-22T12:00:00.000Z", "2026-12-23T09:00:00.000Z"],
        },
      ],
      hearts: ["2026-12-24T09:00:00.000Z"],
    });
    assertEquals(unscopedRequests(world, USER), [], "every read names the person");
    const reads = (tables: RegExp) =>
      [
        ...new Set(
          world.requests.filter((request) => tables.test(request.url.pathname))
            .map((request) => request.url.searchParams.get("select")),
        ),
      ].sort();
    assertEquals(reads(/\/(friendships|friend_requests)$/), ["created_at"], "no id is read");
    assertEquals(reads(/\/prayer_responses$/), ["day", "request_id,day"], "who prayed is not read");
    assertEquals(reads(/\/friend_share_hearts$/), ["created_at", "share_id,created_at"], "nor whose heart it is");
  }),
);

Deno.test(
  "collect: the person's Scholar conversations oldest first, each with its messages in order, and nobody else's",
  flow(async (world) => {
    world.seedUser(USER);
    world.seedUser("user_other");
    const conversation = (userId: string) => {
      const id = crypto.randomUUID();
      world.conversations.push({
        id,
        user_id: userId,
        entry_id: null,
        title: null,
        is_heavy: false,
        last_message_at: world.now(),
        created_at: world.now(),
      });
      return id;
    };
    const message = (userId: string, conversationId: string, text: string) =>
      world.messages.push({
        id: crypto.randomUUID(),
        conversation_id: conversationId,
        user_id: userId,
        role: "user",
        reply_to: null,
        input_type: "text",
        status: "ready",
        error_code: null,
        content: { blocks: [{ type: "text", text }] },
        is_heavy: false,
        claimed_at: null,
        created_at: world.now(),
      });
    const first = conversation(USER);
    const second = conversation(USER);
    const theirs = conversation("user_other");
    message(USER, second, "Second, first message.");
    message(USER, first, "First, first message.");
    message("user_other", theirs, "Not yours.");
    message(USER, first, "First, second message.");

    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.conversations.map((row) => row.id), [first, second]);
    const texts = (index: number) =>
      data.conversations[index].messages.map((row) => (row.content as { blocks: { text: string }[] }).blocks[0].text);
    assertEquals(texts(0), ["First, first message.", "First, second message."]);
    assertEquals(texts(1), ["Second, first message."]);
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect (prompt 45): the person's reading plans oldest first, each with its ticks by day and position in pages of 500, and nobody else's",
  flow(async (world) => {
    world.seedUser(USER);
    world.seedUser("user_other");
    const journey = (userId: string, planId: string, startsOn: string) => {
      const id = crypto.randomUUID();
      world.journeys.push({
        id,
        user_id: userId,
        plan_id: planId,
        starts_on: startsOn,
        created_at: world.now(),
        finished_at: null,
      });
      return id;
    };
    const first = journey(USER, "traditional-order", "2026-01-01");
    const second = journey(USER, "balanced-4-year", "2026-03-14");
    const theirs = journey("user_other", "traditional-order", "2026-01-01");
    // 1,203 ticks on the first plan, pushed out of order, and three on the second: they come back by day and position.
    const days: number[] = [];
    for (let day = 1; day <= 1203; day += 1) days.push(day);
    days.sort((a, b) => (a % 2) - (b % 2) || a - b);
    for (const day of days) {
      world.readingTicks.push({ journey_id: first, user_id: USER, day, position: 0, read_at: world.now() });
    }
    world.readingTicks.push({ journey_id: second, user_id: USER, day: 2, position: 1, read_at: world.now() });
    world.readingTicks.push({ journey_id: second, user_id: USER, day: 2, position: 0, read_at: world.now() });
    world.readingTicks.push({ journey_id: second, user_id: USER, day: 1, position: 0, read_at: world.now() });
    world.readingTicks.push({ journey_id: theirs, user_id: "user_other", day: 1, position: 0, read_at: world.now() });

    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.readingPlans.map((row) => row.id), [first, second], "oldest first, as read");
    assertEquals(data.readingPlans[0].ticks.length, 1203);
    assertEquals(data.readingPlans[0].ticks.map((row) => row.day).slice(0, 5), [1, 2, 3, 4, 5]);
    assertEquals(data.readingPlans[1].ticks.map((row) => [row.day, row.position]), [[1, 0], [2, 0], [2, 1]]);
    assert(data.readingPlans.every((row) => row.ticks.every((tick) => tick.user_id === USER)));

    const pages = world.requests.filter((request) => request.url.pathname === "/rest/v1/reading_progress");
    assertEquals(pages.map((request) => request.url.searchParams.get("offset")), ["0", "500", "1000"]);
    assert(pages.every((request) => request.url.searchParams.get("order") === "journey_id.asc,day.asc,position.asc"));
    const journeys = world.requests.filter((request) => request.url.pathname === "/rest/v1/reading_journeys");
    assertEquals(journeys.length, 1);
    assertEquals(journeys[0].url.searchParams.get("order"), "created_at.asc,id.asc");
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect (prompt 54): the plans the person saved for later, oldest first, and nobody else's",
  flow(async (world) => {
    world.seedUser(USER);
    world.seedUser("user_other");
    const save = (userId: string, planId: string, hours: number) =>
      world.planBookmarks.push({ user_id: userId, plan_id: planId, created_at: hoursAgo(hours) });
    save(USER, "short-07", 1);
    save("user_other", "short-09", 5);
    save(USER, "short-02", 30);
    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.planBookmarks.map((row) => row.plan_id), ["short-02", "short-07"]);
    const reads = world.requests.filter((request) => request.url.pathname === "/rest/v1/plan_bookmarks");
    assertEquals(reads.map((request) => request.url.searchParams.get("order")), ["created_at.asc,plan_id.asc"]);
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

// One verse a person marked (prompt 52), as the table holds it: highlighted in rose, unless the test says otherwise.
const mark = (userId: string, book: string, chapter: number, verse: number, over: Record<string, unknown> = {}) => ({
  user_id: userId,
  book,
  chapter,
  verse,
  color: "rose",
  saved_at: null,
  ...over,
});

Deno.test(
  "collect (prompt 52): the verses the person highlighted or saved, in the Bible's order and not the alphabet's, and nobody else's",
  flow(async (world) => {
    world.seedUser(USER);
    world.seedUser("user_other");
    const saved = hoursAgo(3);
    // The alphabet has 1 John before Genesis and John before the Psalms, and as text chapter 23 comes before chapter 9. "ABC" is
    // no book of the list: it comes last, so nothing the person marked is lost.
    world.bibleMarks.push(
      mark(USER, "1JN", 4, 18),
      mark(USER, "ABC", 1, 1),
      mark(USER, "JHN", 3, 17, { color: "gold" }),
      mark("user_other", "GEN", 1, 1),
      mark(USER, "PSA", 23, 1, { color: null, saved_at: saved }),
      mark("user_other", "JHN", 3, 16, { color: "lavender" }),
      mark(USER, "PSA", 9, 10),
      mark(USER, "JHN", 3, 16, { saved_at: saved }),
      mark(USER, "GEN", 28, 15),
      mark(USER, "PSA", 9, 9),
    );
    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.bibleMarks.map((row) => [`${row.book} ${row.chapter}:${row.verse}`, row.color, row.saved_at]), [
      ["GEN 28:15", "rose", null],
      ["PSA 9:9", "rose", null],
      ["PSA 9:10", "rose", null],
      ["PSA 23:1", null, saved],
      ["JHN 3:16", "rose", saved],
      ["JHN 3:17", "gold", null],
      ["1JN 4:18", "rose", null],
      ["ABC 1:1", "rose", null],
    ]);
    const reads = world.requests.filter((request) => request.url.pathname === "/rest/v1/bible_marks");
    assertEquals(reads.map((request) => request.url.searchParams.get("select")), ["book,chapter,verse,color,saved_at"]);
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect (prompt 52): marks over more than one page, every one once, in pages of 500 and in the Bible's order",
  flow(async (world) => {
    world.seedUser(USER);
    world.seedUser("user_other");
    // The first verse of every chapter of the Bible, marked from Revelation back to Genesis, and each next verse by another person.
    const places = BSB_BOOKS.flatMap((book) =>
      Array.from({ length: book.chapters }, (_, index) => `${book.id} ${index + 1}:1`)
    );
    for (const place of [...places].reverse()) {
      const [book, chapter] = place.split(/[ :]/);
      world.bibleMarks.push(mark(USER, book, Number(chapter), 1), mark("user_other", book, Number(chapter), 2));
    }
    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.bibleMarks.length, 1189);
    assertEquals(data.bibleMarks.map((row) => `${row.book} ${row.chapter}:${row.verse}`), places);

    // The three columns name one row of the person, so no page repeats a verse or misses one.
    const pages = world.requests.filter((request) => request.url.pathname === "/rest/v1/bible_marks");
    assertEquals(pages.map((request) => request.url.searchParams.get("offset")), ["0", "500", "1000"]);
    assert(pages.every((request) => request.url.searchParams.get("limit") === "500"));
    assert(pages.every((request) => request.url.searchParams.get("order") === "book.asc,chapter.asc,verse.asc"));
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect (prompt 47): every group the person is or was in, oldest first, with its name and their own posts, and no one else's",
  flow(async (world) => {
    world.seedUser(USER);
    const morning = seedGroup(world, "user_leader", { name: "Morning readers" });
    seedMember(world, String(morning.id), USER, { joined_at: hoursAgo(5), display_name: "Dana R." });
    const led = seedGroup(world, USER, { name: "Evening readers", created_at: hoursAgo(2) });
    const left = seedGroup(world, "user_leader", { name: "Lunch readers" });
    seedMember(world, String(left.id), USER, { joined_at: hoursAgo(10), left_at: hoursAgo(1) });
    const elsewhere = seedGroup(world, "user_other", { name: "Not theirs" });
    seedPost(world, String(morning.id), USER, { body: "Mine, first.", created_at: hoursAgo(4) });
    seedPost(world, String(morning.id), "user_leader", { body: "The leader's words." });
    seedPost(world, String(morning.id), USER, { body: "Mine, second.", created_at: hoursAgo(3) });
    seedPost(world, String(left.id), USER, { body: "Before I left.", created_at: hoursAgo(9) });
    seedPost(world, String(elsewhere.id), "user_other", { body: "Someone else's." });

    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.readingGroups.map((row) => row.name), ["Lunch readers", "Morning readers", "Evening readers"]);
    assertEquals(data.readingGroups.map((row) => row.leader), [false, false, true]);
    assertEquals(data.readingGroups.map((row) => row.group_id), [left.id, morning.id, led.id]);
    assertEquals(data.readingGroups[1].display_name, "Dana R.");
    assertEquals(data.readingGroups.map((row) => row.posts.map((post) => post.body)), [
      ["Before I left."],
      ["Mine, first.", "Mine, second."],
      [],
    ]);
    const text = JSON.stringify(data.readingGroups);
    for (const other of ["user_leader", "user_other", "The leader's words.", "Someone else's.", "Not theirs"]) {
      assert(!text.includes(other), other);
    }
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect (prompt 50c): a post that waits for the leader, or that they declined, is among the person's own, in order and with a post's fields; nobody else's is",
  flow(async (world) => {
    world.seedUser(USER);
    const group = seedGroup(world, "user_leader", { name: "Morning readers", approve_posts: true });
    seedMember(world, String(group.id), USER, { joined_at: hoursAgo(9) });
    const led = seedGroup(world, USER, { name: "Evening readers", approve_posts: true, created_at: hoursAgo(8) });
    seedWaiting(world, String(group.id), USER, { body: "It waits.", created_at: hoursAgo(1) });
    seedPost(world, String(group.id), USER, { body: "It shows.", created_at: hoursAgo(2) });
    seedWaiting(world, String(group.id), USER, {
      body: "It was declined.",
      created_at: hoursAgo(3),
      declined_at: hoursAgo(2),
    });
    // What waits for this person to answer, as the leader of their own group, is another's.
    seedWaiting(world, String(led.id), "user_other", { body: "Someone else's." });

    const data = await collectUserData(createAdmin(), USER);
    const posts = data.readingGroups.find((row) => row.group_id === group.id)!.posts;
    assertEquals(posts.map((row) => row.body), ["It was declined.", "It shows.", "It waits."]);
    const fields = Object.keys(posts[1]).sort();
    for (const row of posts) {
      assertEquals(Object.keys(row).sort(), fields, "the same fields, so the export's version stays");
    }
    assert(!JSON.stringify(data.readingGroups).includes("Someone else's."));
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect (prompt 50c): a post the leader approves between the two reads is there, once",
  flow(async (world) => {
    world.seedUser(USER);
    const group = seedGroup(world, "user_leader", { approve_posts: true });
    seedMember(world, String(group.id), USER);
    const waiting = seedWaiting(world, String(group.id), USER, { body: "Approved meanwhile." });
    // Approved as soon as the waiting posts were read.
    const rows = world.groupWaiting;
    const filter = rows.filter.bind(rows);
    rows.filter = ((...args: Parameters<typeof filter>) => {
      const read = filter(...args);
      if (rows.includes(waiting)) {
        rows.splice(rows.indexOf(waiting), 1);
        seedPost(world, String(group.id), USER, { id: waiting.id, body: waiting.body });
      }
      return read;
    }) as typeof rows.filter;
    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.readingGroups[0].posts.map((row) => row.body), ["Approved meanwhile."]);
  }),
);

Deno.test(
  "collect (prompt 48): each group's encouragement sent and received, oldest first, as the line and the time, never who",
  flow(async (world) => {
    world.seedUser(USER);
    const morning = seedGroup(world, "user_leader", { name: "Morning readers" });
    seedMember(world, String(morning.id), USER, { joined_at: hoursAgo(50), share_progress: false, days_read: null });
    seedMember(world, String(morning.id), "user_third", { joined_at: hoursAgo(49) });
    const evening = seedGroup(world, USER, { name: "Evening readers", created_at: hoursAgo(40) });
    const cheer = (group: unknown, sender: string, recipient: string, line: string, hours: number) =>
      world.encouragements.push({
        id: crypto.randomUUID(),
        group_id: group,
        sender_id: sender,
        recipient_id: recipient,
        line,
        sent_at: hoursAgo(hours),
      });
    cheer(morning.id, "user_leader", USER, "praying", 30);
    cheer(morning.id, USER, "user_leader", "keep_going", 40);
    cheer(morning.id, "user_third", USER, "together", 10);
    cheer(morning.id, "user_leader", "user_third", "praying", 5);

    const data = await collectUserData(createAdmin(), USER);
    const morningRow = data.readingGroups.find((row) => row.group_id === morning.id);
    assertEquals(morningRow?.encouragements, [
      { direction: "sent", line: "keep_going", sent_at: world.encouragements[1].sent_at },
      { direction: "received", line: "praying", sent_at: world.encouragements[0].sent_at },
      { direction: "received", line: "together", sent_at: world.encouragements[2].sent_at },
    ]);
    assertEquals(
      [morningRow?.share_progress, morningRow?.welcome_encouragement],
      [false, true],
      "the switches come along",
    );
    assertEquals(data.readingGroups.find((row) => row.group_id === evening.id)?.encouragements, []);
    const text = JSON.stringify(data.readingGroups.map((row) => row.encouragements));
    for (const other of ["user_leader", "user_third"]) assert(!text.includes(other), other);
    assertEquals(unscopedRequests(world, USER), []);
    const reads = world.requests.filter((request) => request.url.pathname === "/rest/v1/group_encouragements");
    assertEquals(reads.map((request) => request.url.searchParams.get("select")), [
      "group_id,line,sent_at",
      "group_id,line,sent_at",
    ]);
  }),
);

Deno.test(
  "collect: a read the database refuses is db:export_read",
  flow(async (world) => {
    seedDevotional(world, USER);
    world.fail.rowsRead = 1;
    await expectAppError(() => collectUserData(createAdmin(), USER), "INTERNAL", "db:export_read");
  }),
);

Deno.test(
  "collect (prompt 59): the days with the Bible are their dates alone, oldest first, page by page, and nobody else's",
  flow(async (world) => {
    const days = Array.from(
      { length: 501 },
      (_, at) => new Date(Date.UTC(2026, 11, 1 + at)).toISOString().slice(0, 10),
    );
    for (const day of [...days].reverse()) world.bibleDays.push({ user_id: USER, day });
    world.bibleDays.push({ user_id: "user_other", day: "2027-01-01" });
    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.bibleDays, days);
    const pages = world.requests.filter((request) => request.url.pathname === "/rest/v1/bible_days");
    assertEquals(pages.map((request) => request.url.searchParams.get("offset")), ["0", "500"]);
    assert(
      pages.every((request) => request.url.searchParams.get("select") === "day"),
      "the date and nothing else is read",
    );
    assertEquals(unscopedRequests(world, USER), []);
  }),
);
