import { FRIENDS } from "../_shared/friends/constants.ts";
import {
  befriend,
  daysAgo,
  seedAsked,
  seedFriend,
  seedLink,
  seedPhone,
  withFriendsOn,
} from "../_shared/friends/testing.ts";
import {
  hoursAgo,
  logLines,
  screenBlocked,
  screenDown,
  screenHeavy,
  screenUncertain,
  seedGroup,
  seedMember,
} from "../_shared/groups/testing.ts";
import { blankLogLine } from "../_shared/log.ts";
import type { FriendsError, FriendsHomeResponse, FriendsRequest } from "../process-entry/contracts.ts";
import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import { handle, makeHandler } from "./handler.ts";
import { refusalFor } from "./words.ts";

// friends (prompt 55): the people someone prays and reads with. The server's switch closes everything but `status`, a person barred
// from the groups can do nothing here, a name for friends passes the two checks every group's words pass, and nothing ever says that
// a person was blocked, barred, reported, removed or passed over. The database's own rules are proven in
// supabase/tests/rls_selftest.sql (checks 197 to 214); the fake follows them (process-entry/testing/fakes.ts). No test writes anything
// heavy: the screening's reply decides.

const ME = "user_friend_me";
const ANNA = "user_friend_anna";
const BEN = "user_friend_ben";
const CLARA = "user_friend_clara";

type Row = Record<string, unknown>;

function flow(work: (world: World) => Promise<void>, options: { on?: boolean } = {}) {
  return async () => {
    const world = installWorld();
    world.seedUser(ME);
    world.clerkUsers.add(ME);
    const saved = { ...timing };
    timing.retryBackoffMs = 1;
    try {
      if (options.on === false) await work(world);
      else await withFriendsOn(() => work(world));
    } finally {
      // A push behind an answer ends inside its own test (prompt 48).
      await world.settleBackground();
      Object.assign(timing, saved);
      world.restore();
    }
  };
}

const send = (world: World, body: FriendsRequest | Row, sub = ME) => post(world, handle, body, { sub });
const json = async (response: Response) => (await response.json()) as Row;
const answered = async (world: World, body: FriendsRequest | Row, sub = ME) => await json(await send(world, body, sub));
const failure = async (response: Response) => {
  const { error } = (await response.json()) as FriendsError;
  return [response.status, error.code] as const;
};
const refused = async (world: World, body: FriendsRequest | Row, sub = ME) =>
  await failure(await send(world, body, sub));
const lastLog = (world: World) => logLines(world).at(-1)!;
const mine = (world: World) => world.friendProfiles.find((row) => row.user_id === ME);
const pairs = (world: World) => world.friendships.map((row) => [row.user_low, row.user_high, row.asked_by]);
const asked = (world: World) => world.friendRequests.map((row) => [row.from_id, row.to_id]);
const pushed = async (world: World) => {
  await world.settleBackground();
  return world.expoSent.map(({ ticket: _ticket, ...message }) => message);
};

// Every action but `status`, each with a body that is right.
const EVERY: Row[] = [
  { action: "home" },
  { action: "set-profile", displayName: "Dana R." },
  { action: "refresh-picture" },
  { action: "new-code" },
  { action: "invite-link" },
  { action: "preview", code: "FRNDAAA2" },
  { action: "ask", code: "FRNDAAA2" },
  { action: "ask", userId: ANNA },
  { action: "answer", userId: ANNA, accept: true },
  { action: "remove", userId: ANNA },
  { action: "block", userId: ANNA },
  { action: "report", userId: ANNA, reason: "spam" },
  { action: "set-notifications", on: false },
  { action: "leave" },
];

// ---- the door ---------------------------------------------------------------------------------------------------------
Deno.test(
  "door: off, `status` says so and reads nothing, and every other action is FRIENDS_OFF",
  flow(async (world) => {
    seedFriend(world, ME);
    world.requests.length = 0;
    assertEquals(await answered(world, { action: "status" }), { enabled: false, joined: false, waiting: 0 });
    assertEquals(world.requests.length, 0);
    for (const body of EVERY) assertEquals(await refused(world, body), [503, "FRIENDS_OFF"], String(body.action));
    assertEquals([world.friendProfiles.length, world.screenCalls.length], [1, 0]);
  }, { on: false }),
);

Deno.test(
  "door: a person barred from the groups can do nothing in Friends, and `status` shows them as not in it",
  flow(async (world) => {
    world.users.find((row) => row.id === ME)!.groups_barred_at = world.now();
    for (const body of EVERY) assertEquals(await refused(world, body), [403, "BARRED"], String(body.action));
    assertEquals(await answered(world, { action: "status" }), { enabled: true, joined: false, waiting: 0 });
    assertEquals([world.friendProfiles.length, world.screenCalls.length], [0, 0]);
  }),
);

