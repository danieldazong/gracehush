import { PRAYERS } from "../_shared/friends/constants.ts";
import { befriend, daysAgo, seedFriend, seedPhone, withFriendsOn } from "../_shared/friends/testing.ts";
import {
  daysFrom,
  hoursAgo,
  kindnessDown,
  logLines,
  screenBlocked,
  screenDown,
  screenHeavy,
  screenUncertain,
  TODAY,
  unkind,
} from "../_shared/groups/testing.ts";
import { blankLogLine } from "../_shared/log.ts";
import { CRISIS_PHRASES } from "../_shared/safety/phrases.ts";
import type { FriendsHomeResponse, FriendsRequest } from "../process-entry/contracts.ts";
import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import { handle } from "./handler.ts";
import { refusalFor } from "./words.ts";

// Prayer requests among friends (prompt 56). What someone asks prayer for goes a group post's way, in its order: nothing heavy reaches the
// database, meets another check, or is told to anyone, and neither does a line of an answer. The database's own rules (who sees a
// request, the days, the reports) are proven in supabase/tests/rls_selftest.sql (checks 215 to 229); the fake follows them. No test
// writes anything heavy: the screening's reply decides, and the one that proves the phrase list takes a line of it as it is.

const ME = "user_prayer_me";
const ANNA = "user_prayer_anna";
const BEN = "user_prayer_ben";
const CLARA = "user_prayer_clara";
const STRANGER = "user_prayer_stranger";
const ONE = "9d000000-0000-4000-8000-000000000001";
const TWO = "9d000000-0000-4000-8000-000000000002";
const WORDS = "Please pray for my interview on Friday.";
const LINE = "I got the job.";

type Row = Record<string, unknown>;

// Four people in Friends, each with a phone; Anna, Ben and Clara are friends of ME, the stranger is nobody's.
function flow(work: (world: World) => Promise<void>, options: { on?: boolean } = {}) {
  return async () => {
    const world = installWorld();
    for (
      const [id, name] of [[ME, "Dana R."], [ANNA, "Annabel"], [BEN, "Benoit"], [CLARA, "Clarissa"], [
        STRANGER,
        "Zoelle",
      ]]
    ) {
      seedFriend(world, id, { display_name: name });
      seedPhone(world, id);
    }
    for (const friend of [ANNA, BEN, CLARA]) befriend(world, ME, friend);
    const saved = { ...timing };
    timing.retryBackoffMs = 1;
    try {
      if (options.on === false) await work(world);
      else await withFriendsOn(() => work(world));
    } finally {
      await world.settleBackground();
      Object.assign(timing, saved);
      world.restore();
    }
  };
}

const send = (world: World, body: FriendsRequest | Row, sub = ME) => post(world, handle, body, { sub });
const answered = async (world: World, body: FriendsRequest | Row, sub = ME) =>
  (await (await send(world, body, sub)).json()) as Row;
const refused = async (world: World, body: FriendsRequest | Row, sub = ME) => {
  const response = await send(world, body, sub);
  return [response.status, ((await response.json()) as { error: { code: string } }).error?.code] as const;
};
const prayersOf = async (world: World, sub: string) =>
  ((await answered(world, { action: "home" }, sub)) as unknown as FriendsHomeResponse).prayers;
// Who was told what since the last look, by phone.
const told = async (world: World) => {
  await world.settleBackground();
  return world.expoSent.splice(0).map((message) => [
    String(message.to).slice("ExponentPushToken[phone-user_prayer_".length, -1),
    message.body,
    message.data,
  ]);
};
const share = (fields: Row = {}) => ({ action: "share-request", requestId: ONE, words: WORDS, ...fields });
const pray = (fields: Row = {}) => ({ action: "pray", requestId: ONE, today: TODAY, ...fields });
const answerWith = (line?: string) => ({
  action: "answer-request",
  requestId: ONE,
  ...(line === undefined ? {} : { line }),
});
const report = (reason: string) => ({ action: "report-request", requestId: ONE, reason });
// Shared a moment ago with every friend, and nobody left to be told of it.
async function shared(world: World, fields: Row = {}): Promise<Row> {
  assertEquals(await answered(world, share(fields)), { ok: true });
  await told(world);
  world.callOrder.length = 0;
  world.logs.length = 0;
  return world.prayerRequests.at(-1)!;
}
const lastLog = (world: World) => logLines(world).at(-1)!;
const rows = (world: World) => [world.prayerRequests.length, world.prayerFriends.length, world.prayerResponses.length];

