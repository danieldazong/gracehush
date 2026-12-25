import {
  befriend,
  daysAgo,
  seedAsked,
  seedFriend,
  seedHeart,
  seedPhone,
  seedShare,
  withFriendsOn,
} from "../_shared/friends/testing.ts";
import { hoursAgo, logLines, TODAY } from "../_shared/groups/testing.ts";
import { blankLogLine } from "../_shared/log.ts";
import type { FriendShare, FriendsHomeResponse, FriendsRequest } from "../process-entry/contracts.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import { handle } from "./handler.ts";
import { refusalFor } from "./words.ts";

// What friends share, and the bell (prompt 57). A share is a place in the Bible or a plan and never words, so no model is asked about it,
// and neither it nor a heart is told to anyone. The database's own rules (three at a time, the 30 days, who sees whose heart, what the bell
// lists) are proven in supabase/tests/rls_selftest.sql (checks 230 to 241); the fake follows them.

const ME = "user_feed_me";
const ANNA = "user_feed_anna";
const BEN = "user_feed_ben";
const STRANGER = "user_feed_stranger";
const NOWHERE = "9d000000-0000-4000-8000-000000000001";
const JOHN = { book: "JHN", chapter: 3, first: 16, last: 17 };
const PLAN = "short-13";
const BIG_PLAN = "traditional-order";

type Row = Record<string, unknown>;