Deno.test(
  "door: POST and a session only, one of the known actions, and each field of its shape",
  flow(async (world) => {
    seedFriend(world, ME);
    assertEquals((await handle(new Request("http://friends", { method: "GET" }))).status, 405);
    assertEquals((await handle(new Request("http://friends", { method: "OPTIONS" }))).status, 204);
    assertEquals((await handle(new Request("http://friends", { method: "POST", body: "{}" }))).status, 401);
    const wrong: Row[] = [
      {},
      { action: "find" },
      { action: "post" },
      { action: "set-profile" },
      { action: "set-profile", displayName: "   " },
      { action: "set-profile", displayName: "x".repeat(41) },
      { action: "ask" },
      { action: "ask", code: "FRNDAAA2", userId: ANNA },
      { action: "ask", userId: "two words" },
      { action: "ask", userId: ME },
      { action: "answer", userId: ANNA },
      { action: "answer", userId: ANNA, accept: "yes" },
      { action: "remove" },
      { action: "block", userId: ME },
      { action: "report", userId: ANNA },
      { action: "report", userId: ANNA, reason: "worried" },
      { action: "report", userId: ME, reason: "spam" },
      { action: "set-notifications", on: 1 },
    ];
    for (const body of wrong) assertEquals(await refused(world, body), [400, "INVALID_REQUEST"], JSON.stringify(body));
    assertEquals([world.screenCalls.length, world.friendReports.length, world.userBlocks.length], [0, 0, 0]);
  }),
);

// ---- status and home ----------------------------------------------------------------------------------------------------
Deno.test(
  "status: whether the person is in Friends, and how many wait for them; one who is not in it learns only the number",
  flow(async (world) => {
    for (const id of [ANNA, BEN, CLARA]) seedFriend(world, id);
    assertEquals(await answered(world, { action: "status" }), { enabled: true, joined: false, waiting: 0 });
    seedAsked(world, ANNA, ME);
    seedAsked(world, BEN, ME, { passed_at: world.now() });
    seedAsked(world, CLARA, ME, { created_at: daysAgo(30) });
    assertEquals(await answered(world, { action: "status" }), { enabled: true, joined: false, waiting: 1 });
    const outside = await answered(world, { action: "home" }) as unknown as FriendsHomeResponse;
    assertEquals([outside.me, outside.requests, outside.waiting], [null, [], 1]);
    seedFriend(world, ME);
    assertEquals(await answered(world, { action: "status" }), { enabled: true, joined: true, waiting: 1 });
  }),
);

Deno.test(
  "home: the person's own name and code, their friends by name, who asked them, and the people they asked, passed over or not",
  flow(async (world) => {
    seedFriend(world, ME, { display_name: "Dana R.", code: "FRNDMEM2" });
    seedFriend(world, ANNA, { display_name: "anna K.", picture_url: "https://img.clerk.com/anna", code: "FRNDANN2" });
    seedFriend(world, BEN, { display_name: "Ben", code: "FRNDBEN2" });
    seedFriend(world, CLARA, { display_name: "Clara", code: "FRNDCCC2" });
    const older = befriend(world, BEN, ME, { created_at: daysAgo(40) });
    const newer = befriend(world, ME, ANNA, { created_at: daysAgo(2) });
    const waits = seedAsked(world, CLARA, ME);
    world.seedUser("user_friend_dora");
    seedAsked(world, ME, "user_friend_dora", { passed_at: world.now() });
    const response = await send(world, { action: "home" });
    const text = await response.text();
    assertEquals(JSON.parse(text), {
      me: { displayName: "Dana R.", pictureUrl: null, code: "FRNDMEM2", notificationsOn: true },
      friends: [
        { userId: ANNA, displayName: "anna K.", pictureUrl: "https://img.clerk.com/anna", since: newer.created_at },
        { userId: BEN, displayName: "Ben", pictureUrl: null, since: older.created_at },
      ],
      requests: [{ userId: CLARA, displayName: "Clara", pictureUrl: null, askedAt: waits.created_at }],
      waiting: 1,
      asked: ["user_friend_dora"],
      prayers: { asked: [], mine: [] },
      shares: [],
      // Anna said yes to this person's request; Ben had asked himself, so his yes is no news.
      inbox: {
        seenAt: world.friendProfiles[0].inbox_seen_at,
        items: [
          { kind: "request", userId: CLARA, at: waits.created_at },
          { kind: "friend", userId: ANNA, at: newer.created_at },
        ],
      },
    });
    // Another person's code never leaves the server.
    for (const code of ["FRNDANN2", "FRNDBEN2", "FRNDCCC2"]) assert(!text.includes(code), "another person's code");
  }),
);

// ---- the name -------------------------------------------------------------------------------------------------------------
Deno.test(
  "set-profile: a first name is screened, then kept with a code and the picture from Clerk",
  flow(async (world) => {
    world.clerkImages.set(ME, { has_image: true, image_url: "https://img.clerk.com/dana" });
    const response = await post(
      world,
      makeHandler({ makeCode: () => "FRNDMEM2" }),
      { action: "set-profile", displayName: "  Dana R.  " },
      { sub: ME },
    );
    assertEquals([response.status, await json(response)], [200, { ok: true }]);
    assertEquals(world.callOrder, ["screening"], "no model judges a name");
    assertEquals(world.friendProfiles.map(({ created_at: _at, inbox_seen_at: _seen, ...row }) => row), [{
      user_id: ME,
      display_name: "Dana R.",
      picture_url: "https://img.clerk.com/dana",
      code: "FRNDMEM2",
      notifications_on: true,
    }]);
    const line = lastLog(world);
    assertEquals([line.groupAction, line.screen, line.kindness, line.status], ["set-profile", "clear", null, 200]);
  }),
);