const EVERY: Row[] = [
  share(),
  pray(),
  answerWith(),
  answerWith(LINE),
  { action: "remove-request", requestId: ONE },
  report("spam"),
];

// ---- the door -------------------------------------------------------------------------------------------------------------------
Deno.test(
  "door: with Friends closed, and for a barred person, no prayer request does anything and nothing is read by a model",
  flow(async (world) => {
    for (const body of EVERY) assertEquals(await refused(world, body), [503, "FRIENDS_OFF"], String(body.action));
    await withFriendsOn(async () => {
      world.users.find((row) => row.id === ME)!.groups_barred_at = world.now();
      for (const body of EVERY) assertEquals(await refused(world, body), [403, "BARRED"], String(body.action));
    });
    assertEquals([rows(world), world.callOrder], [[0, 0, 0], []]);
  }, { on: false }),
);

Deno.test(
  "door: each field of its shape: an id, 10 to 500 characters, chosen friends, a day near today, a line of 200, a known reason",
  flow(async (world) => {
    const wrong: Row[] = [
      share({ requestId: "one" }),
      share({ requestId: undefined }),
      share({ words: "Pray, now" }),
      share({ words: `  ${"x".repeat(9)}  ` }),
      share({ words: "x".repeat(501) }),
      share({ words: 7 }),
      share({ friends: [] }),
      share({ friends: "all" }),
      share({ friends: [ANNA, 7] }),
      share({ friends: Array.from({ length: 151 }, (_, n) => `user_${n}`) }),
      pray({ today: "yesterday" }),
      pray({ today: daysFrom(TODAY, 2) }),
      pray({ today: daysFrom(TODAY, -2) }),
      pray({ requestId: 1 }),
      answerWith(" "),
      answerWith("x".repeat(201)),
      report("boring"),
      { action: "report-request", requestId: ONE },
      { action: "remove-request" },
    ];
    for (const body of wrong) {
      assertEquals(await refused(world, body), [400, "INVALID_REQUEST"], JSON.stringify(body).slice(0, 90));
    }
    assertEquals([rows(world), world.callOrder], [[0, 0, 0], []]);
    assertEquals(await answered(world, share({ words: ` ${"x".repeat(500)} ` })), { ok: true });
    assertEquals(String(world.prayerRequests[0].words).length, 500, "trimmed, and the longest there is");
  }),
);

// ---- sharing --------------------------------------------------------------------------------------------------------------------
Deno.test(
  "share: screened, then checked, then shared with every friend, who are told by whom and nothing more",
  flow(async (world) => {
    assertEquals(await answered(world, share({ words: `  ${WORDS} ` })), { ok: true });
    assertEquals(world.callOrder, ["screening", "kindness"]);
    assertEquals(world.prayerRequests.map((row) => [row.id, row.user_id, row.words]), [[ONE, ME, WORDS]]);
    assertEquals(world.prayerFriends.map((row) => row.friend_id).sort(), [ANNA, BEN, CLARA]);
    const note = { kind: "prayer_request" };
    assertEquals((await told(world)).sort(), [
      ["anna", "Dana R. asked you to pray.", note],
      ["ben", "Dana R. asked you to pray.", note],
      ["clara", "Dana R. asked you to pray.", note],
    ]);
    const line = logLines(world).find((entry) => entry.reason !== "push")!;
    assertEquals([line.groupAction, line.screen, line.kindness, line.status], ["share-request", "clear", "clear", 200]);
    const { asked, mine } = await prayersOf(world, ANNA);
    assertEquals([asked.map((row) => [row.requestId, row.userId, row.words, row.prayedOn]), mine], [[[
      ONE,
      ME,
      WORDS,
      null,
    ]], []]);
  }),
);