// Three people in Friends, each with a phone; Anna and Ben are friends of ME (each had asked), the stranger is nobody's.
function flow(work: (world: World) => Promise<void>, options: { on?: boolean } = {}) {
  return async () => {
    const world = installWorld();
    for (const [id, name] of [[ME, "Dana R."], [ANNA, "Annabel"], [BEN, "Benoit"], [STRANGER, "Zoelle"]]) {
      seedFriend(world, id, { display_name: name });
      seedPhone(world, id);
    }
    for (const friend of [ANNA, BEN]) befriend(world, friend, ME, { created_at: daysAgo(40) });
    try {
      if (options.on === false) await work(world);
      else await withFriendsOn(() => work(world));
    } finally {
      await world.settleBackground();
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
const homeOf = async (world: World, sub = ME) =>
  (await answered(world, { action: "home" }, sub)) as unknown as FriendsHomeResponse;
const sharesOf = async (world: World, sub = ME) => (await homeOf(world, sub)).shares;
const bellOf = async (world: World, sub = ME) =>
  (await homeOf(world, sub)).inbox.items.map(({ kind, userId }) => `${userId.slice("user_feed_".length)}:${kind}`);
const heart = (share: Row | string, on = true) => ({
  action: "heart",
  shareId: typeof share === "string" ? share : share.id,
  on,
});

const EVERY: Row[] = [
  { action: "share", verse: JOHN },
  { action: "share", planId: PLAN },
  { action: "remove-share", shareId: NOWHERE },
  { action: "heart", shareId: NOWHERE, on: true },
  { action: "see-inbox", at: "2026-12-25T12:00:00.123456+00:00" },
];

// ---- the door ------------------------------------------------------------------------------------------------------------------------
Deno.test(
  "door: with Friends closed, and for a barred person, nothing is shared, given or marked",
  flow(async (world) => {
    const theirs = seedShare(world, ANNA);
    const before = JSON.stringify([world.friendShares, world.friendProfiles]);
    for (const body of EVERY) assertEquals(await refused(world, body), [503, "FRIENDS_OFF"], String(body.action));
    await withFriendsOn(async () => {
      world.users.find((row) => row.id === ME)!.groups_barred_at = world.now();
      for (const body of [...EVERY, heart(theirs)]) {
        assertEquals(await refused(world, body), [403, "BARRED"], String(body.action));
      }
    });
    assertEquals(JSON.stringify([world.friendShares, world.friendProfiles]), before);
    assertEquals(world.shareHearts, []);
  }, { on: false }),
);

Deno.test(
  "door: a share holds a place or a plan and nothing else: words, both, neither, a place there is not and a plan nobody has are each refused",
  flow(async (world) => {
    const wrong: Row[] = [
      { verse: { ...JOHN, text: "This spoke to me today." } },
      { verse: JOHN, words: "This spoke to me today." },
      { verse: JOHN, note: null },
      { verse: JOHN, planId: PLAN },
      {},
      { verse: null },
      { verse: [JOHN] },
      { verse: "John 3:16" },
      { verse: { ...JOHN, book: "John" } },
      { verse: { ...JOHN, book: 43 } },
      { verse: { ...JOHN, chapter: 22 } },
      { verse: { ...JOHN, chapter: 0 } },
      { verse: { ...JOHN, chapter: "3" } },
      { verse: { ...JOHN, first: 0 } },
      { verse: { ...JOHN, first: 1.5 } },
      { verse: { ...JOHN, first: 18 } },
      { verse: { ...JOHN, last: 177 } },
      { verse: { book: "JHN", chapter: 3, first: 16 } },
      { planId: "no-such-plan" },
      { planId: "Marriage" },
      { planId: 13 },
      { planId: null },
    ];
    for (const fields of wrong) {
      assertEquals(
        await refused(world, { action: "share", ...fields }),
        [400, "INVALID_REQUEST"],
        JSON.stringify(fields),
      );
    }
    for (
      const body of [
        { action: "remove-share", shareId: "one" },
        { action: "heart", shareId: "one", on: true },
        { action: "heart", shareId: NOWHERE },
        { action: "heart", shareId: NOWHERE, on: "yes" },
        ...["", "now", "2026-12-25", "2026-13-25T12:00:00Z", 5, null, undefined].map((at) => ({
          action: "see-inbox",
          at,
        })),
      ]
    ) {
      assertEquals(await refused(world, body), [400, "INVALID_REQUEST"], JSON.stringify(body));
    }
    assertEquals([world.friendShares, world.rpcCalls], [[], []], "the database is not even asked");
  }),
);

// ---- sharing ---------------------------------------------------------------------------------------------------------------------------
Deno.test(
  "share: a verse goes to every friend as its place, and a plan as its id; nobody else sees it, no model reads it and nobody is told",
  flow(async (world) => {
    assertEquals(await answered(world, { action: "share", verse: JOHN }), { ok: true });
    assertEquals(await answered(world, { action: "share", planId: PLAN }), { ok: true });
    assertEquals(await answered(world, { action: "share", planId: BIG_PLAN }, ANNA), { ok: true });
    const of = (shares: FriendShare[]) => shares.map(({ userId, verse, planId }) => [userId, verse, planId]);
    const mine = [[ME, null, PLAN], [ME, JOHN, null]];
    assertEquals(of(await sharesOf(world, BEN)), mine, "Ben is no friend of Anna's");
    assertEquals(of(await sharesOf(world)).length, 3);
    assertEquals(of(await sharesOf(world, STRANGER)), []);
    assertEquals(Object.keys((await sharesOf(world, BEN))[0]).sort(), [
      "hearted",
      "hearts",
      "planId",
      "referenceOnly",
      "shareId",
      "sharedAt",
      "userId",
      "verse",
    ]);
    await world.settleBackground();
    assertEquals(world.expoSent, [], "no notification");
    assertEquals(world.callOrder, [], "no model");
  }),
);

Deno.test(
  "share: someone with no friend, or who is not in Friends, shares with nobody",
  flow(async (world) => {
    world.seedUser("user_feed_out");
    for (const sub of [STRANGER, "user_feed_out"]) {
      assertEquals(await refused(world, { action: "share", verse: JOHN }, sub), [404, "NOT_FOUND"], sub);
      assertEquals(await sharesOf(world, sub), []);
    }
    assertEquals(world.friendShares, []);
  }),
);

Deno.test(
  "share: the same verse again is one share, back on top, and a fourth takes the oldest's place",
  flow(async (world) => {
    const first = seedShare(world, ME, { created_at: daysAgo(3) });
    seedHeart(world, first, ANNA);
    seedShare(world, ME, { first_verse: 1, last_verse: 1, created_at: daysAgo(2) });
    seedShare(world, ME, { plan_id: PLAN, created_at: daysAgo(1) });
    await answered(world, { action: "share", verse: { ...JOHN, first: 16, last: 16 } });
    let mine = await sharesOf(world);
    assertEquals([mine.length, mine[0].shareId, mine[0].hearts], [3, first.id, [ANNA]]);
    await answered(world, { action: "share", verse: JOHN });
    mine = await sharesOf(world);
    assertEquals(mine.map(({ verse, planId }) => planId ?? `${verse?.first}-${verse?.last}`), ["16-17", "16-16", PLAN]);
  }),
);

Deno.test(
  "remove-share: one's own goes for everyone at once, gone already is the same answer, and nobody takes away another's",
  flow(async (world) => {
    const mine = seedShare(world, ME);
    const theirs = seedShare(world, ANNA);
    seedHeart(world, mine, ANNA);
    assertEquals(await answered(world, { action: "remove-share", shareId: theirs.id }), { ok: true });
    assertEquals(await answered(world, { action: "remove-share", shareId: mine.id }), { ok: true });
    assertEquals(await answered(world, { action: "remove-share", shareId: mine.id }), { ok: true });
    assertEquals(world.friendShares.map((row) => row.id), [theirs.id]);
    assertEquals([await sharesOf(world, BEN), world.shareHearts], [[], []]);
  }),
);

// ---- hearts ------------------------------------------------------------------------------------------------------------------------------
Deno.test(
  "heart: a friend gives one and takes it back, and only the one who shared sees whose it is, never a number for anyone else",
  flow(async (world) => {
    const mine = seedShare(world, ME);
    assertEquals(await answered(world, heart(mine), ANNA), { ok: true });
    assertEquals(await answered(world, heart(mine), ANNA), { ok: true });
    assertEquals(await answered(world, heart(mine), BEN), { ok: true });
    assertEquals((await sharesOf(world))[0].hearts?.toSorted(), [ANNA, BEN]);
    const seen = (await sharesOf(world, ANNA))[0];
    assertEquals([seen.hearted, seen.hearts], [true, null]);
    assert(!JSON.stringify(seen).includes(BEN), "a friend never learns who else");
    assertEquals(await answered(world, heart(mine, false), ANNA), { ok: true });
    assertEquals(await answered(world, heart(mine, false), ANNA), { ok: true });
    assertEquals([(await sharesOf(world))[0].hearts, (await sharesOf(world, ANNA))[0].hearted], [[BEN], false]);
    await world.settleBackground();
    assertEquals([world.expoSent, world.callOrder], [[], []], "nobody is told, and no model is asked");
  }),
);

Deno.test(
  "heart: never on one's own, a stranger's, one that is gone or one past its 30 days",
  flow(async (world) => {
    const mine = seedShare(world, ME);
    const strange = seedShare(world, STRANGER);
    const old = seedShare(world, ANNA, { created_at: daysAgo(30) });
    for (const share of [mine, strange, old, NOWHERE]) {
      assertEquals(await refused(world, heart(share)), [404, "NOT_FOUND"]);
    }
    assertEquals(world.shareHearts, []);
  }),
);

Deno.test(
  "a friendship that ends takes the shares and the hearts from both sides at once, and leaving takes them for good",
  flow(async (world) => {
    const mine = seedShare(world, ME);
    seedShare(world, ANNA);
    seedShare(world, BEN);
    for (const friend of [ANNA, BEN]) seedHeart(world, mine, friend);
    assertEquals(await answered(world, { action: "remove", userId: ANNA }), { ok: true });
    assertEquals(await answered(world, { action: "block", userId: ME }, BEN), { ok: true });
    for (const friend of [ANNA, BEN]) assertEquals((await sharesOf(world, friend)).map((row) => row.userId), [friend]);
    assertEquals((await sharesOf(world)).map((row) => [row.userId, row.hearts]), [[ME, []]]);
    assertEquals(await answered(world, { action: "leave" }), { ok: true });
    assertEquals([world.friendShares.map((row) => row.user_id), world.shareHearts], [[ANNA, BEN], []]);
  }),
);

// ---- the few places shown by their reference alone -----------------------------------------------------------------------------------------
Deno.test(
  "a place where someone asks to die, or dies by their own hand, is marked to show its reference alone; every other place shows its words",
  flow(async (world) => {
    const places: [string, number, number, number, boolean][] = [
      ["1KI", 19, 4, 4, true],
      ["1KI", 19, 3, 5, true],
      ["1KI", 19, 5, 8, false],
      ["JOB", 3, 20, 20, true],
      ["PSA", 88, 1, 2, true],
      ["REV", 9, 6, 6, true],
      ["1CO", 13, 4, 7, false],
      ["JHN", 14, 1, 3, false],
      ["PSA", 23, 1, 4, false],
    ];
    for (const [book, chapter, first, last, alone] of places) {
      seedShare(world, ANNA, { book, chapter, first_verse: first, last_verse: last });
      const [share] = await sharesOf(world);
      assertEquals([share.verse, share.referenceOnly], [
        { book, chapter, first, last },
        alone,
      ], `${book} ${chapter}:${first}`);
      world.friendShares.length = 0;
    }
    seedShare(world, ANNA, { plan_id: PLAN });
    assertEquals((await sharesOf(world))[0].referenceOnly, false);
    assertEquals(await answered(world, { action: "share", verse: { book: "1KI", chapter: 19, first: 4, last: 4 } }), {
      ok: true,
    }, "it is shared like any other, and nobody is told anything");
  }),
);

// ---- the bell -------------------------------------------------------------------------------------------------------------------------------
Deno.test(
  "bell: what friends did for this person, newest first, and a line goes when its cause goes",
  flow(async (world) => {
    assertEquals(await bellOf(world), [], "they had asked, so their yes is no news here");
    befriend(world, ME, STRANGER, { created_at: hoursAgo(5) });
    seedAsked(world, "user_feed_new", ME, { created_at: hoursAgo(4) });
    seedFriend(world, "user_feed_new");
    const mine = seedShare(world, ME, { created_at: hoursAgo(9) });
    seedHeart(world, mine, ANNA, { created_at: hoursAgo(2) });
    assertEquals(await bellOf(world), ["anna:hearted", "new:request", "stranger:friend"]);
    await answered(world, {
      action: "share-request",
      requestId: NOWHERE,
      words: "Please pray for my interview on Friday.",
    });
    assertEquals(await bellOf(world, BEN), ["me:asked"]);
    await answered(world, { action: "pray", requestId: NOWHERE, today: TODAY }, BEN);
    assertEquals((await bellOf(world))[0], "ben:prayed");
    await answered(world, { action: "answer-request", requestId: NOWHERE });
    assertEquals([await bellOf(world, BEN), await bellOf(world, ANNA)], [["me:answered"], []]);
    await answered(world, { action: "remove-request", requestId: NOWHERE });
    await answered(world, heart(mine, false), ANNA);
    await answered(world, { action: "answer", userId: "user_feed_new", accept: false });
    assertEquals([await bellOf(world), await bellOf(world, BEN)], [["stranger:friend"], []]);
  }),
);

Deno.test(
  "bell: seen up to the newest line that was shown, to the last digit; it only moves forward, never past now, and for this person alone",
  flow(async (world) => {
    const mine = seedShare(world, ME, { created_at: hoursAgo(9) });
    const at = hoursAgo(2).replace("Z", "456+00:00");
    seedHeart(world, mine, ANNA, { created_at: at });
    const row = world.friendProfiles.find((profile) => profile.user_id === ME)!;
    const others = JSON.stringify(world.friendProfiles.filter((profile) => profile !== row));
    const { inbox } = await homeOf(world);
    assertEquals([inbox.items[0].at, inbox.seenAt], [at, row.inbox_seen_at]);
    assertEquals(await answered(world, { action: "see-inbox", at }), { ok: true });
    assertEquals([row.inbox_seen_at, (await homeOf(world)).inbox.seenAt], [at, at]);
    assertEquals(await answered(world, { action: "see-inbox", at: hoursAgo(3) }), { ok: true });
    assertEquals(row.inbox_seen_at, at, "it never goes back");
    const before = Date.now();
    assertEquals(await answered(world, { action: "see-inbox", at: "2099-01-01T00:00:00Z" }), { ok: true });
    const seen = Date.parse(String(row.inbox_seen_at));
    assert(seen >= before && seen <= Date.now(), "never later than now");
    assertEquals(JSON.stringify(world.friendProfiles.filter((profile) => profile !== row)), others);
  }),
);

Deno.test(
  "bell: someone who is not in Friends has none, and learns nothing of who asked",
  flow(async (world) => {
    world.seedUser("user_feed_out");
    seedAsked(world, ANNA, "user_feed_out");
    const { inbox, waiting, shares } = await homeOf(world, "user_feed_out");
    assertEquals([inbox, waiting, shares], [{ seenAt: null, items: [] }, 1, []]);
    assertEquals(await answered(world, { action: "see-inbox", at: hoursAgo(1) }, "user_feed_out"), { ok: true });
  }),
);

// ---- the log and the words ------------------------------------------------------------------------------------------------------------------
Deno.test(
  "the log: the action and how it went, and never a verse, a plan, a name or an id",
  flow(async (world) => {
    const theirs = seedShare(world, ANNA);
    const did: [Row, number][] = [
      [{ action: "share", verse: JOHN }, 200],
      [{ action: "share", planId: PLAN }, 200],
      [{ action: "share", planId: "no-such-plan" }, 400],
      [{ action: "home" }, 200],
      [heart(theirs), 200],
      [heart(NOWHERE), 404],
      [{ action: "see-inbox", at: hoursAgo(1) }, 200],
      [{ action: "remove-share", shareId: theirs.id }, 200],
    ];
    for (const [body, status] of did) {
      assertEquals((await send(world, body)).status, status, JSON.stringify(body));
    }
    const lines = logLines(world);
    assertEquals(lines.map((line) => line.groupAction), did.map(([body]) => body.action));
    const known = Object.keys(
      blankLogLine({ requestId: "x", status: 200, groupAction: null, kindness: null, reportOutcome: null }),
    );
    for (const line of lines) assertEquals(Object.keys(line).filter((key) => !known.includes(key)), []);
    const said = world.logs.join("\n");
    for (const word of [ME, ANNA, "Annabel", "JHN", "John", PLAN, "no-such-plan", String(theirs.id), NOWHERE]) {
      assert(!said.includes(word), `the log says ${word.slice(0, 6)}`);
    }
  }),
);

Deno.test("words: each refusal has its code, and a word nobody knows is an error of ours", () => {
  assertEquals([refusalFor("share", "nobody").code, refusalFor("heart", "invalid").code], ["NOT_FOUND", "NOT_FOUND"]);
  for (const said of ["", "shared", "ok", "constructor"]) {
    assertEquals(refusalFor("heart", said).code, "INTERNAL", said);
  }
});

Deno.test(
  "a database that fails is an error of ours, and shares and marks nothing",
  flow(async (world) => {
    const theirs = seedShare(world, ANNA);
    for (const body of [{ action: "share", verse: JOHN }, { action: "home" }, heart(theirs)]) {
      world.fail.groupRpc = 1;
      assertEquals(await refused(world, body), [500, "INTERNAL"], String(body.action));
      world.fail.groupRpc = 0;
    }
    assertEquals([world.friendShares.length, world.shareHearts], [1, []]);
  }),
);