Deno.test(
  "set-profile: a heavy name answers its writer alone and is kept nowhere, neither as a first name nor as a new one",
  flow(async (world) => {
    world.screenQueue.push(screenHeavy("abuse"), screenUncertain(), screenBlocked());
    const heavy = { action: "set-profile", displayName: "A name" };
    assertEquals(await answered(world, heavy), { heavy: true, helpKind: "abuse" });
    assertEquals(world.friendProfiles.length, 0);
    seedFriend(world, ME, { display_name: "Dana R." });
    for (let time = 0; time < 2; time += 1) {
      assertEquals(await answered(world, heavy), { heavy: true, helpKind: "crisis" });
    }
    assertEquals([mine(world)?.display_name, world.kindnessCalls.length], ["Dana R.", 0]);
    for (const line of logLines(world)) assertEquals([line.groupAction, line.screen], ["set-profile", "crisis"]);
  }),
);

Deno.test(
  "set-profile: a word of the list, and a screening with no answer, keep nothing",
  flow(async (world) => {
    const name = { action: "set-profile", displayName: "A name" };
    assertEquals(await answered(world, { ...name, displayName: "Wanker" }), { refused: true });
    world.screenQueue.push(...screenDown());
    assertEquals(await refused(world, name), [503, "AI_UNAVAILABLE"]);
    assertEquals([world.friendProfiles.length, world.kindnessCalls.length], [0, 0]);
  }),
);

Deno.test(
  "set-profile: the same name again asks no model, and a new name changes the name alone",
  flow(async (world) => {
    seedFriend(world, ME, { display_name: "Dana R.", code: "FRNDMEM2", picture_url: "https://img.clerk.com/dana" });
    assertEquals(await answered(world, { action: "set-profile", displayName: "Dana R. " }), { ok: true });
    assertEquals([world.screenCalls.length, world.kindnessCalls.length], [0, 0]);
    assertEquals(await answered(world, { action: "set-profile", displayName: "Dana" }), { ok: true });
    const { display_name, code, picture_url } = mine(world)!;
    assertEquals([display_name, code, picture_url], ["Dana", "FRNDMEM2", "https://img.clerk.com/dana"]);
    assertEquals([world.screenCalls.length, world.clerkCalls.length], [1, 0]);
  }),
);

Deno.test(
  "set-profile: a code another person has is drawn again, three times at most; a picture Clerk cannot give is none",
  flow(async (world) => {
    seedFriend(world, ANNA, { code: "TAKEN234" });
    world.clerkQueue.push({ kind: "network" });
    const draws = ["TAKEN234", "FRESH567"];
    const name = { action: "set-profile", displayName: "Dana R." };
    const first = await post(world, makeHandler({ makeCode: () => draws.shift()! }), name, { sub: ME });
    assertEquals([first.status, mine(world)?.code, mine(world)?.picture_url], [200, "FRESH567", null]);
    world.friendProfiles.splice(world.friendProfiles.indexOf(mine(world)!), 1);
    let drawn = 0;
    const always = makeHandler({
      makeCode: () => {
        drawn += 1;
        return "TAKEN234";
      },
    });
    assertEquals(await failure(await post(world, always, name, { sub: ME })), [500, "INTERNAL"]);
    assertEquals([drawn, mine(world)], [3, undefined]);
  }),
);

Deno.test(
  "set-profile: a second tap that comes while the first is on its way sets the name on the one row",
  flow(async (world) => {
    // The first request reads that there is no row, and another one makes it before this one does.
    world.afterRest = (table, request) => {
      if (table !== "friend_profiles" || request.method !== "GET") return;
      world.afterRest = null;
      seedFriend(world, ME, { display_name: "Dana", code: "FRNDMEM2" });
    };
    assertEquals(await answered(world, { action: "set-profile", displayName: "Dana R." }), { ok: true });
    assertEquals(world.friendProfiles.map((row) => [row.display_name, row.code]), [["Dana R.", "FRNDMEM2"]]);
  }),
);

Deno.test(
  "refresh-picture and new-code: the picture as Clerk has it now, a new code in place of the old one, and nothing for a person not in Friends",
  flow(async (world) => {
    assertEquals(await refused(world, { action: "new-code" }), [404, "NOT_FOUND"]);
    seedFriend(world, ME, { code: "FRNDMEM2" });
    seedFriend(world, ANNA, { code: "TAKEN234" });
    world.clerkImages.set(ME, { has_image: true, image_url: "https://img.clerk.com/new" });
    assertEquals(await answered(world, { action: "refresh-picture" }), { pictureUrl: "https://img.clerk.com/new" });
    assertEquals(mine(world)?.picture_url, "https://img.clerk.com/new");
    world.clerkQueue.push({ kind: "network" });
    assertEquals(await refused(world, { action: "refresh-picture" }), [500, "INTERNAL"]);
    assertEquals(mine(world)?.picture_url, "https://img.clerk.com/new", "Clerk that cannot be read changes nothing");

    const draws = ["TAKEN234", "FRESH567"];
    const response = await post(world, makeHandler({ makeCode: () => draws.shift()! }), { action: "new-code" }, {
      sub: ME,
    });
    assertEquals(await json(response), { code: "FRESH567" });
    assertEquals(await refused(world, { action: "preview", code: "FRNDMEM2" }, ANNA), [404, "INVITE_INVALID"]);
    assertEquals((await answered(world, { action: "preview", code: "FRESH567" }, ANNA)).state, "none");
    assertEquals(world.friendProfiles.find((row) => row.user_id === ANNA)?.code, "TAKEN234");
  }),
);