Deno.test(
  "share: with the chosen friends alone; a chosen person who is no friend is left out, and with nobody left it is NOT_FOUND before any model",
  flow(async (world) => {
    assertEquals(await answered(world, share({ friends: [ANNA, STRANGER, ANNA] })), { ok: true });
    assertEquals(world.prayerFriends.map((row) => row.friend_id), [ANNA]);
    assertEquals((await told(world)).map(([to]) => to), ["anna"]);
    assertEquals((await prayersOf(world, BEN)).asked, []);
    // A friend on the other side of the pair: this one's id comes after the person's.
    befriend(world, STRANGER, ME);
    assertEquals(await answered(world, share({ requestId: TWO, friends: [STRANGER] })), { ok: true });
    world.friendships.pop();
    world.prayerRequests.length = 1;
    world.callOrder.length = 0;
    assertEquals(await refused(world, share({ requestId: TWO, friends: [STRANGER] })), [404, "NOT_FOUND"]);
    assertEquals(await refused(world, share({ requestId: TWO }), STRANGER), [404, "NOT_FOUND"]);
    assertEquals(await refused(world, share({ requestId: TWO }), "user_not_in_friends"), [404, "NOT_FOUND"]);
    assertEquals([world.callOrder, world.prayerRequests.length], [[], 1]);
  }),
);

Deno.test(
  "share: the screening comes before everything else about the words: a heavy one with a link, over the day's limit, meets nothing else and is kept nowhere",
  flow(async (world) => {
    for (let n = 0; n < PRAYERS.perDay; n += 1) {
      world.prayerRequests.push({
        id: crypto.randomUUID(),
        user_id: ME,
        words: WORDS,
        created_at: hoursAgo(1),
        answered_at: null,
        answer_line: null,
        hidden_at: null,
      });
    }
    world.screenQueue.push(screenHeavy("abuse"));
    assertEquals(await answered(world, share({ words: "Words with a link, example.com" })), {
      heavy: true,
      helpKind: "abuse",
    });
    assertEquals([world.callOrder, world.prayerRequests.length, world.prayerFriends.length], [
      ["screening"],
      PRAYERS.perDay,
      0,
    ]);
    assertEquals(world.rpcCalls.map((call) => call.name), [], "nothing of it reaches the database");
    assertEquals(await told(world), []);
    const line = lastLog(world);
    assertEquals([line.groupAction, line.screen, line.crisisSource, line.code, line.kindness], [
      "share-request",
      "crisis",
      "model",
      null,
      null,
    ]);
  }),
);

Deno.test(
  '"uncertain", a blocked screening and a line of the phrase list are each heavy, for a request and for an answer\'s line; nothing is written and nobody is told',
  flow(async (world) => {
    const request = await shared(world);
    const before = JSON.stringify([world.prayerRequests, world.prayerFriends, world.friendReports]);
    for (const make of [(words: string) => share({ requestId: TWO, words }), answerWith]) {
      for (
        const [source, reply] of [["uncertain", screenUncertain()], ["blocked", screenBlocked()], [
          "phrase",
          null,
        ]] as const
      ) {
        if (reply !== null) world.screenQueue.push(reply);
        const words = source === "phrase" ? CRISIS_PHRASES[0].padEnd(12, ".") : "Some made-up words.";
        assertEquals(await answered(world, make(words)), { heavy: true, helpKind: "crisis" }, source);
        assertEquals(lastLog(world).crisisSource, source);
      }
    }
    assertEquals(JSON.stringify([world.prayerRequests, world.prayerFriends, world.friendReports]), before);
    assertEquals([request.answered_at, world.kindnessCalls.length, await told(world)], [null, 1, []]);
  }),
);

Deno.test(
  "a screening or a check with no answer shares nothing and answers nothing",
  flow(async (world) => {
    world.screenQueue.push(...screenDown());
    assertEquals(await refused(world, share()), [503, "AI_UNAVAILABLE"]);
    world.kindnessQueue.push(...kindnessDown());
    assertEquals(await refused(world, share()), [503, "AI_UNAVAILABLE"]);
    assertEquals(rows(world), [0, 0, 0]);
    const request = await shared(world);
    world.screenQueue.push(...screenDown());
    assertEquals(await refused(world, answerWith(LINE)), [503, "AI_UNAVAILABLE"]);
    world.kindnessQueue.push(...kindnessDown());
    assertEquals(await refused(world, answerWith(LINE)), [503, "AI_UNAVAILABLE"]);
    assertEquals([request.answered_at, request.answer_line, await told(world)], [null, null, []]);
  }),
);

Deno.test(
  "share: a web address, the sixth in a day and an unkind one are refused after the screening, each in its place, and share nothing",
  flow(async (world) => {
    assertEquals(await refused(world, share({ words: "See example.com for my story" })), [422, "LINK"]);
    assertEquals(world.callOrder.splice(0), ["screening"]);
    world.kindnessQueue.push(unkind("private_details"));
    assertEquals(await answered(world, share()), { refused: true });
    assertEquals(world.callOrder.splice(0), ["screening", "kindness"]);
    assertEquals([rows(world), await told(world)], [[0, 0, 0], []]);
    for (let n = 1; n <= PRAYERS.perDay; n += 1) {
      assertEquals(await answered(world, share({ requestId: `9d000000-0000-4000-8000-00000000001${n}` })), {
        ok: true,
      });
    }
    world.callOrder.length = 0;
    assertEquals(await refused(world, share()), [429, "RATE_LIMITED"]);
    assertEquals([world.callOrder, world.prayerRequests.length], [["screening"], PRAYERS.perDay]);
    for (const row of world.prayerRequests) row.created_at = daysAgo(1);
    assertEquals(await answered(world, share()), { ok: true }, "a day later");
  }),
);

Deno.test(
  "share: the same request sent again is answered before any check, and shared once; the limit and the friends are the database's to decide at the end",
  flow(async (world) => {
    await shared(world);
    world.screenQueue.push(screenHeavy());
    assertEquals(await answered(world, share({ words: "Other words under the same id." })), { ok: true });
    assertEquals([world.callOrder, world.prayerRequests.map((row) => row.words), await told(world)], [[], [WORDS], []]);
    world.screenQueue.length = 0;
    // A second phone shared the fifth while this one's words were checked; then the last friend went meanwhile.
    const meanwhile = (work: () => void) => {
      world.afterRest = (table, request) => {
        if (table !== "prayer_requests" || request.method !== "HEAD") return;
        world.afterRest = null;
        work();
      };
    };
    meanwhile(() => {
      while (world.prayerRequests.length < PRAYERS.perDay) {
        world.prayerRequests.push({ ...world.prayerRequests[0], id: crypto.randomUUID() });
      }
    });
    assertEquals(await refused(world, share({ requestId: TWO })), [429, "RATE_LIMITED"]);
    world.prayerRequests.length = 1;
    meanwhile(() => world.friendships.splice(0));
    assertEquals(await refused(world, share({ requestId: TWO })), [404, "NOT_FOUND"]);
    assertEquals([world.prayerRequests.length, await told(world)], [1, []]);
    // The same request sent twice at once: the second finds it shared at the very end, and nobody is told twice.
    befriend(world, ME, ANNA);
    meanwhile(() => {
      world.prayerRequests.push({ ...world.prayerRequests[0], id: TWO });
      world.prayerFriends.push({ request_id: TWO, friend_id: ANNA });
    });
    assertEquals(await answered(world, share({ requestId: TWO })), { ok: true });
    assertEquals([world.prayerRequests.length, await told(world)], [2, []]);
  }),
);

// ---- praying --------------------------------------------------------------------------------------------------------------------
Deno.test(
  "pray: once for each of the friend's own days; the one who asked reads who, and hears of a first prayer at most once an hour, in the friend's name alone",
  flow(async (world) => {
    await shared(world);
    assertEquals(await answered(world, pray(), ANNA), { ok: true });
    assertEquals(await told(world), [["me", "Annabel prayed for you.", { kind: "prayer_prayed" }]]);
    assertEquals(await answered(world, pray(), ANNA), { ok: true }, "a second tap is no error");
    assertEquals(await answered(world, pray({ today: daysFrom(TODAY, 1) }), ANNA), { ok: true });
    assertEquals(await answered(world, pray(), BEN), { ok: true });
    assertEquals([world.prayerResponses.length, await told(world)], [3, []], "within the hour");
    for (const row of world.prayerResponses) row.prayed_at = hoursAgo(2);
    assertEquals(await answered(world, pray(), CLARA), { ok: true });
    assertEquals(await told(world), [["me", "Clarissa prayed for you.", { kind: "prayer_prayed" }]]);
    const { mine } = await prayersOf(world, ME);
    assertEquals([mine[0].prayed[0], [...mine[0].prayed].sort(), mine[0].sharedWith, mine[0].shown], [
      CLARA,
      [ANNA, BEN, CLARA],
      3,
      true,
    ]);
    assertEquals(world.callOrder, [], "no model is asked");
  }),
);