// ---- a code -----------------------------------------------------------------------------------------------------------------
Deno.test(
  "preview: a code shows its person's name and picture and what is between the two, for someone not in Friends yet as well",
  flow(async (world) => {
    seedFriend(world, ANNA, { display_name: "Anna", picture_url: "https://img.clerk.com/anna", code: "FRNDANN2" });
    const look = async (code = "FRNDANN2", sub = ME) => await answered(world, { action: "preview", code }, sub);
    assertEquals(await look(), {
      displayName: "Anna",
      pictureUrl: "https://img.clerk.com/anna",
      state: "none",
      invited: false,
    });
    seedFriend(world, ME, { code: "FRNDMEM2" });
    assertEquals((await look(" frndann2 ")).state, "none", "as a person types it");
    assertEquals((await look("FRNDMEM2")).state, "self");
    // Anna asked first: that is hers to have done, and the person says yes by asking.
    const theirs = seedAsked(world, ANNA, ME);
    assertEquals((await look()).state, "none");
    world.friendRequests.splice(world.friendRequests.indexOf(theirs), 1);
    const own = seedAsked(world, ME, ANNA, { passed_at: world.now() });
    assertEquals((await look()).state, "waiting", "passed over, and not told");
    own.created_at = daysAgo(30);
    assertEquals((await look()).state, "none", "the request ended");
    befriend(world, ME, ANNA);
    assertEquals((await look()).state, "friends");
  }),
);

Deno.test(
  "a code nobody has, a block either way and a barred person answer alike, in the preview and when asked",
  flow(async (world) => {
    seedFriend(world, ME);
    seedFriend(world, ANNA, { code: "FRNDANN2" });
    seedFriend(world, BEN, { code: "FRNDBEN2" });
    seedFriend(world, CLARA, { code: "FRNDCCC2" });
    const block = (blocker_id: string, blocked_id: string) =>
      world.userBlocks.push({ blocker_id, blocked_id, blocked_name: "x", created_at: world.now() });
    block(ME, ANNA);
    block(BEN, ME);
    // The bar takes Clara's row away (the migration's trigger).
    world.friendProfiles.splice(world.friendProfiles.findIndex((row) => row.user_id === CLARA), 1);
    const answers = new Set<string>();
    for (const code of ["FRNDXXX9", "FRNDANN2", "FRNDBEN2", "FRNDCCC2", "not a code", ""]) {
      for (const action of ["preview", "ask"]) {
        const response = await send(world, { action, code });
        const { error } = (await response.json()) as FriendsError;
        answers.add(JSON.stringify([response.status, error.code, error.message]));
      }
    }
    assertEquals([...answers].length, 1, "one answer for all of them");
    assert([...answers][0].includes("INVITE_INVALID"));
    assertEquals([asked(world), (await pushed(world)).length], [[], 0]);
  }),
);

// ---- asking -------------------------------------------------------------------------------------------------------------------
Deno.test(
  "ask by a code: it asks once, and tells the person asked with the name alone",
  flow(async (world) => {
    seedFriend(world, ME, { display_name: "Dana R.", code: "FRNDMEM2" });
    seedFriend(world, ANNA, { code: "FRNDANN2" });
    const phone = seedPhone(world, ANNA);
    assertEquals(await answered(world, { action: "ask", code: "frndann2" }), { state: "asked" });
    assertEquals(asked(world), [[ME, ANNA]]);
    assertEquals(await pushed(world), [{
      to: phone,
      body: "Dana R. would like to be friends.",
      sound: "default",
      threadId: "friends",
      data: { kind: "friend_request" },
    }]);
    assertEquals(await answered(world, { action: "ask", code: "FRNDANN2" }), { state: "asked" });
    assertEquals(
      [asked(world).length, (await pushed(world)).length],
      [1, 1],
      "asked again: nothing more, and no second note",
    );
  }),
);

Deno.test(
  "ask by a person: only a member of a group both are in now, and one who is not in Friends yet is told nothing",
  flow(async (world) => {
    seedFriend(world, ME);
    const group = seedGroup(world, ME);
    seedMember(world, String(group.id), ANNA);
    seedPhone(world, ANNA);
    seedMember(world, String(group.id), BEN, { left_at: hoursAgo(1) });
    seedFriend(world, CLARA);
    assertEquals(await answered(world, { action: "ask", userId: ANNA }), { state: "asked" });
    assertEquals((await pushed(world)).length, 0);
    for (const userId of [BEN, CLARA, "user_nobody"]) {
      assertEquals(await refused(world, { action: "ask", userId }), [404, "NOT_FOUND"], userId);
    }
    assertEquals(asked(world), [[ME, ANNA]]);
  }),
);

Deno.test(
  "ask: without a name for friends, or one's own code, is a bad request that asks nobody",
  flow(async (world) => {
    seedFriend(world, ANNA, { code: "FRNDANN2" });
    assertEquals(await refused(world, { action: "ask", code: "FRNDANN2" }), [400, "INVALID_REQUEST"]);
    seedFriend(world, ME, { code: "FRNDMEM2" });
    assertEquals(await refused(world, { action: "ask", code: "FRNDMEM2" }), [400, "INVALID_REQUEST"]);
    assertEquals(world.friendRequests.length, 0);
  }),
);

Deno.test(
  "ask: the one who asks back makes them friends, says that it did, and tells the one who asked first",
  flow(async (world) => {
    seedFriend(world, ME, { display_name: "Dana R." });
    seedFriend(world, ANNA, { code: "FRNDANN2" });
    const phone = seedPhone(world, ANNA);
    // Also after "Not now": asking back later is a yes.
    seedAsked(world, ANNA, ME, { passed_at: world.now() });
    assertEquals(await answered(world, { action: "ask", code: "FRNDANN2" }), { state: "friends", made: true });
    assertEquals([pairs(world), asked(world)], [[[ANNA, ME, ANNA]], []]);
    assertEquals(await pushed(world), [{
      to: phone,
      body: "Dana R. is now your friend.",
      sound: "default",
      threadId: "friends",
      data: { kind: "friend_accepted" },
    }]);
    assertEquals(await answered(world, { action: "ask", code: "FRNDANN2" }), { state: "friends", made: false });
    assertEquals([pairs(world).length, (await pushed(world)).length], [1, 1]);
  }),
);

Deno.test(
  "ask and answer: closed by reports, too many friends on either side, and twenty requests waiting, each by its own code",
  flow(async (world) => {
    const me = () => world.users.find((row) => row.id === ME)!;
    seedFriend(world, ME);
    seedFriend(world, ANNA, { code: "FRNDANN2" });
    me().friends_closed_at = world.now();
    assertEquals(await refused(world, { action: "ask", code: "FRNDANN2" }), [403, "FRIENDS_CLOSED"]);
    me().friends_closed_at = null;
    for (let n = 0; n < FRIENDS.requests; n += 1) {
      world.seedUser(`user_many_${n}`);
      seedAsked(world, ME, `user_many_${n}`);
    }
    assertEquals(await refused(world, { action: "ask", code: "FRNDANN2" }), [429, "RATE_LIMITED"]);
    world.friendRequests.length = 0;
    for (let n = 0; n < FRIENDS.friends; n += 1) {
      seedFriend(world, `user_many_${n}`);
      befriend(world, ME, `user_many_${n}`);
    }
    assertEquals(await refused(world, { action: "ask", code: "FRNDANN2" }), [409, "FRIENDS_FULL"]);
    seedAsked(world, ANNA, ME);
    assertEquals(await refused(world, { action: "answer", userId: ANNA, accept: true }), [409, "FRIENDS_FULL"]);
    assertEquals([world.friendships.length, (await pushed(world)).length], [FRIENDS.friends, 0]);
  }),
);

// ---- a link, accepted once (2026-12-31) -------------------------------------------------------------------------------------
Deno.test(
  "a link: each share makes one of its own; whoever accepts first is a friend at once and the sender is told, with nothing to answer",
  flow(async (world) => {
    seedFriend(world, ANNA, { display_name: "Anna", code: "FRNDANN2" });
    seedFriend(world, ME, { display_name: "Dana R." });
    const phone = seedPhone(world, ANNA);
    const first = (await answered(world, { action: "invite-link" }, ANNA)).code;
    const second = (await answered(world, { action: "invite-link" }, ANNA)).code;
    assertEquals(new Set([first, second, "FRNDANN2"]).size, 3, "never the person's own code");
    assertEquals(await answered(world, { action: "preview", code: first }), {
      displayName: "Anna",
      pictureUrl: null,
      state: "none",
      invited: true,
    });
    assertEquals([pairs(world), asked(world)], [[], []], "looking makes nobody friends");
    assertEquals(await answered(world, { action: "ask", code: first }), { state: "friends", made: true });
    assertEquals([pairs(world), asked(world)], [[[ANNA, ME, ANNA]], []]);
    assertEquals((await pushed(world)).map((note) => [note.to, note.body, note.data]), [
      [phone, "Dana R. is now your friend.", { kind: "friend_accepted" }],
    ]);
    const theirs = (await answered(world, { action: "home" }, ANNA)) as unknown as FriendsHomeResponse;
    assertEquals([theirs.friends.map((one) => one.userId), theirs.requests, theirs.waiting], [[ME], [], 0]);
    assertEquals(theirs.inbox.items.map((line) => [line.kind, line.userId]), [["friend", ME]]);
    // The answer was lost, or the link is opened again.
    assertEquals(await answered(world, { action: "ask", code: first }), { state: "friends", made: false });
    assertEquals((await answered(world, { action: "preview", code: first })).state, "friends");
    assertEquals((await pushed(world)).length, 1);
  }),
);

Deno.test(
  "a link that was used, is past its 30 days or was ended is a code nobody has; a friend removed cannot come back by it",
  flow(async (world) => {
    seedFriend(world, ME);
    seedFriend(world, ANNA);
    seedFriend(world, BEN);
    seedLink(world, ANNA, { code: "FRNDXXX2", used_by: BEN });
    seedLink(world, ANNA, { code: "FRNDXXX3", used_by: ME });
    seedLink(world, ANNA, { code: "FRNDXXX4", created_at: daysAgo(30) });
    seedLink(world, ANNA, { code: "FRNDXXX5" });
    await answered(world, { action: "new-code" }, ANNA);
    assertEquals(
      world.friendLinks.map((row) => row.code),
      ["FRNDXXX2", "FRNDXXX3"],
      "a new code ends the unused",
    );
    for (const code of ["FRNDXXX2", "FRNDXXX3", "FRNDXXX4", "FRNDXXX5"]) {
      for (const action of ["preview", "ask"]) {
        assertEquals(await refused(world, { action, code }), [404, "INVITE_INVALID"], `${action} ${code}`);
      }
    }
    assertEquals([pairs(world), asked(world), (await pushed(world)).length], [[], [], 0]);
  }),
);