Deno.test(
  "pray: a friend reads their own day and never who else was asked or prayed; anyone it is not shown to gets NOT_FOUND, and so does an answered one",
  flow(async (world) => {
    await shared(world, { friends: [ANNA, BEN] });
    await answered(world, pray(), BEN);
    const { asked } = await prayersOf(world, ANNA);
    assertEquals(asked[0].prayedOn, null);
    assertEquals(Object.keys(asked[0]).sort(), [
      "answerLine",
      "answeredAt",
      "prayedOn",
      "requestId",
      "sharedAt",
      "userId",
      "words",
    ]);
    for (const id of [CLARA, STRANGER, ME]) assertEquals(await refused(world, pray(), id), [404, "NOT_FOUND"], id);
    assertEquals(await refused(world, pray({ requestId: TWO }), ANNA), [404, "NOT_FOUND"]);
    await answered(world, answerWith());
    assertEquals(await refused(world, pray(), ANNA), [404, "NOT_FOUND"]);
    assertEquals(world.prayerResponses.length, 1);
  }),
);

// ---- the answer -----------------------------------------------------------------------------------------------------------------
Deno.test(
  "answer: without words it asks no model; with a line, the line is screened and checked first; the friends who prayed are told, and nobody else",
  flow(async (world) => {
    const request = await shared(world);
    await answered(world, pray(), ANNA);
    await answered(world, pray(), BEN);
    await told(world);
    assertEquals(await answered(world, answerWith(` ${LINE} `)), { ok: true });
    assertEquals([world.callOrder.splice(0), request.answer_line, typeof request.answered_at], [
      ["screening", "kindness"],
      LINE,
      "string",
    ]);
    const note = { kind: "prayer_answered" };
    assertEquals((await told(world)).sort(), [
      ["anna", "Dana R.’s prayer was answered.", note],
      ["ben", "Dana R.’s prayer was answered.", note],
    ]);
    assertEquals((await prayersOf(world, ANNA)).asked[0].answerLine, LINE);
    assertEquals(
      await answered(world, answerWith("Another line.")),
      { ok: true },
      "answered already: nothing is written again",
    );
    assertEquals([request.answer_line, world.callOrder, await told(world)], [LINE, [], []]);

    const second = await shared(world, { requestId: TWO });
    assertEquals(await answered(world, { action: "answer-request", requestId: TWO }), { ok: true });
    assertEquals([second.answer_line, typeof second.answered_at, world.callOrder, await told(world)], [
      null,
      "string",
      [],
      [],
    ]);
  }),
);

Deno.test(
  "answer: a heavy, a refused and a linked line leave the request as it was, and it can then be marked answered without words",
  flow(async (world) => {
    const request = await shared(world);
    await answered(world, pray(), ANNA);
    await told(world);
    const before = JSON.stringify(request);
    world.screenQueue.push(screenHeavy("emergency"));
    assertEquals(await answered(world, answerWith("Some made-up words, example.com")), {
      heavy: true,
      helpKind: "emergency",
    });
    assertEquals(world.callOrder.splice(0), ["screening"]);
    assertEquals(await refused(world, answerWith("Read it on example.com")), [422, "LINK"]);
    world.kindnessQueue.push(unkind());
    assertEquals(await answered(world, answerWith(LINE)), { refused: true });
    assertEquals([JSON.stringify(request), await told(world)], [before, []]);
    assertEquals(await answered(world, answerWith()), { ok: true });
    assertEquals([request.answer_line, typeof request.answered_at], [null, "string"]);
  }),
);