Deno.test(
  "a link: one's own is one's own, a block closes it, it needs a name for friends, and a request already waiting ends with it",
  flow(async (world) => {
    seedFriend(world, ANNA, { code: "FRNDANN2" });
    seedLink(world, ANNA, { code: "FRNDXXX2" });
    assertEquals((await answered(world, { action: "preview", code: "FRNDXXX2" }, ANNA)).state, "self");
    assertEquals(await refused(world, { action: "ask", code: "FRNDXXX2" }), [400, "INVALID_REQUEST"], "no name yet");
    seedFriend(world, ME);
    world.userBlocks.push({ blocker_id: ANNA, blocked_id: ME, blocked_name: "x", created_at: world.now() });
    assertEquals(await refused(world, { action: "preview", code: "FRNDXXX2" }), [404, "INVITE_INVALID"]);
    assertEquals(await refused(world, { action: "ask", code: "FRNDXXX2" }), [404, "INVITE_INVALID"]);
    world.userBlocks.length = 0;
    seedAsked(world, ME, ANNA);
    assertEquals(
      (await answered(world, { action: "preview", code: "FRNDXXX2" })).state,
      "none",
      "there is a yes to give",
    );
    assertEquals((await answered(world, { action: "preview", code: "FRNDANN2" })).state, "waiting");
    assertEquals(await answered(world, { action: "ask", code: "FRNDXXX2" }), { state: "friends", made: true });
    assertEquals(asked(world), []);
  }),
);

Deno.test(
  "a link is made only by someone in Friends, not closed by reports, with room for a friend, twenty in a day, and with a code nobody holds",
  flow(async (world) => {
    const make = { action: "invite-link" };
    assertEquals(await refused(world, make), [404, "NOT_FOUND"]);
    seedFriend(world, ME, { code: "FRNDMEM2" });
    const me = world.users.find((row) => row.id === ME)!;
    me.friends_closed_at = world.now();
    assertEquals(await refused(world, make), [403, "FRIENDS_CLOSED"]);
    me.friends_closed_at = null;
    for (let n = 0; n < FRIENDS.linksPerDay - 1; n += 1) seedLink(world, ME, n % 2 ? {} : { used_by: ANNA });
    seedLink(world, ME, { created_at: daysAgo(2) });
    const codes = ["FRNDMEM2", "FRNDNEW2"];
    const draws = makeHandler({ makeCode: () => codes.shift() ?? "FRNDMEM2" });
    assertEquals(
      await json(await post(world, draws, make, { sub: ME })),
      { code: "FRNDNEW2" },
      "a taken code is drawn again",
    );
    assertEquals(await refused(world, make), [429, "RATE_LIMITED"]);
    world.friendLinks.length = 0;
    assertEquals(await failure(await post(world, draws, make, { sub: ME })), [500, "INTERNAL"], "never a free one");
    for (let n = 0; n < FRIENDS.friends; n += 1) {
      seedFriend(world, `user_many_${n}`);
      befriend(world, ME, `user_many_${n}`);
    }
    assertEquals(await refused(world, make), [409, "FRIENDS_FULL"]);
    assertEquals(world.friendLinks.length, 0);
  }),
);

// ---- answering ----------------------------------------------------------------------------------------------------------------
Deno.test(
  "answer: a yes makes them friends once and tells the one who asked; a request that is gone is NOT_FOUND",
  flow(async (world) => {
    seedFriend(world, ME, { display_name: "Dana R." });
    seedFriend(world, ANNA);
    seedPhone(world, ANNA);
    seedPhone(world, ME);
    seedAsked(world, ANNA, ME);
    assertEquals(await answered(world, { action: "answer", userId: ANNA, accept: true }), {
      state: "friends",
      made: true,
    });
    assertEquals([pairs(world), asked(world)], [[[ANNA, ME, ANNA]], []]);
    assertEquals((await pushed(world)).map((note) => [note.body, note.data]), [
      ["Dana R. is now your friend.", { kind: "friend_accepted" }],
    ]);
    assertEquals(await answered(world, { action: "answer", userId: ANNA, accept: true }), {
      state: "friends",
      made: false,
    });
    assertEquals(await refused(world, { action: "answer", userId: BEN, accept: true }), [404, "NOT_FOUND"]);
    assertEquals((await pushed(world)).length, 1);
  }),
);

Deno.test(
  'answer: "Not now" is told to nobody, and the one who asked still reads that they asked',
  flow(async (world) => {
    seedFriend(world, ME);
    seedFriend(world, ANNA);
    seedPhone(world, ANNA);
    seedAsked(world, ANNA, ME);
    assertEquals(await answered(world, { action: "answer", userId: ANNA, accept: false }), { state: "passed" });
    assertEquals([pairs(world).length, (await pushed(world)).length], [0, 0]);
    assertEquals((await answered(world, { action: "status" })).waiting, 0);
    assertEquals((await answered(world, { action: "home" }, ANNA)).asked, [ME]);
    assertEquals(await refused(world, { action: "answer", userId: ANNA, accept: true }), [404, "NOT_FOUND"]);
  }),
);

Deno.test(
  'answer: one who is not in Friends yet may say "Not now", and yes only once they have a name',
  flow(async (world) => {
    seedFriend(world, ANNA);
    seedAsked(world, ANNA, ME);
    assertEquals(await refused(world, { action: "answer", userId: ANNA, accept: true }), [400, "INVALID_REQUEST"]);
    assertEquals(await answered(world, { action: "answer", userId: ANNA, accept: false }), { state: "passed" });
  }),
);