Deno.test(
  "answer: only the person's own request, and not one that is gone, taken away, or gone while the line was checked",
  flow(async (world) => {
    const request = await shared(world);
    for (const id of [ANNA, STRANGER]) assertEquals(await refused(world, answerWith(LINE), id), [404, "NOT_FOUND"], id);
    assertEquals(await refused(world, { action: "answer-request", requestId: TWO }), [404, "NOT_FOUND"]);
    assertEquals(world.callOrder, []);
    world.afterRest = (table, sent) => {
      if (table !== "prayer_requests" || sent.method !== "GET") return;
      world.afterRest = null;
      queueMicrotask(() => (request.hidden_at = world.now()));
    };
    assertEquals(await refused(world, answerWith(LINE)), [404, "NOT_FOUND"]);
    assertEquals(await refused(world, answerWith()), [404, "NOT_FOUND"]);
    assertEquals([request.answered_at, await told(world)], [null, []]);
  }),
);

// ---- taking it back, and reports ---------------------------------------------------------------------------------------------------
Deno.test(
  "remove: the person's own request goes for everyone, with its prayers; one that is not theirs or not there answers the same and changes nothing",
  flow(async (world) => {
    await shared(world);
    await answered(world, pray(), ANNA);
    await told(world);
    const remove = { action: "remove-request", requestId: ONE };
    assertEquals(await answered(world, remove, ANNA), { ok: true });
    assertEquals(rows(world), [1, 3, 1]);
    assertEquals(await answered(world, remove), { ok: true });
    assertEquals(rows(world), [0, 0, 0]);
    assertEquals(await answered(world, remove), { ok: true });
    assertEquals([(await prayersOf(world, ANNA)).asked, await told(world)], [[], []]);
  }),
);

Deno.test(
  "report: a worry hides nothing and leads to nothing; another reason hides it from the reporter; two take it away; one answer, one word in the log, and nobody is told",
  flow(async (world) => {
    await shared(world);
    const seen = async (id: string) => (await prayersOf(world, id)).asked.length;
    const outcomes: unknown[] = [];
    const say = async (id: string, reason: string) => {
      assertEquals(await answered(world, report(reason), id), { ok: true });
      const line = lastLog(world);
      assertEquals(line.groupAction, "report-request");
      outcomes.push(line.reportOutcome);
    };
    await say(STRANGER, "unkind");
    await say(ANNA, "worried");
    await say(ANNA, "worried");
    assertEquals(await seen(ANNA), 1, "a worry hides nothing");
    await say(BEN, "inappropriate");
    assertEquals([await seen(BEN), await seen(CLARA), (await prayersOf(world, ME)).mine.length], [0, 1, 1]);
    await say(CLARA, "spam");
    assertEquals(outcomes, ["invalid", "noted", "already", "noted", "removed"]);
    assertEquals(
      [await seen(ANNA), (await prayersOf(world, ME)).mine],
      [0, []],
      "gone for everyone, its writer included",
    );
    assertEquals(world.friendships.length, 3, "the friendships stay");
    assertEquals(await told(world), []);
  }),
);

// ---- when the two are friends no longer ------------------------------------------------------------------------------------------------
Deno.test(
  "a friendship that ends hides the request at once on both sides, and nobody who left is told of its answer",
  flow(async (world) => {
    await shared(world);
    for (const id of [ANNA, BEN, CLARA]) await answered(world, pray(), id);
    await told(world);
    assertEquals(await answered(world, { action: "remove", userId: ANNA }), { ok: true });
    assertEquals(await answered(world, { action: "block", userId: ME }, BEN), { ok: true });
    for (const id of [ANNA, BEN]) assertEquals((await prayersOf(world, id)).asked, [], id);
    const { mine } = await prayersOf(world, ME);
    assertEquals([mine[0].prayed, mine[0].sharedWith], [[CLARA], 1]);
    await answered(world, answerWith());
    assertEquals((await told(world)).map(([to]) => to), ["clara"]);
    assertEquals(await answered(world, { action: "leave" }), { ok: true });
    assertEquals(rows(world), [0, 0, 0], "leaving Friends takes the requests");
  }),
);