// ---- the notes ------------------------------------------------------------------------------------------------------------------
Deno.test(
  "notes: none to a person who turned them off or has no phone here; one switch, and the person's own",
  flow(async (world) => {
    seedFriend(world, ME);
    seedFriend(world, ANNA, { code: "FRNDANN2" });
    assertEquals(await answered(world, { action: "ask", code: "FRNDANN2" }), { state: "asked" });
    assertEquals((await pushed(world)).length, 0, "no phone");
    seedPhone(world, ANNA);
    seedPhone(world, ME);
    assertEquals(await answered(world, { action: "set-notifications", on: false }, ANNA), { ok: true });
    assertEquals(world.friendProfiles.map((row) => [row.user_id, row.notifications_on]), [[ME, true], [ANNA, false]]);
    world.friendRequests.length = 0;
    assertEquals(await answered(world, { action: "ask", code: "FRNDANN2" }), { state: "asked" });
    assertEquals((await pushed(world)).length, 0, "turned off");
    assertEquals(await answered(world, { action: "answer", userId: ME, accept: true }, ANNA), {
      state: "friends",
      made: true,
    });
    assertEquals((await pushed(world)).length, 1, "the other person's switch is their own");
  }),
);

// ---- ending it ------------------------------------------------------------------------------------------------------------------
Deno.test(
  "remove: the friendship goes for both and nobody is told; for anyone else the answer is the same",
  flow(async (world) => {
    for (const id of [ME, ANNA, BEN]) seedFriend(world, id);
    seedPhone(world, ANNA);
    befriend(world, ANNA, ME);
    befriend(world, ANNA, BEN);
    assertEquals(await answered(world, { action: "remove", userId: ANNA }), { ok: true });
    assertEquals(pairs(world), [[ANNA, BEN, ANNA]]);
    assertEquals(await answered(world, { action: "remove", userId: ANNA }), { ok: true });
    assertEquals(await answered(world, { action: "remove", userId: "user_nobody" }), { ok: true });
    assertEquals([pairs(world).length, world.userBlocks.length, (await pushed(world)).length], [1, 0, 0]);
  }),
);

Deno.test(
  "block: a friend or a person who asked, kept with their name, ends what is between the two; a stranger is left alone; one answer",
  flow(async (world) => {
    seedFriend(world, ME);
    seedFriend(world, ANNA, { display_name: "Anna" });
    seedFriend(world, BEN, { display_name: "Ben" });
    seedFriend(world, CLARA);
    seedPhone(world, ANNA);
    befriend(world, ME, ANNA);
    seedAsked(world, BEN, ME);
    seedAsked(world, ME, CLARA);
    for (const userId of [ANNA, BEN, CLARA, "user_nobody", ANNA]) {
      assertEquals(await answered(world, { action: "block", userId }), { ok: true }, userId);
    }
    assertEquals(world.userBlocks.map((row) => [row.blocker_id, row.blocked_id, row.blocked_name]), [
      [ME, ANNA, "Anna"],
      [ME, BEN, "Ben"],
    ]);
    assertEquals([pairs(world), asked(world), (await pushed(world)).length], [[], [[ME, CLARA]], 0]);
  }),
);

Deno.test(
  "report: ends and blocks for the reporter, acts by the fixed rules, answers the same whatever it did, and the log has its one word",
  flow(async (world) => {
    const reporters = [ME, ANNA, BEN, CLARA];
    const person = "user_friend_person";
    for (const id of [...reporters, person]) seedFriend(world, id, { display_name: "Pat" });
    seedPhone(world, person);
    for (const id of reporters) befriend(world, person, id);
    seedAsked(world, person, "user_friend_dora");
    const outcomes: unknown[] = [];
    const report = async (sub: string) => {
      assertEquals(await answered(world, { action: "report", userId: person, reason: "unkind" }, sub), { ok: true });
      const line = lastLog(world);
      outcomes.push(line.reportOutcome);
      assertEquals(line.groupAction, "report");
    };
    await report("user_friend_stranger");
    await report(ME);
    assertEquals(pairs(world).length, 3);
    assertEquals(world.userBlocks.map((row) => [row.blocker_id, row.blocked_id, row.blocked_name]), [[
      ME,
      person,
      "Pat",
    ]]);
    await report(ANNA);
    assertEquals([asked(world), pairs(world).length], [[], 2], "closed: their requests end, their other friends stay");
    // What came before the closing is older than it.
    for (const row of world.friendReports) row.created_at = daysAgo(2);
    await report(BEN);
    await report(CLARA);
    assertEquals(outcomes, ["invalid", "noted", "closed", "noted", "barred"]);
    assertEquals(world.friendProfiles.some((row) => row.user_id === person), false);
    assertEquals((await pushed(world)).length, 0, "nobody is told");
  }),
);

Deno.test(
  "leave: everything of the person's in Friends goes, with the requests either way, and nobody else loses anything",
  flow(async (world) => {
    for (const id of [ME, ANNA, BEN, CLARA]) seedFriend(world, id);
    seedPhone(world, ANNA);
    befriend(world, ME, ANNA);
    befriend(world, ANNA, BEN);
    seedAsked(world, CLARA, ME);
    seedAsked(world, ME, BEN);
    seedAsked(world, CLARA, BEN);
    assertEquals(await answered(world, { action: "leave" }), { ok: true });
    assertEquals([pairs(world), asked(world)], [[[ANNA, BEN, ANNA]], [[CLARA, BEN]]]);
    assertEquals(world.friendProfiles.map((row) => row.user_id), [ANNA, BEN, CLARA]);
    assertEquals(await answered(world, { action: "status" }), { enabled: true, joined: false, waiting: 0 });
    assertEquals((await pushed(world)).length, 0);
    assertEquals(await answered(world, { action: "leave" }), { ok: true }, "a second time as well");
  }),
);