Deno.test(
  "notes: none to a friend who turned Friends' notifications off or has no phone here, and a push that fails changes nothing",
  flow(async (world) => {
    world.friendProfiles.find((row) => row.user_id === ANNA)!.notifications_on = false;
    world.pushTokens.splice(world.pushTokens.findIndex((row) => row.user_id === BEN), 1);
    assertEquals(await answered(world, share()), { ok: true });
    assertEquals((await told(world)).map(([to]) => to), ["clara"]);
    world.friendProfiles.find((row) => row.user_id === ME)!.notifications_on = false;
    assertEquals(await answered(world, pray(), CLARA), { ok: true });
    assertEquals(await told(world), []);
    world.expoQueue.push({ kind: "network" });
    assertEquals(await answered(world, answerWith()), { ok: true });
    await told(world);
    assertEquals(typeof world.prayerRequests[0].answered_at, "string");
    assertEquals(logLines(world).filter((line) => line.reason === "push").at(-1)?.pushFailed, 1);
  }),
);

// ---- the log, the numbers, the words -----------------------------------------------------------------------------------------------------
Deno.test(
  "the log: the action and how it went, and never a word of a request or of its answer, a name or an id",
  flow(async (world) => {
    const did: [Row, string][] = [
      [share(), ME],
      [{ action: "home" }, ANNA],
      [pray(), ANNA],
      [answerWith(LINE), ME],
      [report("worried"), ANNA],
      [{ action: "remove-request", requestId: ONE }, ME],
    ];
    for (const [body, sub] of did) assertEquals((await send(world, body, sub)).status, 200, String(body.action));
    await world.settleBackground();
    const lines = logLines(world);
    assertEquals(
      lines.filter((line) => line.reason !== "push").map((line) => line.groupAction),
      did.map(([body]) => body.action),
    );
    assertEquals(
      lines.filter((line) => line.reason === "push").map((line) => [line.groupAction, line.pushSent]),
      [["share-request", 3], ["pray", 1], ["answer-request", 1]],
    );
    const known = Object.keys(
      blankLogLine({ requestId: "x", status: 200, groupAction: null, kindness: null, reportOutcome: null }),
    );
    const push = ["pushSent", "pushFailed", "pushRemoved", "pushMs"];
    for (const line of lines) {
      assertEquals(Object.keys(line).filter((key) => !known.includes(key) && !push.includes(key)), []);
    }
    const said = world.logs.join("\n");
    for (const word of [ME, ANNA, "Dana", "Annabel", "interview", "job", ONE, "ExponentPushToken", "worried"]) {
      assert(!said.includes(word), `the log says ${word.slice(0, 6)}`);
    }
  }),
);

Deno.test("numbers: the server's are the migration's", () => {
  const sql = Deno.readTextFileSync(new URL("../../migrations/20261225120000_prayer_requests.sql", import.meta.url));
  assert(sql.includes(`char_length(words) between ${PRAYERS.wordsMin} and ${PRAYERS.wordsMax}`));
  assert(sql.includes(`char_length(answer_line) between 1 and ${PRAYERS.lineMax}`));
  assertEquals(sql.split(`interval '${PRAYERS.dayMs / 3_600_000} hours') >= ${PRAYERS.perDay} then`).length, 2);
});

Deno.test("words: each refusal has its code, and a word nobody knows is an error of ours", () => {
  assertEquals(
    [
      refusalFor("share-request", "limit"),
      refusalFor("share-request", "nobody"),
      refusalFor("pray", "invalid"),
      refusalFor("pray", "answered"),
    ]
      .map((error) => error.code),
    ["RATE_LIMITED", "NOT_FOUND", "NOT_FOUND", "NOT_FOUND"],
  );
  for (const said of ["", "shared", "constructor"]) assertEquals(refusalFor("pray", said).code, "INTERNAL", said);
});

Deno.test(
  "a database that fails is an error of ours, shares nothing and tells nobody",
  flow(async (world) => {
    world.fail.groupRpc = 1;
    assertEquals(await refused(world, share()), [500, "INTERNAL"]);
    await shared(world);
    for (const [body, sub] of [[{ action: "home" }, ME], [pray(), ANNA], [report("spam"), ANNA]] as [Row, string][]) {
      world.fail.groupRpc = 1;
      assertEquals(await refused(world, body, sub), [500, "INTERNAL"], String(body.action));
    }
    assertEquals([rows(world), world.friendReports.length, await told(world)], [[1, 3, 0], 0, []]);
  }),
);