// ---- the log and the numbers ------------------------------------------------------------------------------------------------------
Deno.test(
  "the log: the action and how it went, and never a name, a code or an id",
  flow(async (world) => {
    world.clerkImages.set(ME, { has_image: true, image_url: "https://img.clerk.com/dana" });
    seedFriend(world, ANNA, { display_name: "Annabel", code: "FRNDANN2" });
    seedPhone(world, ANNA);
    const did = [
      { action: "status" },
      { action: "set-profile", displayName: "Dana R." },
      { action: "home" },
      { action: "refresh-picture" },
      { action: "new-code" },
      { action: "preview", code: "FRNDANN2" },
      { action: "ask", code: "FRNDANN2" },
      { action: "remove", userId: ANNA },
      { action: "set-notifications", on: true },
      { action: "leave" },
    ];
    for (const body of did) assertEquals((await send(world, body)).status, 200, body.action);
    const code = String(mine(world)?.code ?? "FRNDMEM2");
    await world.settleBackground();
    const lines = logLines(world);
    assertEquals(
      lines.filter((line) => line.reason !== "push").map((line) => line.groupAction),
      did.map((body) => body.action),
    );
    for (const line of lines) {
      const known = Object.keys(
        blankLogLine({ requestId: "x", status: 200, groupAction: null, kindness: null, reportOutcome: null }),
      );
      const push = ["pushSent", "pushFailed", "pushRemoved", "pushMs"];
      assertEquals(Object.keys(line).filter((key) => !known.includes(key) && !push.includes(key)), []);
    }
    const said = world.logs.join("\n");
    for (const word of [ME, ANNA, "Dana", "Annabel", "FRNDANN2", code, "img.clerk.com", "ExponentPushToken"]) {
      assert(!said.includes(word), `the log says ${word.slice(0, 6)}`);
    }
  }),
);

Deno.test("numbers: the server's are the migration's", () => {
  const sql = Deno.readTextFileSync(new URL("../../migrations/20261224210000_friends.sql", import.meta.url));
  const times = (text: string) => sql.split(text).length - 1;
  assertEquals([times(`>= ${FRIENDS.friends}`) > 0, times(">= 1") - times(`>= ${FRIENDS.friends}`)], [true, 0]);
  assertEquals(times(`>= ${FRIENDS.requests} then return 'limit'`), 1);
  assertEquals(times("interval '") - times("interval '7 days'"), times(`interval '${FRIENDS.requestDays} days'`));
  assertEquals(times(`limit ${FRIENDS.requestsShown})`), 1);
  assert(sql.includes(`char_length(display_name) between 1 and ${FRIENDS.nameMax}`));
  // The links' migration, which writes ask_friend again.
  const links = Deno.readTextFileSync(new URL("../../migrations/20261231210000_friend_links.sql", import.meta.url));
  const said = (text: string) => links.split(text).length - 1;
  assertEquals(said(">= 1"), said(`>= ${FRIENDS.friends}`));
  assertEquals(said(`>= ${FRIENDS.requests} then return 'limit'`), 1);
  assertEquals(said(`>= ${FRIENDS.linksPerDay} then\n    return 'limit'`), 1);
  assertEquals(FRIENDS.linkDays, FRIENDS.requestDays);
  assertEquals(said("interval '") - said("interval '24 hours'"), said(`interval '${FRIENDS.linkDays} days'`));
});

Deno.test("words: each refusal has its code, and a word nobody knows is an error of ours", () => {
  assertEquals(refusalFor("ask-code", "invalid").code, "INVITE_INVALID");
  assertEquals(refusalFor("ask-member", "invalid").code, "NOT_FOUND");
  assertEquals(refusalFor("answer", "gone").code, "NOT_FOUND");
  for (const rpc of ["ask-code", "ask-member"] as const) {
    assertEquals(
      ["self", "no_profile", "closed", "full", "limit"].map((said) => refusalFor(rpc, said).code),
      ["INVALID_REQUEST", "INVALID_REQUEST", "FRIENDS_CLOSED", "FRIENDS_FULL", "RATE_LIMITED"],
    );
  }
  for (const said of ["", "maybe", "toString", "__proto__"]) {
    assertEquals(refusalFor("answer", said).code, "INTERNAL", said);
  }
});

Deno.test(
  "a database that fails is an error of ours, and changes nothing",
  flow(async (world) => {
    seedFriend(world, ME);
    seedFriend(world, ANNA, { code: "FRNDANN2" });
    befriend(world, ME, BEN);
    for (
      const body of [
        { action: "home" },
        { action: "ask", code: "FRNDANN2" },
        { action: "answer", userId: ANNA, accept: true },
        { action: "report", userId: ANNA, reason: "spam" },
      ]
    ) {
      world.fail.groupRpc = 1;
      assertEquals(await refused(world, body), [500, "INTERNAL"], body.action);
    }
    assertEquals([asked(world), pairs(world).length, world.friendReports.length], [[], 1, 0]);
  }),
);
