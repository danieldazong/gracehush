// The prompt 47 checks on the phone's side: reading groups. They run the app's real TypeScript in Node, as the reading-plans
// suites do: the invitation code and link, the store that keeps the server's switch and holds a waiting code, the link service,
// and the group repository against the journal-data world (the real database, repositories and engine against the fake
// Supabase, whose group tables keep the migration's column grants and row level security). The server decides what the two
// functions answer (the screening first, the links rule, the day's limit, the kindness check), and the functions' Deno tests and
// the PGlite self-tests prove that; here each answer is one a check queued, and a call nobody queued fails the check. Every
// check on the world ends by asserting that nothing refused was sent and that the development log holds no account, id, group,
// name, code, post or help line.
//
//   node --no-warnings supabase/tests/reading-groups/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/reading-groups/app.cjs
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either); FAILFAST=1 stops at the first
//   failure; TIMINGS=1 prints how long each check took.
//
// What it cannot show is the phone: the screens, the sheets, a link tapped in Messages. Those are the walk-through's.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
// The journal-data world first: it hands zustand its small React when zustand first loads.
const W = require("../journal-data/world.cjs");
const { makeEnv } = require("../profile-sync/loader.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
let passed = 0;
const failures = [];
// What the app wrote to the console outside a journal-data world (which keeps a log of its own).
const output = [];
for (const level of ["log", "info", "warn", "error"]) {
  console[level] = (...args) => void output.push(args.map(String).join(" "));
}
let running = null;
let finished = false;
let stopped = false;
const realSetTimeout = setTimeout;
const realClearTimeout = clearTimeout;
const CHECK_LIMIT_MS = 30_000;
process.on("exit", () => {
  if (finished) return;
  fs.writeSync(1, `${passed} passed, stopped while running: ${running}\n`);
  process.exitCode = 1;
});

// ------------------------------------------------------------------ test data
// Two groups on the six-month plan, the person (user_a) and two other members.
const GROUP = "a1b2c3d4-0000-4000-8000-000000000047";
const OTHER_GROUP = "b2c3d4e5-0000-4000-8000-000000000047";
const JOURNEY = "f0e1d2c3-0000-4000-8000-000000000047";
const SECOND_JOURNEY = "f1e2d3c4-0000-4000-8000-000000000047";
const POST_ID = "d4e5f6a7-0000-4000-8000-000000000047";
const REPLY_ID = "e5f6a7b8-0000-4000-8000-000000000047";
const SIX = "traditional-order-6-month";
const OTHER_PLAN = "chronological-6-month";
const CODE = "K7M2P9QX";
const SECOND_CODE = "ABCD2345";
const GROUP_NAME = "Morning Readers";
const OTHER_NAME = "Evening Readers";
const NAMES = { user_a: "Ada L.", user_b: "Ben K.", user_c: "Cal M." };
const WORDS = {
  mine: "Thank you all for reading with me",
  theirs: "This reading stayed with me all day",
  hidden: "A post the moderators hid",
  blocked: "A post from someone blocked",
  heavy: "Words the screening holds back",
  // Prompt 50: a discoverable group's description, and a search.
  description: "We read slowly and share one thing each day",
  search: "Evening",
};
// Prompt 50: two people asking to join.
const REQUEST_ID = "a7b8c9d0-0000-4000-8000-000000000050";
const SECOND_REQUEST_ID = "b8c9d0e1-0000-4000-8000-000000000050";
const HOUR = 3_600_000;

// What must never reach the development log: an account, a token, a group, a name, a code, a link, a post, the help line's
// kind, a plan or a date.
const FORBIDDEN_IN_LOGS = [
  "user_a",
  "user_b",
  "user_c",
  "tokA",
  "tokB",
  GROUP_NAME,
  OTHER_NAME,
  ...Object.values(NAMES),
  CODE,
  SECOND_CODE,
  "gracehush.com/join",
  ...Object.values(WORDS),
  "crisis",
  "abuse",
  "harm_others",
  "emergency",
  "traditional-order",
  "chronological-",
  "2026-",
];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
function assertQuiet(lines) {
  for (const line of lines) {
    for (const word of FORBIDDEN_IN_LOGS) {
      assert.ok(!line.includes(word), `the development log holds "${word}": ${line.slice(0, 120)}`);
    }
    assert.ok(!UUID.test(line), `the development log holds an id: ${line.slice(0, 120)}`);
  }
}

const wanted = (name) =>
  process.env.ONLY === undefined || process.env.ONLY.split("|").some((part) => name.includes(part));
let pendingLimit;
const limitAfter = () =>
  new Promise((_, reject) => {
    pendingLimit = realSetTimeout(
      () => reject(new Error("the check never finished: a promise was never settled")),
      CHECK_LIMIT_MS,
    );
  });
function record(name, error) {
  failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 7).join("\n    ")}`);
  if (process.env.FAILFAST) stopped = true;
}
function timing(name, startedAt) {
  if (process.env.TIMINGS) {
    process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
  }
}

const GROUP_FUNCTIONS = ["reading-group", "group-post", "register-push"];

// A check on the journal-data world: the real database, repositories and engine against the fake server, on the fake's clock
// (Sunday 25 October 2026 12:00 UTC), signed in as user_a. Every call to the group functions (and, since prompt 48, to
// register-push) must be one the check queued. `options` go to the world (prompt 48: groupFacts: "real").
async function test(name, run, options = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = W.BASE;
  const w = W.makeLiveWorld(options);
  w.queued = { "reading-group": 0, "group-post": 0, "register-push": 0 };
  try {
    await w.signIn();
    await Promise.race([run(w), limitAfter()]);
    await W.settle(20);
    for (const fn of GROUP_FUNCTIONS) {
      assert.equal(calls(w, fn).length, w.queued[fn], `every ${fn} call was one the check queued`);
    }
    assert.deepEqual(w.server.state.violations, [], "the app sent something the database or AGENTS.md refuses");
    assertQuiet(w.logs);
    assertQuiet(output);
    passed += 1;
  } catch (error) {
    record(name, error);
  } finally {
    realClearTimeout(pendingLimit);
    w.close();
    W.uninstallVirtualDate();
    W.uninstallClock();
    output.length = 0;
    timing(name, startedAt);
  }
}

// A check on the loader alone, or on the shipped files.
async function ntest(name, run) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  output.length = 0;
  try {
    await Promise.race([run(), limitAfter()]);
    assertQuiet(output);
    passed += 1;
  } catch (error) {
    record(name, error);
  } finally {
    realClearTimeout(pendingLimit);
    output.length = 0;
    timing(name, startedAt);
  }
}

// ------------------------------------------------------------------ helpers
const read = (relative) => fs.readFileSync(path.join(REPO, relative), "utf8").replace(/\r\n/g, "\n");
const tick = () => new Promise((resolve) => setImmediate(resolve));
const DAY = (year, month, day) => ({ year, month, day });
const groupsOf = (w) => w.use("@/data/groupRepository");
const readingOf = (w) => w.use("@/data/readingRepository");
const storeOf = (w) => w.use("@/store/groupStore").useGroupStore;
const copyOf = (w) => w.use("@/constants/copy").copy;
const calls = (w, name) => w.server.state.functionCalls.filter((call) => call.name === name);
const lastBody = (w, name) => calls(w, name).at(-1)?.body;

// The phone's connection and the fake's together.
function setOnline(w, online) {
  w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
  w.server.state.offline = !online;
}

// The statuses the functions give each code (supabase/functions/_shared/errors.ts).
const STATUS = {
  GROUPS_OFF: 503,
  BARRED: 403,
  LINK: 422,
  INVITE_INVALID: 404,
  GROUP_FULL: 409,
  JOURNEY_IN_GROUP: 409,
  PLAN_LIMIT: 409,
  NOT_MEMBER: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  // Prompt 48.
  ENCOURAGED_RECENTLY: 409,
  NOT_WELCOME: 409,
  // Prompt 50.
  NOT_TAKING_MEMBERS: 409,
  ACCOUNT_TOO_NEW: 403,
  LISTING_REFUSED: 403,
};
// One answer of a group function, queued for the next call; `onCall` does to the fake's tables what the real function does.
function answer(w, name, body, onCall) {
  w.queued[name] += 1;
  w.server.state.functions[name].push((call) => {
    onCall?.(call);
    return W.json(200, body);
  });
}
function refuse(w, name, code) {
  w.queued[name] += 1;
  w.server.state.functions[name].push(() => W.fnError(STATUS[code], code));
}

// A member's row in database shape; the first to join first. Prompt 48: a new member welcomes encouragement and shares no fact
// yet (the migration's defaults).
const memberRow = (groupId, userId, index, leftAt = null) => ({
  group_id: groupId,
  user_id: userId,
  display_name: NAMES[userId],
  picture_url: null,
  joined_at: `2026-01-0${index + 1}T09:00:00.000Z`,
  left_at: leftAt,
  welcome_encouragement: true,
  finished_on: null,
  days_read: null,
});
// A group on the fake server in database shape, with its members' rows; the first member leads.
function seedGroup(w, { id = GROUP, name = GROUP_NAME, members = ["user_a", "user_b"], startsOn = "2026-01-01", planId = SIX } = {}) {
  w.server.state.readingGroups.push({
    id,
    name,
    plan_id: planId,
    starts_on: startsOn,
    leader_id: members[0],
    invite_code: id === GROUP ? CODE : SECOND_CODE,
    created_at: `${startsOn}T09:00:00.000Z`,
    members: [...members],
  });
  members.forEach((userId, index) => w.server.state.groupMembers.push(memberRow(id, userId, index)));
}
// The person leaves a group on the fake server: their member row says when, and they are no longer among its members.
function serverLeaves(w, groupId, userId = "user_a") {
  const group = w.server.state.readingGroups.find((row) => row.id === groupId);
  group.members = group.members.filter((member) => member !== userId);
  w.server.state.groupMembers.find((row) => row.group_id === groupId && row.user_id === userId).left_at = "2026-10-25T11:00:00.000Z";
}
// A journey read with a group, as reading-group answers it: the member's own start, and the group's start as its day one (a
// seeded group begins on January 1 unless a check says otherwise). One read alone has no day one.
const groupJourney = ({ id = JOURNEY, groupId = GROUP, planId = SIX, startsOn = "2026-10-25", yearOne = 2026, dayOne = groupId === null ? null : "2026-01-01" } = {}) => ({
  id,
  planId,
  startsOn,
  createdAt: "2026-10-25T12:00:00.000Z",
  finishedAt: null,
  groupId,
  yearOne,
  dayOne,
});
// What the server keeps of it.
function serverJourney(w, journey) {
  w.server.state.readingJourneys.push(serverRowOf(journey));
}
const serverRowOf = (journey) => ({
  id: journey.id,
  user_id: "user_a",
  plan_id: journey.planId,
  starts_on: journey.startsOn,
  created_at: journey.createdAt,
  finished_at: journey.finishedAt,
  group_id: journey.groupId,
  year_one: journey.yearOne,
  day_one: journey.dayOne,
});
// The same journey already on the phone and on the server (a group the person was in before the check began).
async function keptJourney(w, journey = groupJourney()) {
  serverJourney(w, journey);
  await readingOf(w).keepServerJourney(journey);
  return journey;
}
// A post in database shape, each a minute after the one before.
let postNumber = 0;
function seedPost(w, { userId = "user_b", day = 1, body = WORDS.theirs, groupId = GROUP, parentId = null, hiddenAt = null } = {}) {
  postNumber += 1;
  const id = `c3d4e5f6-0000-4000-8000-${String(postNumber).padStart(12, "0")}`;
  w.server.state.groupPosts.push({
    id,
    group_id: groupId,
    user_id: userId,
    day,
    parent_id: parentId,
    body,
    created_at: new Date(Date.UTC(2026, 9, 25, 8, postNumber)).toISOString(),
    hidden_at: hiddenAt,
  });
  return id;
}
// A plain read of the phone's database file: what someone with the phone's files would see.
function rawRows(w, sql) {
  const file = w.sqlite.files().find((name) => name.endsWith(".db"));
  const raw = w.sqlite.raw(file);
  try {
    return raw.prepare(sql).all();
  } finally {
    // Closed whatever happens: an open raw connection makes the world's cleanup fail on Windows (EPERM).
    raw.close();
  }
}

// ================================================================== the code, the store and the link (the loader alone)
async function loaderChecks() {
  await ntest("codes: a typed code is read in capitals without its spaces and dashes, and never with a look-alike, another character or the wrong length; an invitation link gives its code and any other address none; the link is made from the code", async () => {
    const { readInviteCode, inviteCodeFromUrl, inviteLink, GROUP_CODE_ALPHABET } = makeEnv().use("@/utils/groupCode");
    assert.equal(GROUP_CODE_ALPHABET.length, 31);
    for (const lookAlike of ["0", "O", "1", "I", "L"]) assert.ok(!GROUP_CODE_ALPHABET.includes(lookAlike), `no ${lookAlike}`);
    assert.equal(readInviteCode("k7m2-p9qx"), CODE);
    assert.equal(readInviteCode(" K7M2 P9QX "), CODE);
    for (const wrong of ["K7M2P9Q", "K7M2P9QXA", "K7M2P9Q0", "K7M2P9QO", "K7M2P9Q1", "K7M2P9QI", "K7M2P9QL", "K7M2P9Q!", ""]) {
      assert.equal(readInviteCode(wrong), null, wrong);
    }
    assert.equal(inviteCodeFromUrl(`https://gracehush.com/join/${CODE}`), CODE);
    assert.equal(inviteCodeFromUrl(`https://gracehush.com/join/${CODE}/`), CODE);
    assert.equal(inviteCodeFromUrl("https://gracehush.com/join/k7m2p9qx?from=message"), CODE);
    assert.equal(inviteCodeFromUrl(`https://gracehush.com/join/${CODE}#top`), CODE);
    assert.equal(inviteCodeFromUrl(`gracehush://join/${CODE}`), CODE, "the website's page, by its button");
    for (const other of [
      "https://gracehush.com/join/",
      `https://gracehush.com/join/${CODE}/more`,
      "https://gracehush.com/privacy",
      `http://gracehush.com/join/${CODE}`,
      `https://gracehush.com.example.org/join/${CODE}`,
      "gracehush://join/",
      `gracehush://friend/${CODE}`,
      `gracehush://${CODE}`,
      `other://join/${CODE}`,
      "https://gracehush.com/join/NOTACODE0",
    ]) {
      assert.equal(inviteCodeFromUrl(other), null, other);
    }
    assert.equal(inviteLink(CODE), `https://gracehush.com/join/${CODE}`);
  });

  await ntest("store: the switch's answer and its time are kept on the phone and a waiting invitation code never is; a code stored there is not read back, nor a switch that is not a yes or a no; forget clears all three; groups show only after the server said yes", async () => {
    const env = makeEnv();
    const { useGroupStore, selectGroupsOpen } = env.use("@/store/groupStore");
    assert.equal(selectGroupsOpen(useGroupStore.getState()), false, "nothing before the first answer");
    useGroupStore.getState().setStatus(true, 1000);
    useGroupStore.getState().setPendingCode(CODE);
    await tick();
    const saved = env.storage.get("gracehush.groups");
    // Prompt 50: the second switch is kept beside the first, not known until a status answer says it.
    assert.deepEqual(JSON.parse(saved), { state: { enabled: true, discoverable: null, checkedAt: 1000, pushSent: false }, version: 1 });
    assert.ok(!saved.includes(CODE), "the waiting code never reaches the phone's storage");
    // Prompt 48: whether this phone sent a push token is kept (so a later session can remove it), never the token itself; the
    // notification question waits in memory only.
    useGroupStore.getState().setPushSent(true);
    useGroupStore.getState().setAskNotifications(true);
    await tick();
    const marked = env.storage.get("gracehush.groups");
    assert.deepEqual(JSON.parse(marked), { state: { enabled: true, discoverable: null, checkedAt: 1000, pushSent: true }, version: 1 });
    assert.ok(!marked.includes("ExponentPushToken") && !marked.includes("askNotifications"), "no token and no question are kept");
    assert.equal(selectGroupsOpen(useGroupStore.getState()), true);
    useGroupStore.getState().setStatus(false, 2000);
    assert.equal(selectGroupsOpen(useGroupStore.getState()), false);
    useGroupStore.getState().forget();
    const { enabled, discoverable, checkedAt, pendingCode, pushSent, askNotifications } = useGroupStore.getState();
    assert.deepEqual([enabled, discoverable, checkedAt, pendingCode, pushSent, askNotifications], [null, null, null, null, false, false]);
    const stored = (state) => makeEnv({ stored: { "gracehush.groups": JSON.stringify({ state, version: 1 }) } });
    const kept = stored({ enabled: true, checkedAt: 5, pendingCode: CODE }).use("@/store/groupStore").useGroupStore;
    await kept.persist.rehydrate();
    assert.deepEqual([kept.getState().enabled, kept.getState().checkedAt, kept.getState().pendingCode], [true, 5, null]);
    const odd = stored({ enabled: "yes", checkedAt: "soon", pushSent: "yes", askNotifications: true }).use("@/store/groupStore").useGroupStore;
    await odd.persist.rehydrate();
    assert.deepEqual([odd.getState().enabled, odd.getState().checkedAt], [null, null], "nothing shows");
    assert.deepEqual([odd.getState().pushSent, odd.getState().askNotifications], [false, false], "only a true flag is read back");
    const sent = stored({ enabled: true, checkedAt: 5, pushSent: true }).use("@/store/groupStore").useGroupStore;
    await sent.persist.rehydrate();
    assert.equal(sent.getState().pushSent, true, "a later session knows this phone sent a token");
  });

  await ntest("store (prompt 50): the second switch is kept with the first and cleared with it; the status answer sets both, an answer to one of prompt 47's actions that closes groups closes it too and one that opens them leaves it, this step's GROUPS_OFF closes only it and an answer past it opens both; a copy kept before prompt 50, or an odd value, reads back as not known; finding shows only while both are on", async () => {
    const env = makeEnv();
    const { useGroupStore, selectGroupsOpen, selectDiscoverableOpen } = env.use("@/store/groupStore");
    const state = () => useGroupStore.getState();
    assert.equal(state().discoverable, null, "not known before the first answer");
    assert.equal(selectDiscoverableOpen(state()), false);
    state().setStatus(true, 1000, true);
    assert.deepEqual([state().enabled, state().discoverable, selectDiscoverableOpen(state())], [true, true, true]);
    await tick();
    assert.deepEqual(JSON.parse(env.storage.get("gracehush.groups")).state, { enabled: true, discoverable: true, checkedAt: 1000, pushSent: false });
    state().setStatus(true, 2000);
    assert.equal(state().discoverable, true, "an answer to one of prompt 47's actions that says open leaves the second switch");
    state().setStatus(false, 3000);
    assert.deepEqual([state().enabled, state().discoverable], [false, false], "closed groups close finding with them");
    state().setStatus(true, 4000, false);
    assert.deepEqual([selectGroupsOpen(state()), selectDiscoverableOpen(state())], [true, false]);
    state().setDiscoverable(true);
    assert.deepEqual([state().enabled, state().discoverable], [true, true], "an answer past both switches opens both");
    state().setStatus(false, 5000);
    state().setDiscoverable(true);
    assert.deepEqual([state().enabled, state().discoverable], [true, true], "even after the first said closed");
    state().setDiscoverable(false);
    assert.deepEqual([state().enabled, state().discoverable, selectGroupsOpen(state())], [true, false, true], "this step's GROUPS_OFF closes only the second switch");
    state().forget();
    assert.deepEqual([state().enabled, state().discoverable], [null, null], "forget clears both");
    const stored = (kept) => makeEnv({ stored: { "gracehush.groups": JSON.stringify({ state: kept, version: 1 }) } }).use("@/store/groupStore");
    const before = stored({ enabled: true, checkedAt: 5, pushSent: false });
    await before.useGroupStore.persist.rehydrate();
    assert.deepEqual([before.useGroupStore.getState().enabled, before.useGroupStore.getState().discoverable], [true, null], "a copy kept before prompt 50: not known");
    assert.equal(before.selectDiscoverableOpen(before.useGroupStore.getState()), false);
    const odd = stored({ enabled: true, discoverable: "yes", checkedAt: 5 });
    await odd.useGroupStore.persist.rehydrate();
    assert.equal(odd.useGroupStore.getState().discoverable, null, "an odd value: not known");
    const both = stored({ enabled: true, discoverable: true, checkedAt: 5 });
    await both.useGroupStore.persist.rehydrate();
    assert.equal(both.selectDiscoverableOpen(both.useGroupStore.getState()), true);
    const closed = stored({ enabled: false, discoverable: true, checkedAt: 5 });
    await closed.useGroupStore.persist.rehydrate();
    assert.equal(closed.selectDiscoverableOpen(closed.useGroupStore.getState()), false, "never while the first switch is off");
  });

  await ntest("links: the link that opened GraceHush and a later one wait as a code until the signed-in screens are up, then open the join screen once with it; any other link is left alone; the code is never written to the phone", async () => {
    const linking = {
      handlers: [],
      initial: null,
      removed: 0,
      addEventListener(type, handler) {
        assert.equal(type, "url");
        linking.handlers.push(handler);
        return { remove: () => void (linking.removed += 1) };
      },
      getInitialURL: async () => linking.initial,
    };
    const nav = {
      ready: false,
      routeNames: ["Onboarding", "SignIn"],
      navigations: [],
      isReady: () => nav.ready,
      getRootState: () => ({ routeNames: nav.routeNames }),
      navigate: (name, params) => void nav.navigations.push([name, params]),
    };
    const env = makeEnv({ fakes: { "react-native": { Linking: linking }, "@/navigation/navigationRef": { navigationRef: nav } } });
    const links = env.use("@/services/groupLinks");
    const store = env.use("@/store/groupStore").useGroupStore;
    linking.initial = "https://gracehush.com/join/k7m2p9qx";
    const stop = links.startGroupLinks();
    await tick();
    await tick();
    assert.equal(store.getState().pendingCode, CODE, "the link that opened the app waits as its code");
    assert.deepEqual(nav.navigations, [], "nothing opens before the navigation is ready");
    nav.ready = true;
    links.openPendingInvite();
    assert.deepEqual(nav.navigations, [], "nor before the signed-in screens are up");
    assert.equal(store.getState().pendingCode, CODE);
    nav.routeNames = ["Tabs", "ReadingGroupJoin", "ReadingGroup"];
    links.openPendingInvite();
    assert.deepEqual(nav.navigations, [["ReadingGroupJoin", { code: CODE }]], "then the join screen opens with it");
    assert.equal(store.getState().pendingCode, null);
    links.openPendingInvite();
    assert.equal(nav.navigations.length, 1, "once");
    linking.handlers[0]({ url: `https://gracehush.com/join/${SECOND_CODE}/` });
    assert.deepEqual(nav.navigations[1], ["ReadingGroupJoin", { code: SECOND_CODE }], "a later link opens at once");
    for (const url of ["https://gracehush.com/privacy", "gracehush://reflection/1", "https://gracehush.com/join/NOTACODE0"]) {
      linking.handlers[0]({ url });
    }
    assert.equal(nav.navigations.length, 2, "any other link is left alone");
    assert.equal(store.getState().pendingCode, null);
    await tick();
    assert.ok(![...env.storage.values()].some((value) => value.includes(CODE) || value.includes(SECOND_CODE)), "nothing on disk");
    stop();
    assert.equal(linking.removed, 1);
  });
}

// ================================================================== the switch, creating and joining
async function joinChecks() {
  await test("switch: nothing of groups shows before the server's first answer; it is asked at most once a day, again when an invitation forces it, one question at a time and never offline; GROUPS_OFF from any action closes groups, an answer past the switch opens them, and a leave, which the server lets through while they are closed, opens nothing", async (w) => {
    const g = groupsOf(w);
    const store = storeOf(w);
    const c = copyOf(w);
    assert.equal(store.getState().enabled, null);
    answer(w, "reading-group", { enabled: true });
    await g.refreshGroupStatus();
    assert.equal(store.getState().enabled, true);
    assert.deepEqual(lastBody(w, "reading-group"), { action: "status" });
    W.clock.now += 23 * HOUR;
    await g.refreshGroupStatus();
    assert.equal(calls(w, "reading-group").length, 1, "not again within a day");
    W.clock.now += 2 * HOUR;
    answer(w, "reading-group", { enabled: false });
    await g.refreshGroupStatus();
    assert.equal(store.getState().enabled, false, "asked again after a day");
    answer(w, "reading-group", { enabled: true });
    await Promise.all([g.refreshGroupStatus(true), g.refreshGroupStatus(true)]);
    assert.equal(store.getState().enabled, true, "an invitation asks at once");
    assert.equal(calls(w, "reading-group").length, 3, "two questions at once are one");
    setOnline(w, false);
    await g.refreshGroupStatus(true);
    assert.equal(calls(w, "reading-group").length, 3, "nothing is asked offline");
    setOnline(w, true);
    refuse(w, "group-post", "GROUPS_OFF");
    assert.deepEqual(await g.sendPost(GROUP, 1, WORDS.mine, null), { kind: "error", code: "GROUPS_OFF", message: c.groups.join.closed });
    assert.equal(store.getState().enabled, false, "GROUPS_OFF closes groups at once");
    answer(w, "reading-group", { ok: true });
    assert.deepEqual(await g.leaveGroup(GROUP, false), { kind: "ok", data: true });
    assert.equal(store.getState().enabled, false, "a leave while groups are closed opens nothing");
    answer(w, "reading-group", { name: GROUP_NAME, planId: SIX, members: 2, groupId: null });
    assert.equal((await g.previewGroup(CODE)).kind, "ok");
    assert.equal(store.getState().enabled, true, "an answer past the switch opens groups");
  });

  await test("create: offline nothing is sent; a heavy name answers only the help line's kind, keeps nothing, sends no event and writes no log line; a refused name, the day's limit and three plans have their lines; created from the wizard, the journey is kept with its group and year one, the group with its name sealed, and one event goes with no properties", async (w) => {
    const g = groupsOf(w);
    const r = readingOf(w);
    const c = copyOf(w);
    const input = { name: GROUP_NAME, displayName: NAMES.user_a, planId: SIX, startsOn: DAY(2026, 10, 25) };
    setOnline(w, false);
    assert.deepEqual(await g.createGroup(input), { kind: "error", code: "NETWORK", message: c.groups.create.offline });
    setOnline(w, true);
    const logsBefore = w.logs.length;
    answer(w, "reading-group", { heavy: true, helpKind: "abuse" });
    assert.deepEqual(await g.createGroup({ ...input, name: WORDS.heavy }), { kind: "heavy", helpKind: "abuse" });
    assert.deepEqual(await r.readJourneys(), [], "no journey");
    assert.deepEqual(await g.readMyGroups(), [], "no group");
    assert.deepEqual(w.analyticsCalls, [], "no event");
    assert.deepEqual(w.logs.slice(logsBefore), [], "no log line");
    assert.deepEqual(output, [], "nothing on the console either");
    answer(w, "reading-group", { refused: true });
    assert.deepEqual(await g.createGroup(input), { kind: "refused" });
    refuse(w, "reading-group", "RATE_LIMITED");
    assert.deepEqual(await g.createGroup(input), { kind: "error", code: "RATE_LIMITED", message: c.groups.join.limit });
    refuse(w, "reading-group", "PLAN_LIMIT");
    assert.deepEqual(await g.createGroup(input), { kind: "error", code: "PLAN_LIMIT", message: c.groups.join.planLimit });
    assert.deepEqual(w.analyticsCalls, [], "no event for anything not made");
    const journey = groupJourney({ dayOne: "2026-10-25" });
    answer(w, "reading-group", { groupId: GROUP, journey }, () => {
      seedGroup(w, { members: ["user_a"], startsOn: "2026-10-25" });
      serverJourney(w, journey);
    });
    assert.deepEqual(await g.createGroup(input), { kind: "ok", data: { groupId: GROUP, journey } });
    assert.deepEqual(lastBody(w, "reading-group"), {
      action: "create",
      name: GROUP_NAME,
      displayName: NAMES.user_a,
      planId: SIX,
      startsOn: "2026-10-25",
    });
    const kept = await r.readJourney(JOURNEY);
    assert.deepEqual([kept.groupId, kept.dayOne, kept.startsOn], [GROUP, "2026-10-25", "2026-10-25"], "the journey with its group and its day one: the group's start");
    assert.deepEqual(await g.readMyGroups(), [{ id: GROUP, name: GROUP_NAME, planId: SIX, startsOn: "2026-10-25", isLeader: true }]);
    const rows = rawRows(w, "SELECT id, name FROM reading_groups");
    assert.equal(rows.length, 1);
    assert.ok(!String(rows[0].name).includes("Readers"), "the group's name is sealed on the phone");
    assert.deepEqual(w.analyticsCalls, [["reading_group_created", {}]], "one event, no properties");
  });

  await test("create: from a plan already followed, the journey's id is sent and the same journey comes back read with the group, its own start the group's day one, so its day does not move", async (w) => {
    const g = groupsOf(w);
    const r = readingOf(w);
    const alone = await keptJourney(w, groupJourney({ id: SECOND_JOURNEY, planId: OTHER_PLAN, startsOn: "2026-03-01", groupId: null, yearOne: null }));
    assert.equal(alone.dayOne, null, "read alone: no day one");
    const linked = { ...alone, groupId: OTHER_GROUP, yearOne: 2026, dayOne: "2026-03-01" };
    answer(w, "reading-group", { groupId: OTHER_GROUP, journey: linked }, () => {
      seedGroup(w, { id: OTHER_GROUP, name: OTHER_NAME, members: ["user_a"], startsOn: "2026-03-01", planId: OTHER_PLAN });
      Object.assign(w.server.state.readingJourneys.find((row) => row.id === SECOND_JOURNEY), { group_id: OTHER_GROUP, year_one: 2026, day_one: "2026-03-01" });
    });
    const made = await g.createGroup({ name: OTHER_NAME, displayName: NAMES.user_a, journeyId: SECOND_JOURNEY });
    assert.deepEqual(made, { kind: "ok", data: { groupId: OTHER_GROUP, journey: linked } });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "create", name: OTHER_NAME, displayName: NAMES.user_a, journeyId: SECOND_JOURNEY });
    const kept = await r.readJourney(SECOND_JOURNEY);
    assert.deepEqual([kept.groupId, kept.dayOne, kept.startsOn], [OTHER_GROUP, "2026-03-01", "2026-03-01"]);
    assert.equal((await r.readJourneys()).length, 1, "the same journey, not a second one");
    // Its day is what it was, with the group as without it: counted from 1 March, 25 October is day 58 of a six-month plan (its
    // second time round), never the calendar's day 117.
    const { dayOn, dayOneOf, parseIsoDate } = w.use("@/utils/planCalendar");
    const plan = w.use("@/constants/readingPlans").planById(OTHER_PLAN);
    const dayOf = (journey) => dayOn(plan, parseIsoDate(journey.startsOn), DAY(2026, 10, 25), dayOneOf(journey));
    assert.deepEqual([dayOf(alone), dayOf(kept)], [{ kind: "day", day: 58 }, { kind: "day", day: 58 }]);
    assert.deepEqual(w.analyticsCalls, [["reading_group_created", {}]]);
  });

  await test("join: a code's preview gives the group's name, plan and member count, and its id when the person is already in it; each refusal has its line (an invitation no longer valid, a full group, a plan read with another group, three plans, a barred person with the support address, the day's limit) and sends no event; joined, the journey is kept with its group and year one, the group is kept and one event goes", async (w) => {
    const g = groupsOf(w);
    const r = readingOf(w);
    const c = copyOf(w);
    const { SUPPORT_EMAIL } = w.use("@/constants/app");
    seedGroup(w, { members: ["user_b"] });
    answer(w, "reading-group", { name: GROUP_NAME, planId: SIX, members: 1, groupId: null });
    // Prompt 50: a preview answered without the four new fields (a server from before it) reads as an invitation-only group.
    const invited = { leaderName: null, description: null, joinRule: "invite", request: null };
    assert.deepEqual(await g.previewGroup(CODE), { kind: "ok", data: { name: GROUP_NAME, planId: SIX, members: 1, groupId: null, ...invited } });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "preview", code: CODE });
    const refusals = [
      ["INVITE_INVALID", c.groups.join.invalid],
      ["GROUP_FULL", c.groups.join.full],
      ["JOURNEY_IN_GROUP", c.groups.join.otherGroup],
      ["PLAN_LIMIT", c.groups.join.planLimit],
      ["BARRED", c.groups.join.barred(SUPPORT_EMAIL)],
      ["RATE_LIMITED", c.groups.join.limit],
    ];
    for (const [code, line] of refusals) {
      refuse(w, "reading-group", code);
      assert.deepEqual(await g.joinGroup(CODE, NAMES.user_a, DAY(2026, 10, 25)), { kind: "error", code, message: line }, code);
    }
    assert.ok(c.groups.join.barred(SUPPORT_EMAIL).includes(SUPPORT_EMAIL), "a barred person is told where to write");
    assert.deepEqual(await r.readJourneys(), []);
    assert.deepEqual(w.analyticsCalls, []);
    const journey = groupJourney();
    answer(w, "reading-group", { groupId: GROUP, journey }, () => {
      w.server.state.readingGroups.find((row) => row.id === GROUP).members.push("user_a");
      w.server.state.groupMembers.push(memberRow(GROUP, "user_a", 1));
      serverJourney(w, journey);
    });
    assert.deepEqual(await g.joinGroup(CODE, NAMES.user_a, DAY(2026, 10, 25)), { kind: "ok", data: { groupId: GROUP, journey } });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "join", code: CODE, displayName: NAMES.user_a, today: "2026-10-25" });
    const kept = await r.readJourney(JOURNEY);
    assert.deepEqual([kept.groupId, kept.dayOne, kept.startsOn], [GROUP, "2026-01-01", "2026-10-25"], "on the group's days, from the day of joining");
    assert.equal(c.groups.join.otherYear, undefined, "no plan is turned away for its year any more");
    assert.deepEqual(await g.readMyGroups(), [{ id: GROUP, name: GROUP_NAME, planId: SIX, startsOn: "2026-01-01", isLeader: false }]);
    assert.deepEqual(w.analyticsCalls, [["reading_group_joined", {}]], "one event, no properties");
    answer(w, "reading-group", { name: GROUP_NAME, planId: SIX, members: 2, groupId: GROUP });
    assert.deepEqual(await g.previewGroup(CODE), { kind: "ok", data: { name: GROUP_NAME, planId: SIX, members: 2, groupId: GROUP, ...invited } }, "a member's preview names the group");
  });
}

// ================================================================== leaving, an open group and the leader's changes
async function groupChecks() {
  await test("leave: offline nothing is sent and nothing changes; Stop this plan leaves the group and takes the group's journey, its ticks and its waiting changes off the phone; leaving alone keeps the plan, read alone with its year one; a stop that finds the person already out of the group (removed, or the group deleted) is a leave, and stops the plan as a plan read alone is stopped", async (w) => {
    const g = groupsOf(w);
    const r = readingOf(w);
    const c = copyOf(w);
    const changes = w.use("@/db/readingChanges");
    seedGroup(w, { members: ["user_a", "user_b"] });
    seedGroup(w, { id: OTHER_GROUP, name: OTHER_NAME, members: ["user_b", "user_a"], startsOn: "2025-06-01", planId: OTHER_PLAN });
    await keptJourney(w);
    await keptJourney(w, groupJourney({ id: SECOND_JOURNEY, groupId: OTHER_GROUP, planId: OTHER_PLAN, startsOn: "2026-02-01", yearOne: 2025, dayOne: "2025-06-01" }));
    await g.refreshMyGroups(true);
    assert.equal((await g.readMyGroups()).length, 2);
    assert.equal(await r.setReadingRead(JOURNEY, 1, 0, true), false);
    assert.equal((await changes.listReadingChanges()).filter((change) => change.journeyId === JOURNEY).length, 1, "a tick waits");
    setOnline(w, false);
    assert.deepEqual(await g.leaveGroup(GROUP, true), { kind: "error", code: "NETWORK", message: c.reading.plan.stopOffline });
    assert.deepEqual(await g.leaveGroup(GROUP, false), { kind: "error", code: "NETWORK", message: c.groups.post.actionOffline });
    assert.equal((await r.readJourney(JOURNEY)).groupId, GROUP, "nothing changed offline");
    setOnline(w, true);
    answer(w, "reading-group", { ok: true }, () => {
      serverLeaves(w, GROUP);
      w.server.state.readingJourneys = w.server.state.readingJourneys.filter((row) => row.id !== JOURNEY);
    });
    assert.deepEqual(await g.leaveGroup(GROUP, true), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "leave", groupId: GROUP, stop: true });
    assert.equal(await r.readJourney(JOURNEY), null, "the group's journey left the phone");
    assert.deepEqual(await r.readTicks(JOURNEY), [], "with its ticks");
    assert.deepEqual((await changes.listReadingChanges()).filter((change) => change.journeyId === JOURNEY), [], "and its waiting changes");
    assert.deepEqual((await g.readMyGroups()).map((group) => group.id), [OTHER_GROUP], "the group is no longer kept");
    answer(w, "reading-group", { ok: true }, () => {
      serverLeaves(w, OTHER_GROUP);
      Object.assign(w.server.state.readingJourneys.find((row) => row.id === SECOND_JOURNEY), { group_id: null });
    });
    assert.deepEqual(await g.leaveGroup(OTHER_GROUP, false), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "leave", groupId: OTHER_GROUP });
    const alone = await r.readJourney(SECOND_JOURNEY);
    assert.deepEqual([alone.groupId, alone.dayOne, alone.startsOn], [null, "2025-06-01", "2026-02-01"], "read alone, with the group's day one: its day unchanged");
    assert.deepEqual(await g.readMyGroups(), []);
    await W.settle(20);
    assert.ok(await r.readJourney(SECOND_JOURNEY), "and the next refresh keeps it");
    // Removed meanwhile: the server kept the plan, read alone; the stop goes as a plan read alone's does.
    seedGroup(w, { id: GROUP, members: ["user_b"] });
    w.server.state.groupMembers.push(memberRow(GROUP, "user_a", 2, "2026-10-25T11:30:00.000Z"));
    const third = await keptJourney(w, groupJourney({ id: JOURNEY }));
    w.server.state.readingJourneys.find((row) => row.id === third.id).group_id = null;
    refuse(w, "reading-group", "NOT_MEMBER");
    assert.deepEqual(await g.leaveGroup(GROUP, true), { kind: "ok", data: true }, "removed meanwhile: left");
    assert.equal(await r.readJourney(JOURNEY), null, "the plan left the phone");
    const stops = (await changes.listReadingChanges()).filter((change) => change.journeyId === JOURNEY && change.kind === "stop");
    assert.equal(stops.length, 1, "and its stop waits for the server, which still has it");
    await W.settle(20);
    assert.equal(await r.readJourney(JOURNEY), null, "the refresh does not bring it back");
    // The group deleted meanwhile: the same.
    seedGroup(w, { id: OTHER_GROUP, name: OTHER_NAME, members: ["user_a"], planId: OTHER_PLAN });
    const fourth = await keptJourney(w, groupJourney({ id: SECOND_JOURNEY, groupId: OTHER_GROUP, planId: OTHER_PLAN }));
    w.server.state.readingJourneys = w.server.state.readingJourneys.filter((row) => row.id !== fourth.id);
    w.server.state.readingJourneys.push({ ...serverRowOf(fourth), group_id: null });
    refuse(w, "reading-group", "NOT_FOUND");
    assert.deepEqual(await g.leaveGroup(OTHER_GROUP, true), { kind: "ok", data: true }, "deleted meanwhile: left");
    assert.equal(await r.readJourney(SECOND_JOURNEY), null);
    assert.equal(
      (await changes.listReadingChanges()).filter((change) => change.journeyId === SECOND_JOURNEY && change.kind === "stop").length,
      1,
    );
    // Any other refusal changes nothing.
    seedGroup(w, { id: GROUP, members: ["user_a"] });
    const fifth = await keptJourney(w, groupJourney({ id: POST_ID }));
    refuse(w, "reading-group", "RATE_LIMITED");
    assert.equal((await g.leaveGroup(GROUP, true)).kind, "error");
    assert.equal((await r.readJourney(fifth.id)).groupId, GROUP, "a refused leave changes nothing");
  });

  await test("open: a group opens with its members, the first to join first and former members too; offline it shows this session's copy, and nothing before it was opened; a group the person is no longer in says so, one that was deleted says that, and either way its journey reads on alone and its kept name goes", async (w) => {
    const g = groupsOf(w);
    const r = readingOf(w);
    const c = copyOf(w);
    seedGroup(w, { members: ["user_a", "user_b"] });
    w.server.state.groupMembers.push(memberRow(GROUP, "user_c", 2, "2026-03-01T09:00:00.000Z"));
    await keptJourney(w);
    await g.refreshMyGroups(true);
    setOnline(w, false);
    assert.deepEqual(await g.openGroup(GROUP), { kind: "offline" }, "never opened in this session");
    setOnline(w, true);
    const opened = await g.openGroup(GROUP);
    assert.equal(opened.kind, "ready");
    assert.deepEqual(opened.group, { id: GROUP, name: GROUP_NAME, planId: SIX, startsOn: "2026-01-01", leaderId: "user_a", inviteCode: CODE, approvePosts: false });
    assert.deepEqual(
      opened.members.map((member) => [member.userId, member.displayName, member.leftAt]),
      [
        ["user_a", NAMES.user_a, null],
        ["user_b", NAMES.user_b, null],
        ["user_c", NAMES.user_c, "2026-03-01T09:00:00.000Z"],
      ],
    );
    setOnline(w, false);
    assert.deepEqual(await g.openGroup(GROUP), opened, "offline: this session's copy");
    setOnline(w, true);
    serverLeaves(w, GROUP);
    assert.deepEqual(await g.openGroup(GROUP), { kind: "gone", message: c.groups.post.notMember });
    const journey = await r.readJourney(JOURNEY);
    assert.deepEqual([journey.groupId, journey.dayOne], [null, "2026-01-01"], "its journey reads on alone, its day unchanged");
    assert.deepEqual(await g.readMyGroups(), [], "its kept name goes");
    setOnline(w, false);
    assert.deepEqual(await g.openGroup(GROUP), { kind: "offline" }, "and this session's copy with it");
    setOnline(w, true);
    seedGroup(w, { id: OTHER_GROUP, name: OTHER_NAME, members: ["user_a"], planId: OTHER_PLAN });
    await keptJourney(w, groupJourney({ id: SECOND_JOURNEY, groupId: OTHER_GROUP, planId: OTHER_PLAN }));
    await g.refreshMyGroups(true);
    w.server.state.readingGroups = w.server.state.readingGroups.filter((row) => row.id !== OTHER_GROUP);
    w.server.state.groupMembers = w.server.state.groupMembers.filter((row) => row.group_id !== OTHER_GROUP);
    assert.deepEqual(await g.openGroup(OTHER_GROUP), { kind: "gone", message: c.groups.post.deleted });
    assert.equal((await r.readJourney(SECOND_JOURNEY)).groupId, null);
    assert.deepEqual(await g.readMyGroups(), []);
  });

  await test("leader: a new name for the group or the person's name in groups is screened, and a heavy one answers only the help line's kind with no event and no log line; a rename and a handover reach the kept group; a new invitation code takes the old one's place in the open group; a deleted group goes from the phone and its journey reads on alone", async (w) => {
    const g = groupsOf(w);
    const r = readingOf(w);
    seedGroup(w, { members: ["user_a", "user_b"] });
    await keptJourney(w);
    await g.refreshMyGroups(true);
    await g.openGroup(GROUP);
    const logsBefore = w.logs.length;
    answer(w, "reading-group", { heavy: true, helpKind: "harm_others" });
    assert.deepEqual(await g.changeGroup({ action: "rename", groupId: GROUP, name: WORDS.heavy }), { kind: "heavy", helpKind: "harm_others" });
    answer(w, "reading-group", { heavy: true, helpKind: "emergency" });
    assert.deepEqual(await g.changeGroup({ action: "set-name", displayName: WORDS.heavy }), { kind: "heavy", helpKind: "emergency" });
    answer(w, "reading-group", { refused: true });
    assert.deepEqual(await g.changeGroup({ action: "set-name", displayName: "Someone" }), { kind: "refused" });
    assert.deepEqual(w.logs.slice(logsBefore), [], "no log line");
    assert.deepEqual(output, []);
    assert.deepEqual((await g.readMyGroups()).map((group) => group.name), [GROUP_NAME], "nothing changed");
    answer(w, "reading-group", { ok: true }, () => {
      w.server.state.readingGroups.find((row) => row.id === GROUP).name = "Dawn Readers";
    });
    assert.deepEqual(await g.changeGroup({ action: "rename", groupId: GROUP, name: "Dawn Readers" }), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "rename", groupId: GROUP, name: "Dawn Readers" });
    assert.deepEqual((await g.readMyGroups()).map((group) => group.name), ["Dawn Readers"]);
    answer(w, "reading-group", { ok: true }, () => {
      w.server.state.readingGroups.find((row) => row.id === GROUP).leader_id = "user_b";
    });
    assert.deepEqual(await g.changeGroup({ action: "hand-over", groupId: GROUP, userId: "user_b" }), { kind: "ok", data: true });
    assert.equal((await g.readMyGroups())[0].isLeader, false, "no longer the leader");
    answer(w, "reading-group", { inviteCode: SECOND_CODE });
    assert.deepEqual(await g.newInviteCode(GROUP), { kind: "ok", data: SECOND_CODE });
    setOnline(w, false);
    assert.equal((await g.openGroup(GROUP)).group.inviteCode, SECOND_CODE, "the open group shows the new code");
    setOnline(w, true);
    answer(w, "reading-group", { ok: true }, () => {
      w.server.state.readingGroups = [];
      w.server.state.groupMembers = [];
      w.server.state.readingJourneys.find((row) => row.id === JOURNEY).group_id = null;
    });
    assert.deepEqual(await g.deleteGroup(GROUP), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "delete", groupId: GROUP });
    assert.deepEqual(await g.readMyGroups(), []);
    const journey = await r.readJourney(JOURNEY);
    assert.deepEqual([journey.groupId, journey.dayOne], [null, "2026-01-01"], "its journey reads on alone");
    assert.deepEqual(w.analyticsCalls, []);
  });
}

// ================================================================== posts, hearts, reports and blocks
async function postChecks() {
  await test("thread: a day's posts and replies come oldest first with their hearts (how many, and whether one is the person's), read under the grants; a hidden post, a blocked person's posts (either way round), another day's and another group's never show; offline the session's copy, and nothing once the memory is forgotten", async (w) => {
    const g = groupsOf(w);
    seedGroup(w, { members: ["user_a", "user_b", "user_c"] });
    seedGroup(w, { id: OTHER_GROUP, name: OTHER_NAME, members: ["user_b"] });
    const first = seedPost(w, { userId: "user_b", body: WORDS.theirs });
    const reply = seedPost(w, { userId: "user_a", body: WORDS.mine, parentId: first });
    seedPost(w, { userId: "user_b", body: WORDS.hidden, hiddenAt: "2026-10-25T10:00:00.000Z" });
    seedPost(w, { userId: "user_c", body: WORDS.blocked });
    seedPost(w, { userId: "user_b", day: 2 });
    seedPost(w, { userId: "user_b", groupId: OTHER_GROUP });
    // user_c blocked the person: neither sees the other's posts.
    w.server.state.userBlocks.push({ blocker_id: "user_c", blocked_id: "user_a", blocked_name: NAMES.user_a, created_at: "2026-10-20T09:00:00.000Z" });
    w.server.state.groupHearts.push(
      { post_id: first, user_id: "user_a", created_at: "2026-10-25T09:00:00.000Z" },
      { post_id: first, user_id: "user_b", created_at: "2026-10-25T09:01:00.000Z" },
    );
    setOnline(w, false);
    assert.equal(await g.loadThread(GROUP, 1), null, "offline and never read: nothing");
    setOnline(w, true);
    const posts = await g.loadThread(GROUP, 1);
    assert.notEqual(posts, null, "the thread was read under the grants");
    assert.deepEqual(
      posts.map((post) => [post.id, post.userId, post.parentId, post.body, post.hearts, post.hearted]),
      [
        [first, "user_b", null, WORDS.theirs, 2, true],
        [reply, "user_a", first, WORDS.mine, 0, false],
      ],
    );
    const asked = w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_group_posts");
    assert.ok(asked.length > 0 && asked.every((request) => /group_id=eq\./.test(request.search) && /day=eq\.1/.test(request.search)), "by the group and the day");
    setOnline(w, false);
    assert.deepEqual(await g.loadThread(GROUP, 1), posts, "offline: the session's copy");
    assert.equal(await g.loadThread(GROUP, 2), null, "another day was never read");
    g.forgetGroupMemory();
    assert.equal(await g.loadThread(GROUP, 1), null, "forgotten at sign-out");
    setOnline(w, true);
  });

  await test("posts: offline nothing is sent; a heavy post answers only the help line's kind, is kept nowhere, sends no event and writes no log line; a refused post, a link, the day's limit and a person no longer in the group each have their line and send no event; a published post and a reply join the day's thread at once and each sends one event with no properties", async (w) => {
    const g = groupsOf(w);
    const c = copyOf(w);
    seedGroup(w);
    setOnline(w, false);
    assert.deepEqual(await g.sendPost(GROUP, 3, WORDS.mine, null), { kind: "error", code: "NETWORK", message: c.groups.post.offline });
    setOnline(w, true);
    const logsBefore = w.logs.length;
    answer(w, "group-post", { heavy: true, helpKind: "crisis" });
    assert.deepEqual(await g.sendPost(GROUP, 3, WORDS.heavy, null), { kind: "heavy", helpKind: "crisis" });
    assert.deepEqual(lastBody(w, "group-post"), { action: "post", groupId: GROUP, day: 3, body: WORDS.heavy });
    assert.deepEqual(w.analyticsCalls, [], "no event");
    assert.deepEqual(w.logs.slice(logsBefore), [], "no log line");
    assert.deepEqual(output, []);
    setOnline(w, false);
    assert.equal(await g.loadThread(GROUP, 3), null, "kept nowhere, not even in memory");
    setOnline(w, true);
    answer(w, "group-post", { refused: true });
    assert.deepEqual(await g.sendPost(GROUP, 3, WORDS.mine, null), { kind: "refused" });
    refuse(w, "group-post", "LINK");
    assert.deepEqual(await g.sendPost(GROUP, 3, WORDS.mine, null), { kind: "error", code: "LINK", message: c.groups.post.link });
    refuse(w, "group-post", "RATE_LIMITED");
    assert.deepEqual(await g.sendPost(GROUP, 3, WORDS.mine, null), { kind: "error", code: "RATE_LIMITED", message: c.groups.post.limit });
    refuse(w, "group-post", "NOT_MEMBER");
    assert.deepEqual(await g.sendPost(GROUP, 3, WORDS.mine, null), { kind: "error", code: "NOT_MEMBER", message: c.groups.post.notMember });
    assert.deepEqual(w.analyticsCalls, [], "nothing published, no event");
    const post = { id: POST_ID, groupId: GROUP, userId: "user_a", day: 3, parentId: null, body: WORDS.mine, createdAt: "2026-10-25T12:00:00.000Z" };
    answer(w, "group-post", { post });
    assert.deepEqual(await g.sendPost(GROUP, 3, WORDS.mine, null), {
      kind: "ok",
      data: { id: POST_ID, userId: "user_a", day: 3, parentId: null, body: WORDS.mine, createdAt: post.createdAt, hearts: 0, hearted: false },
    });
    answer(w, "group-post", { post: { ...post, id: REPLY_ID, parentId: POST_ID } });
    assert.equal((await g.sendPost(GROUP, 3, WORDS.mine, POST_ID)).kind, "ok");
    assert.deepEqual(lastBody(w, "group-post"), { action: "post", groupId: GROUP, day: 3, body: WORDS.mine, parentId: POST_ID });
    setOnline(w, false);
    assert.deepEqual((await g.loadThread(GROUP, 3)).map((item) => item.id), [POST_ID, REPLY_ID], "the day's thread has them at once");
    setOnline(w, true);
    assert.deepEqual(w.analyticsCalls, [["group_post_sent", {}], ["group_post_sent", {}]]);
  });

  await test("hearts: a heart sends only the post's id, and a second whose answer was lost is the same heart; taking it back deletes the person's own heart and no one else's; offline nothing is sent", async (w) => {
    const g = groupsOf(w);
    seedGroup(w);
    const post = seedPost(w, { userId: "user_b" });
    w.server.state.groupHearts.push({ post_id: post, user_id: "user_b", created_at: "2026-10-25T09:00:00.000Z" });
    assert.equal(await g.setHeart(post, true), true);
    assert.equal(await g.setHeart(post, true), true, "the same heart");
    assert.deepEqual(w.server.state.groupHearts.map((heart) => heart.user_id).sort(), ["user_a", "user_b"]);
    const inserts = w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_group_hearts" && request.method === "POST");
    assert.equal(inserts.length, 2);
    assert.ok(inserts.every((request) => JSON.stringify(Object.keys(request.body)) === JSON.stringify(["post_id"])), "only the post's id");
    assert.equal(await g.setHeart(post, false), true);
    assert.deepEqual(w.server.state.groupHearts.map((heart) => heart.user_id), ["user_b"], "only the person's own heart went");
    setOnline(w, false);
    const before = w.server.state.requests.length;
    assert.equal(await g.setHeart(post, true), false);
    assert.equal(w.server.state.requests.length, before, "nothing sent offline");
    setOnline(w, true);
  });

  await test("report and block: a report names the post or the member, the group and one reason, and answers the same whatever happened; a block names the group and the member, and the open group reads again; Blocked people lists the person's own blocks, newest first, never someone else's, and Unblock deletes only their own; offline nothing is sent", async (w) => {
    const g = groupsOf(w);
    seedGroup(w, { members: ["user_a", "user_b", "user_c"] });
    const post = seedPost(w, { userId: "user_b" });
    answer(w, "group-post", { ok: true });
    assert.deepEqual(await g.report({ groupId: GROUP, postId: post }, "unkind"), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "group-post"), { action: "report", groupId: GROUP, postId: post, reason: "unkind" });
    answer(w, "group-post", { ok: true });
    assert.deepEqual(await g.report({ groupId: GROUP, userId: "user_c" }, "worried"), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "group-post"), { action: "report", groupId: GROUP, userId: "user_c", reason: "worried" });
    let emitted = 0;
    const unsubscribe = g.subscribeGroups(() => void (emitted += 1));
    answer(w, "group-post", { ok: true }, () => {
      w.server.state.userBlocks.push({ blocker_id: "user_a", blocked_id: "user_b", blocked_name: NAMES.user_b, created_at: "2026-10-25T12:00:00.000Z" });
    });
    assert.deepEqual(await g.blockMember(GROUP, "user_b"), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "group-post"), { action: "block", groupId: GROUP, userId: "user_b" });
    assert.equal(emitted, 1, "the open group reads again");
    unsubscribe();
    w.server.state.userBlocks.push(
      { blocker_id: "user_a", blocked_id: "user_c", blocked_name: NAMES.user_c, created_at: "2026-10-24T12:00:00.000Z" },
      { blocker_id: "user_c", blocked_id: "user_a", blocked_name: NAMES.user_a, created_at: "2026-10-25T13:00:00.000Z" },
    );
    assert.deepEqual(await g.readBlocks(), [
      { blockedId: "user_b", name: NAMES.user_b, createdAt: "2026-10-25T12:00:00.000Z" },
      { blockedId: "user_c", name: NAMES.user_c, createdAt: "2026-10-24T12:00:00.000Z" },
    ]);
    assert.equal(await g.unblock("user_b"), true);
    assert.deepEqual(
      w.server.state.userBlocks.map((row) => [row.blocker_id, row.blocked_id]),
      [
        ["user_a", "user_c"],
        ["user_c", "user_a"],
      ],
      "only the person's own block went",
    );
    setOnline(w, false);
    assert.equal(await g.readBlocks(), null);
    assert.equal(await g.unblock("user_c"), false);
    assert.equal((await g.report({ groupId: GROUP, postId: post }, "spam")).code, "NETWORK");
    assert.equal((await g.blockMember(GROUP, "user_c")).code, "NETWORK");
    setOnline(w, true);
  });

  await test("count: Thoughts shared counts the person's own posts and replies that still show in the group, not another member's, another group's or a hidden one; offline it is not known", async (w) => {
    const g = groupsOf(w);
    seedGroup(w, { members: ["user_a", "user_b"] });
    seedGroup(w, { id: OTHER_GROUP, name: OTHER_NAME, members: ["user_a"] });
    const first = seedPost(w, { userId: "user_a", body: WORDS.mine });
    seedPost(w, { userId: "user_a", body: WORDS.mine, parentId: first });
    seedPost(w, { userId: "user_a", day: 9, body: WORDS.mine });
    seedPost(w, { userId: "user_a", body: WORDS.hidden, hiddenAt: "2026-10-25T10:00:00.000Z" });
    seedPost(w, { userId: "user_b" });
    seedPost(w, { userId: "user_a", groupId: OTHER_GROUP });
    assert.equal(await g.countMyGroupPosts(GROUP), 3);
    setOnline(w, false);
    assert.equal(await g.countMyGroupPosts(GROUP), null);
    setOnline(w, true);
  });

  await test("refresh: a journey kept on the phone from before a group's days counted from its start takes its day one from the server at the next read, and its day with it; nothing is sent for it", async (w) => {
    const r = readingOf(w);
    // As a phone that had the journey before the update holds it: with its group and no day one. The server has given it one.
    const before = groupJourney({ dayOne: null });
    serverJourney(w, { ...before, dayOne: "2026-10-23" });
    await r.keepServerJourney(before);
    const { dayOn, dayOneOf, parseIsoDate } = w.use("@/utils/planCalendar");
    const plan = w.use("@/constants/readingPlans").planById(SIX);
    const dayOf = (journey) => dayOn(plan, parseIsoDate(journey.startsOn), DAY(2026, 10, 25), dayOneOf(journey));
    assert.deepEqual(dayOf(await r.readJourney(JOURNEY)), { kind: "day", day: 1 }, "until then it counts from its own start");
    await r.refreshReading(true);
    const kept = await r.readJourney(JOURNEY);
    assert.deepEqual([kept.dayOne, kept.groupId, kept.startsOn], ["2026-10-23", GROUP, "2026-10-25"]);
    assert.deepEqual(dayOf(kept), { kind: "day", day: 3 }, "the group's day");
    const reads = w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_journeys");
    assert.ok(reads.length > 0 && reads.every((request) => request.method === "GET" && new URLSearchParams(request.search).get("select").split(",").includes("day_one")), "read, never written");
    assert.equal(await r.countPendingReadingChanges(), 0);
  });

  await test("refresh: a server answer read before a journey was written from a function's answer (a group created, joined or left) never undoes that write: the journey stays, its group stays as the answer said, and the server is read once more", async (w) => {
    const r = readingOf(w);
    const journey = groupJourney();
    serverJourney(w, journey);
    let older = true;
    w.server.state.forceResponse = ({ method, path }) => {
      if (!older || method !== "GET" || path !== "/rest/v1/reading_journeys") return undefined;
      older = false;
      // The plans were read just before the group was made; the phone keeps the function's answer meanwhile.
      void r.keepServerJourney(journey);
      return W.json(200, []);
    };
    await r.refreshReading(true);
    const kept = await r.readJourney(JOURNEY);
    assert.ok(kept !== null, "the older answer did not take the journey away");
    assert.equal(kept.groupId, GROUP);
    const reads = () => w.server.state.requests.filter((request) => request.method === "GET" && request.path === "/rest/v1/reading_journeys").length;
    assert.equal(reads(), 2, "the server was read once more");
    // Left meanwhile: an answer that still names the group does not put it back.
    older = true;
    w.server.state.forceResponse = ({ method, path }) => {
      if (!older || method !== "GET" || path !== "/rest/v1/reading_journeys") return undefined;
      older = false;
      const answer = W.json(200, [serverRowOf(journey)]);
      w.server.state.readingJourneys.find((row) => row.id === JOURNEY).group_id = null;
      void r.detachGroupJourneys(GROUP, false);
      return answer;
    };
    await r.refreshReading(true);
    assert.equal((await r.readJourney(JOURNEY)).groupId, null, "the older answer did not put the group back");
    assert.equal(reads(), 4);
    w.server.state.forceResponse = undefined;
  });

  await test("sign-out: forgetting the group memory drops the open groups and threads held for the session, the switch's answer and a waiting code, and the next look at the person's groups asks the server at once", async (w) => {
    const g = groupsOf(w);
    const store = storeOf(w);
    seedGroup(w);
    seedPost(w);
    const memberships = () =>
      w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_group_members" && /user_id=eq\./.test(request.search)).length;
    await g.refreshMyGroups();
    assert.equal(memberships(), 1);
    await g.refreshMyGroups();
    assert.equal(memberships(), 1, "at most once a minute");
    await g.openGroup(GROUP);
    await g.loadThread(GROUP, 1);
    store.getState().setStatus(true, Date.now());
    store.getState().setPendingCode(CODE);
    g.forgetGroupMemory();
    assert.deepEqual([store.getState().enabled, store.getState().checkedAt, store.getState().pendingCode], [null, null, null]);
    setOnline(w, false);
    assert.deepEqual(await g.openGroup(GROUP), { kind: "offline" });
    assert.equal(await g.loadThread(GROUP, 1), null);
    setOnline(w, true);
    await g.refreshMyGroups();
    assert.equal(memberships(), 2, "asked again at once");
  });
}

// ================================================================== an answer that comes after a sign-out
async function lateChecks() {
  const nextPerson = async (w) => {
    await w.use("@/db/database").deleteUserDatabase("user_a");
    groupsOf(w).forgetGroupMemory();
    w.use("@/services/supabaseClient").setSupabaseSession(null);
    await w.signIn({ id: "user_b", getToken: async () => "tokB" });
  };
  // The answers from the nth request on are held until the check lets them go.
  const holdFrom = (w, nth) => {
    const { state } = w.server;
    const from = state.requests.length + nth;
    let open;
    let held = 0;
    const gate = new Promise((resolve) => (open = resolve));
    Object.defineProperty(state, "gate", {
      configurable: true,
      get: () => {
        if (state.requests.length < from) return null;
        held += 1;
        return gate;
      },
    });
    return {
      held: async () => {
        for (let i = 0; i < 400 && held === 0; i += 1) await W.settle(1);
        assert.equal(held, 1, "the answer is on its way");
      },
      letGo: () => {
        Object.defineProperty(state, "gate", { configurable: true, writable: true, value: null });
        open();
      },
    };
  };

  for (const [which, nth] of [["the first", 1], ["the second", 2]]) {
    await test(`sign-out: the person's groups are read in two requests; ${which} one's answer that comes when another account has signed in writes nothing, tells the push service nothing, and the next look reads the other's own`, async (w) => {
      const g = groupsOf(w);
      seedGroup(w, { members: ["user_a"] });
      seedGroup(w, { id: OTHER_GROUP, name: OTHER_NAME, members: ["user_b"] });
      const { held, letGo } = holdFrom(w, nth);
      const asked = g.refreshMyGroups(true);
      await held();
      await nextPerson(w);
      // What the other person's phone keeps already.
      await w.use("@/db/groupDb").keepGroups([{ id: OTHER_GROUP, name: OTHER_NAME, planId: SIX, startsOn: "2026-01-01", isLeader: true }]);
      letGo();
      await asked;
      assert.deepEqual((await g.readMyGroups()).map((group) => group.id), [OTHER_GROUP], "neither the first person's group, nor no group");
      assert.deepEqual(w.pushCalls, []);
      await g.refreshMyGroups();
      assert.deepEqual((await g.readMyGroups()).map((group) => group.id), [OTHER_GROUP]);
      assert.deepEqual(w.pushCalls, ["groups read 1"]);
    });
  }

  await test("sign-out: a group joined whose answer comes when another account has signed in puts no plan and no group on the other's phone", async (w) => {
    const g = groupsOf(w);
    answer(w, "reading-group", { groupId: GROUP, journey: groupJourney() });
    const { held, letGo } = holdFrom(w, 1);
    const asked = g.joinGroup(CODE, NAMES.user_a, DAY(2026, 10, 25));
    await held();
    await nextPerson(w);
    letGo();
    assert.notEqual((await asked).kind, "ok");
    assert.deepEqual([await readingOf(w).readJourneys(), await g.readMyGroups(), w.pushCalls], [[], [], []]);
  });
}

// ================================================================== prompt 48: sharing, encouragement, the facts and the push token
async function sharingChecks() {
  const FOUR = { shareFinishedDays: true, shareProgress: true, welcomeEncouragement: true, notificationsOn: true };

  await test("sharing: the four switches are read and changed online only; a change sends only that switch and the answer is all four; a sharing switch turned on sends the facts again, forgotten first, and turning one off or changing the other two sends none; a refusal has its line, an answer of another shape is not trusted, and no switch sends an event", async (w) => {
    const g = groupsOf(w);
    const c = copyOf(w);
    setOnline(w, false);
    assert.deepEqual(await g.readSharing(GROUP), { kind: "error", code: "NETWORK", message: c.groups.post.actionOffline });
    assert.deepEqual(await g.setSharing(GROUP, { shareProgress: false }), { kind: "error", code: "NETWORK", message: c.groups.post.actionOffline });
    setOnline(w, true);
    answer(w, "reading-group", FOUR);
    assert.deepEqual(await g.readSharing(GROUP), { kind: "ok", data: FOUR });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "sharing", groupId: GROUP });
    answer(w, "reading-group", { ...FOUR, shareProgress: false });
    assert.deepEqual(await g.setSharing(GROUP, { shareProgress: false }), { kind: "ok", data: { ...FOUR, shareProgress: false } });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "set-sharing", groupId: GROUP, shareProgress: false });
    assert.deepEqual(w.factsCalls, [], "a switch turned off sends no facts");
    answer(w, "reading-group", FOUR);
    await g.setSharing(GROUP, { shareProgress: true });
    assert.deepEqual(w.factsCalls, [`forget ${GROUP}`, "share"], "turned on: forgotten, then sent again");
    answer(w, "reading-group", { ...FOUR, shareFinishedDays: false });
    await g.setSharing(GROUP, { shareFinishedDays: false });
    answer(w, "reading-group", FOUR);
    await g.setSharing(GROUP, { shareFinishedDays: true });
    assert.deepEqual(w.factsCalls.slice(2), [`forget ${GROUP}`, "share"], "the other sharing switch too");
    answer(w, "reading-group", { ...FOUR, notificationsOn: false });
    await g.setSharing(GROUP, { notificationsOn: false });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "set-sharing", groupId: GROUP, notificationsOn: false });
    answer(w, "reading-group", { ...FOUR, notificationsOn: false, welcomeEncouragement: false });
    await g.setSharing(GROUP, { welcomeEncouragement: false });
    assert.equal(w.factsCalls.length, 4, "notifications and encouragement send no facts");
    refuse(w, "reading-group", "NOT_MEMBER");
    assert.deepEqual(await g.setSharing(GROUP, { shareProgress: false }), { kind: "error", code: "NOT_MEMBER", message: c.groups.post.notMember });
    answer(w, "reading-group", { ...FOUR, shareProgress: "yes" });
    assert.deepEqual(await g.readSharing(GROUP), { kind: "error", code: "UNKNOWN", message: c.groups.post.actionFailed }, "another shape");
    assert.deepEqual(w.analyticsCalls, [], "no event for a switch");
  });

  await test("encourage: offline nothing is sent; the member and the line's key are sent, never words; sent, the open group shows it at once (offline too) and one event goes with no properties; a second within a day and a member who turned it off have their lines, NOT_FOUND (a block either way, which is never told) the plain failure, and none sends an event", async (w) => {
    const g = groupsOf(w);
    const c = copyOf(w);
    seedGroup(w, { members: ["user_a", "user_b", "user_c"] });
    await keptJourney(w);
    await g.refreshMyGroups(true);
    const opened = await g.openGroup(GROUP);
    assert.deepEqual([opened.sent, opened.received], [[], []]);
    setOnline(w, false);
    assert.deepEqual(await g.encourage(GROUP, "user_b", "praying"), { kind: "error", code: "NETWORK", message: c.groups.post.actionOffline });
    setOnline(w, true);
    answer(w, "reading-group", { ok: true }, () =>
      w.server.state.groupEncouragements.push({
        id: "e0000000-0000-4000-8000-000000000048",
        group_id: GROUP,
        sender_id: "user_a",
        recipient_id: "user_b",
        line: "praying",
        sent_at: new Date(W.clock.now).toISOString(),
      })
    );
    assert.deepEqual(await g.encourage(GROUP, "user_b", "praying"), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "encourage", groupId: GROUP, recipientId: "user_b", line: "praying" });
    assert.deepEqual(w.analyticsCalls, [["encouragement_sent", {}]], "one event, no properties");
    setOnline(w, false);
    const kept = await g.openGroup(GROUP);
    assert.deepEqual(kept.sent.map((item) => [item.userId, item.line]), [["user_b", "praying"]], "shown at once, offline too");
    setOnline(w, true);
    const again = await g.openGroup(GROUP);
    assert.deepEqual(again.sent.map((item) => [item.userId, item.line]), [["user_b", "praying"]], "and read back from the server");
    refuse(w, "reading-group", "ENCOURAGED_RECENTLY");
    assert.deepEqual(await g.encourage(GROUP, "user_b", "together"), { kind: "error", code: "ENCOURAGED_RECENTLY", message: c.groups.encourage.already });
    refuse(w, "reading-group", "NOT_WELCOME");
    assert.deepEqual(await g.encourage(GROUP, "user_c", "keep_going"), { kind: "error", code: "NOT_WELCOME", message: c.groups.encourage.notWelcome });
    refuse(w, "reading-group", "NOT_FOUND");
    assert.deepEqual(await g.encourage(GROUP, "user_c", "keep_going"), { kind: "error", code: "NOT_FOUND", message: c.groups.post.actionFailed });
    assert.equal(w.analyticsCalls.length, 1, "no event for a refusal");
    assert.equal(c.groups.encourage.already, "You’ve already encouraged them today.");
    assert.equal(c.groups.encourage.notWelcome, "They aren’t receiving encouragement right now.");
  });

  await test("members: each member's welcome and two facts are read with their name under the grants, never the switches; the person's encouragement of the last 24 hours is read by their own id, sent and received, and an older one, another person's, another group's and an unknown line are dropped; a block either way hides both directions", async (w) => {
    const g = groupsOf(w);
    seedGroup(w, { members: ["user_a", "user_b", "user_c"] });
    const row = (userId) => w.server.state.groupMembers.find((item) => item.group_id === GROUP && item.user_id === userId);
    Object.assign(row("user_b"), { welcome_encouragement: true, finished_on: "2026-10-25", days_read: 12 });
    Object.assign(row("user_c"), { welcome_encouragement: false, finished_on: null, days_read: 3 });
    const at = (ms) => new Date(W.clock.now - ms).toISOString();
    const cheer = (id, groupId, senderId, recipientId, line, sentAt) => ({
      id: `e000000${id}-0000-4000-8000-000000000048`,
      group_id: groupId,
      sender_id: senderId,
      recipient_id: recipientId,
      line,
      sent_at: sentAt,
    });
    w.server.state.groupEncouragements.push(
      cheer(1, GROUP, "user_b", "user_a", "praying", at(HOUR)),
      cheer(2, GROUP, "user_a", "user_b", "keep_going", at(2 * HOUR)),
      cheer(3, GROUP, "user_c", "user_a", "together", at(25 * HOUR)),
      cheer(4, GROUP, "user_c", "user_a", "shouting", at(HOUR)),
      cheer(5, GROUP, "user_b", "user_c", "praying", at(HOUR)),
      cheer(6, OTHER_GROUP, "user_b", "user_a", "praying", at(HOUR)),
    );
    await keptJourney(w);
    await g.refreshMyGroups(true);
    const opened = await g.openGroup(GROUP);
    assert.deepEqual(
      opened.members.map((member) => [member.userId, member.welcomesEncouragement, member.finishedOn, member.daysRead]),
      [
        ["user_a", true, null, null],
        ["user_b", true, "2026-10-25", 12],
        ["user_c", false, null, 3],
      ],
    );
    assert.deepEqual(opened.received, [{ userId: "user_b", line: "praying", sentAt: at(HOUR) }]);
    assert.deepEqual(opened.sent, [{ userId: "user_b", line: "keep_going", sentAt: at(2 * HOUR) }]);
    const reads = w.server.state.requests.filter((request) => request.path === "/rest/v1/group_encouragements");
    assert.equal(reads.length, 2, "one read for each direction");
    for (const request of reads) assert.match(request.search, /(sender_id|recipient_id)=eq\.user_a/, "by the person's own id");
    w.server.state.userBlocks.push({ blocker_id: "user_b", blocked_id: "user_a", blocked_name: NAMES.user_a, created_at: at(0) });
    const blocked = await g.openGroup(GROUP);
    assert.deepEqual([blocked.sent, blocked.received], [[], []], "a block hides both directions");
    assert.deepEqual(blocked.members.map((member) => member.userId), ["user_a", "user_c"]);
  });

  await test("facts: today's completion goes as the phone's own date and the days read as the plan's page counts them (a day read ahead of its date is one, since 2026-12-30), and only when they changed; forgotten, the same go again; offline nothing goes; a reading change the server confirmed sends them two seconds after the last one", async (w) => {
    const g = groupsOf(w);
    const r = readingOf(w);
    const facts = w.use("@/services/groupFacts");
    const stop = facts.startGroupFacts();
    try {
      // The group began on January 1: 25 October is its day 117 of the six-month plan, the second time round (the app's own
      // calendar says so), for the member who joined that day too.
      const { dayOn, parseIsoDate } = w.use("@/utils/planCalendar");
      const plan = w.use("@/constants/readingPlans").planById(SIX);
      const state = dayOn(plan, parseIsoDate("2026-10-25"), w.use("@/hooks/useReadingPlans").todayCalendar(), parseIsoDate("2026-01-01"));
      assert.deepEqual(state, { kind: "day", day: 117 });
      const TODAY = state.day;
      seedGroup(w, { members: ["user_a", "user_b"] });
      await keptJourney(w);
      await g.refreshMyGroups(true);
      answer(w, "reading-group", { ok: true });
      await facts.shareGroupFacts();
      assert.deepEqual(lastBody(w, "reading-group"), { action: "progress", groupId: GROUP, finishedOn: null, daysRead: 0 });
      await facts.shareGroupFacts();
      assert.equal(calls(w, "reading-group").length, 1, "unchanged: nothing goes");
      await r.setReadingRead(JOURNEY, TODAY, 0, true);
      answer(w, "reading-group", { ok: true });
      await facts.shareGroupFacts();
      assert.deepEqual(lastBody(w, "reading-group"), { action: "progress", groupId: GROUP, finishedOn: "2026-10-25", daysRead: 1 });
      await r.setReadingRead(JOURNEY, TODAY + 2, 0, true);
      answer(w, "reading-group", { ok: true });
      await facts.shareGroupFacts();
      assert.deepEqual(lastBody(w, "reading-group"), { action: "progress", groupId: GROUP, finishedOn: "2026-10-25", daysRead: 2 }, "a day read ahead of its date is a day read");
      await facts.shareGroupFacts();
      assert.equal(calls(w, "reading-group").length, 3, "unchanged: nothing goes");
      facts.forgetSentFacts(GROUP);
      answer(w, "reading-group", { ok: true });
      await facts.shareGroupFacts();
      assert.deepEqual(lastBody(w, "reading-group"), { action: "progress", groupId: GROUP, finishedOn: "2026-10-25", daysRead: 2 }, "again");
      refuse(w, "reading-group", "RATE_LIMITED");
      facts.forgetSentFacts(GROUP);
      await facts.shareGroupFacts();
      answer(w, "reading-group", { ok: true });
      await facts.shareGroupFacts();
      assert.equal(calls(w, "reading-group").length, 6, "a failure is not remembered: the next moment sends them");
      await r.setReadingRead(JOURNEY, TODAY, 0, false);
      setOnline(w, false);
      await facts.shareGroupFacts();
      assert.equal(calls(w, "reading-group").length, 6, "nothing offline");
      setOnline(w, true);
      answer(w, "reading-group", { ok: true });
      await w.startEngine();
      for (let i = 0; i < 400 && (await r.countPendingReadingChanges()) > 0; i += 1) await W.settle(2);
      assert.equal(await r.countPendingReadingChanges(), 0, "the changes reached the server");
      await W.settle(10);
      assert.equal(calls(w, "reading-group").length, 6, "not before two seconds");
      await W.advance(2_000);
      await W.settle(20);
      assert.deepEqual(lastBody(w, "reading-group"), { action: "progress", groupId: GROUP, finishedOn: null, daysRead: 1 }, "two seconds after: today unticked, the day read ahead still read");
    } finally {
      stop();
    }
  }, { groupFacts: "real" });

  await test("push: a create or a join keeps the groups first, then asks the push service (the question or the token is the service's); each read of the groups from the server reports their count, and leaving, a deleted group and a group the person is no longer in report the count left; a create or a join that did not happen asks nothing", async (w) => {
    const g = groupsOf(w);
    const c = copyOf(w);
    const input = { name: GROUP_NAME, displayName: NAMES.user_a, planId: SIX, startsOn: DAY(2026, 10, 25) };
    setOnline(w, false);
    await g.createGroup(input);
    setOnline(w, true);
    answer(w, "reading-group", { refused: true });
    await g.createGroup(input);
    refuse(w, "reading-group", "INVITE_INVALID");
    await g.joinGroup(CODE, NAMES.user_a, DAY(2026, 10, 25));
    assert.deepEqual(w.pushCalls, [], "nothing for what did not happen");
    const journey = groupJourney({ dayOne: "2026-10-25" });
    answer(w, "reading-group", { groupId: GROUP, journey }, () => {
      seedGroup(w, { members: ["user_a"], startsOn: "2026-10-25" });
      serverJourney(w, journey);
    });
    await g.createGroup(input);
    await W.settle(10);
    assert.deepEqual(w.pushCalls, ["groups read 1", "after join"], "the group kept first, then the token or the question");
    seedGroup(w, { id: OTHER_GROUP, name: OTHER_NAME, members: ["user_b"], startsOn: "2026-10-25", planId: OTHER_PLAN });
    const second = groupJourney({ id: SECOND_JOURNEY, groupId: OTHER_GROUP, planId: OTHER_PLAN });
    answer(w, "reading-group", { groupId: OTHER_GROUP, journey: second }, () => {
      w.server.state.readingGroups.find((row) => row.id === OTHER_GROUP).members.push("user_a");
      w.server.state.groupMembers.push(memberRow(OTHER_GROUP, "user_a", 1));
      serverJourney(w, second);
    });
    await g.joinGroup(SECOND_CODE, NAMES.user_a, DAY(2026, 10, 25));
    await W.settle(10);
    assert.deepEqual(w.pushCalls.slice(2), ["groups read 2", "after join"]);
    answer(w, "reading-group", { ok: true }, () => serverLeaves(w, GROUP));
    await g.leaveGroup(GROUP, false);
    await W.settle(10);
    assert.equal(w.pushCalls.at(-1), "groups read 1", "one group left");
    serverLeaves(w, OTHER_GROUP);
    assert.deepEqual(await g.openGroup(OTHER_GROUP), { kind: "gone", message: c.groups.post.notMember });
    await W.settle(10);
    assert.equal(w.pushCalls.at(-1), "groups read 0", "removed from the last group: the token goes");
    w.server.state.readingGroups = w.server.state.readingGroups.filter((row) => row.id !== GROUP);
    w.server.state.groupMembers = w.server.state.groupMembers.filter((row) => row.group_id !== GROUP);
    seedGroup(w, { members: ["user_a"], startsOn: "2026-10-25" });
    await g.refreshMyGroups(true);
    assert.equal(w.pushCalls.at(-1), "groups read 1");
    answer(w, "reading-group", { ok: true }, () => {
      w.server.state.readingGroups = w.server.state.readingGroups.filter((row) => row.id !== GROUP);
      w.server.state.groupMembers = w.server.state.groupMembers.filter((row) => row.group_id !== GROUP);
    });
    assert.deepEqual(await g.deleteGroup(GROUP), { kind: "ok", data: true });
    await W.settle(10);
    assert.equal(w.pushCalls.at(-1), "groups read 0", "the last group deleted: the token goes");
    assert.ok(!w.pushCalls.includes("sign out") && !w.pushCalls.includes("allow"));
  });

  await test("push: once a session, as soon as the account's database is open, the switch is read and then, while groups are open, the person's groups, so the token follows them from the session's start whatever screen is in front; nothing before the database is open, nothing more in the session, nothing once it ended; with groups closed or offline no groups are read", async (w) => {
    const g = groupsOf(w);
    const store = storeOf(w);
    const offline = w.use("@/store/offlineStore").useOfflineStore;
    seedGroup(w);
    const memberships = () =>
      w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_group_members" && /user_id=eq\./.test(request.search)).length;
    const counts = () => [calls(w, "reading-group").length, memberships(), w.pushCalls.length];
    // A sign-in: the session starts while the account's database is still opening.
    offline.getState().setDatabase("closed");
    let stop = g.readGroupsAtSessionStart();
    await W.settle(10);
    assert.deepEqual(counts(), [0, 0, 0], "nothing before the database is open");
    answer(w, "reading-group", { enabled: true });
    offline.getState().setDatabase("ready");
    await W.settle(10);
    assert.deepEqual(lastBody(w, "reading-group"), { action: "status" });
    assert.equal(memberships(), 1);
    assert.deepEqual(w.pushCalls, ["groups read 1"], "the token follows the groups at once");
    offline.getState().setDatabase("closed");
    offline.getState().setDatabase("ready");
    await W.settle(10);
    assert.deepEqual(counts(), [1, 1, 1], "once a session");
    stop();
    // An app start: the database is open already. The switch is asked again however recent its last answer is (2026-12-28: groups
    // switched on in the evening stayed hidden on a phone that had asked in the afternoon, however often the app was opened).
    answer(w, "reading-group", { enabled: true });
    stop = g.readGroupsAtSessionStart();
    await W.settle(10);
    assert.deepEqual(counts(), [2, 2, 2]);
    assert.equal(w.pushCalls.at(-1), "groups read 1");
    stop();
    // A session that ended before its database opened reads nothing.
    offline.getState().setDatabase("closed");
    stop = g.readGroupsAtSessionStart();
    stop();
    offline.getState().setDatabase("ready");
    await W.settle(10);
    assert.deepEqual(counts(), [2, 2, 2], "nothing once the session ended");
    // Groups closed (a sign-out forgot the answer, and the server says no): the switch alone.
    g.forgetGroupMemory();
    answer(w, "reading-group", { enabled: false });
    stop = g.readGroupsAtSessionStart();
    await W.settle(10);
    assert.equal(store.getState().enabled, false);
    assert.deepEqual(counts(), [3, 2, 2], "no groups read while groups are closed");
    stop();
    // Switched on since: the next app start finds out, and the groups are there.
    answer(w, "reading-group", { enabled: true });
    stop = g.readGroupsAtSessionStart();
    await W.settle(10);
    assert.equal(store.getState().enabled, true, "open at the next app start, not a day later");
    assert.deepEqual(counts(), [4, 3, 3]);
    stop();
    // Offline: nothing is asked; a screen's focus reads them later.
    g.forgetGroupMemory();
    setOnline(w, false);
    stop = g.readGroupsAtSessionStart();
    await W.settle(10);
    assert.deepEqual(counts(), [4, 3, 3], "nothing offline");
    stop();
    setOnline(w, true);
    // The auth bridge starts it with the session, right after the push registration, and stops it when the session ends.
    const bridge = read("src/components/SupabaseAuthBridge.tsx");
    const registered = bridge.indexOf("const stopPushRegistration = startPushRegistration();");
    const started = bridge.indexOf("const stopGroupsRead = readGroupsAtSessionStart();");
    assert.ok(registered >= 0 && started > registered, "started after the registration");
    assert.equal(bridge.split("stopGroupsRead();").length - 1, 1, "stopped once, at the session's end");
  });

  await ntest("words: the three lines of encouragement are the server's, key by key and word by word (supabase/functions/_shared/push/words.ts), and the notification's two sentences are the decided ones", async () => {
    const { copy } = makeEnv().use("@/constants/copy");
    const server = read("supabase/functions/_shared/push/words.ts");
    const lines = Object.fromEntries([...server.matchAll(/^\s+(keep_going|praying|together): "([^"]+)",$/gm)].map((match) => [match[1], match[2]]));
    assert.deepEqual(lines, copy.groups.encourage.lines, "the server's three lines are the app's");
    assert.deepEqual(Object.keys(lines), ["keep_going", "praying", "together"]);
    assert.ok(server.includes("return `${name} replied to your post in ${group}.`;"), "a reply's words");
    assert.ok(server.includes("return `${name} sent you encouragement: ${ENCOURAGEMENT_LINES[line]}`;"), "encouragement's words");
    assert.equal(copy.groups.encourage.from("Ruth", copy.groups.encourage.lines.praying), "Encouragement from Ruth: Praying for you today.");
    assert.deepEqual([copy.groups.facts.daysRead(1), copy.groups.facts.daysRead(12)], ["1 day read", "12 days read"]);
    assert.equal(copy.groups.facts.both(copy.groups.facts.readToday, copy.groups.facts.daysRead(12)), "Read today · 12 days read");
    assert.equal(copy.groups.sharing.never, "Your journal, prayers and reflections are never shared.");
  });

  await ntest("router: one group is one screen (RootNavigator's getId): a group notification's navigate with pop goes back to its open group with the tap's section, even from its sharing screen, and another group's opens over it (the real stack router)", async () => {
    const navigator = read("src/navigation/RootNavigator.tsx");
    assert.ok(
      navigator.includes('<Stack.Screen name="ReadingGroup" component={ReadingGroupScreen} getId={({ params }) => params.groupId} />'),
      "the group's screen is identified by its group",
    );
    assert.ok(navigator.includes('<Stack.Screen name="GroupSharing" component={GroupSharingScreen} />'));
    const { createRequire } = require("node:module");
    const { pathToFileURL } = require("node:url");
    const entry = createRequire(path.join(REPO, "package.json")).resolve("@react-navigation/routers");
    const { StackRouter, CommonActions } = await import(pathToFileURL(entry).href);
    const router = StackRouter({});
    const options = {
      routeNames: ["MainTabs", "ReadingGroup", "GroupSharing"],
      routeParamList: {},
      routeGetIdList: { ReadingGroup: ({ params }) => params.groupId },
    };
    let state = router.getInitialState(options);
    const go = (name, params, pop) => {
      state = router.getStateForAction(state, CommonActions.navigate(name, params, pop ? { pop: true } : undefined), options);
      return state.routes.map((route) => [route.name, route.params ?? null]);
    };
    go("ReadingGroup", { groupId: "g1" });
    const opened = state.routes[1].key;
    go("GroupSharing", { groupId: "g1" });
    assert.deepEqual(go("ReadingGroup", { groupId: "g1", section: "discussion", day: 3 }, true), [
      ["MainTabs", null],
      ["ReadingGroup", { groupId: "g1", section: "discussion", day: 3 }],
    ]);
    assert.equal(state.routes[1].key, opened, "the same screen, with the tap's section");
    assert.deepEqual(go("ReadingGroup", { groupId: "g2", section: "today" }, true).map(([name, params]) => [name, params?.groupId]), [
      ["MainTabs", undefined],
      ["ReadingGroup", "g1"],
      ["ReadingGroup", "g2"],
    ]);
  });

  await ntest("router: a day's Comment brings its group to the front with that day's thread and keeps the day's page under it, so Back returns to the reading: the group is pushed over the day when it was not open, and moved over it when it was (the real stack router)", async () => {
    const day = read("src/screens/reading/ReadingDayScreen.tsx");
    assert.ok(day.includes('navigation.navigate("ReadingGroup", { groupId, section: "discussion", day })'), "a plain navigate: with pop it would go back to the group and drop the day's page");
    const { createRequire } = require("node:module");
    const { pathToFileURL } = require("node:url");
    const entry = createRequire(path.join(REPO, "package.json")).resolve("@react-navigation/routers");
    const { StackRouter, CommonActions } = await import(pathToFileURL(entry).href);
    const router = StackRouter({});
    const options = { routeNames: ["MainTabs", "ReadingGroup", "ReadingDay"], routeParamList: {}, routeGetIdList: { ReadingGroup: ({ params }) => params.groupId } };
    let state;
    const names = () => state.routes.map((route) => route.name);
    const go = (name, params) => {
      state = router.getStateForAction(state, CommonActions.navigate(name, params), options);
    };
    const back = () => {
      state = router.getStateForAction(state, CommonActions.goBack(), options);
    };
    const comment = { groupId: "g1", section: "discussion", day: 7 };
    // From Home or the plan: the day, then Comment.
    state = router.getInitialState(options);
    go("ReadingDay", { journeyId: "j1", day: 7 });
    go("ReadingGroup", comment);
    assert.deepEqual([names(), state.routes.at(-1).params], [["MainTabs", "ReadingDay", "ReadingGroup"], comment]);
    back();
    assert.deepEqual(names(), ["MainTabs", "ReadingDay"], "back in the reading");
    // From the group's own Today: the group, its day, then Comment. One group is one screen: the same one comes over the day.
    state = router.getInitialState(options);
    go("ReadingGroup", { groupId: "g1" });
    const opened = state.routes.at(-1).key;
    go("ReadingDay", { journeyId: "j1", day: 7 });
    go("ReadingGroup", comment);
    assert.deepEqual([names(), state.routes.at(-1).params, state.routes.at(-1).key], [["MainTabs", "ReadingDay", "ReadingGroup"], comment, opened]);
    back();
    assert.deepEqual(names(), ["MainTabs", "ReadingDay"], "back in the reading here too");
  });

  await ntest("files: register-push is one of the app's functions; encouragement's event is sent once, by the repository; the sharing screen and the two new sheets send no event and log nothing, and the notification question sheet makes no haptic; the push and facts services log nothing; Today's line lives on the group's screen, the facts and Encourage on its members' page (2026-12-31)", async () => {
    const api = read("src/api/journalApi.ts");
    assert.ok(api.includes('| "register-push"'), "register-push in FunctionName");
    assert.ok(api.includes('callFunction("register-push", request, REGISTER_PUSH_TIMEOUT_MS, isOk)'));
    const repository = read("src/data/groupRepository.ts");
    assert.equal(repository.split('track("encouragement_sent", {})').length - 1, 1, "encouragement_sent once in the repository");
    for (const file of ["src/screens/reading/GroupSharingScreen.tsx", "src/components/groups/EncourageSheet.tsx", "src/components/groups/GroupNotifySheet.tsx", "src/screens/reading/ReadingGroupScreen.tsx", "src/screens/reading/GroupMembersScreen.tsx"]) {
      const text = read(file);
      assert.ok(!text.includes('"encouragement_sent"'), `${file} sends the event itself`);
      assert.ok(!/console\.\w+\(/.test(text), `${file} logs`);
    }
    const question = read("src/components/groups/GroupNotifySheet.tsx");
    for (const banned of ["@/services/haptics", "expo-haptics", "expo-notifications"]) assert.ok(!question.includes(banned), banned);
    for (const file of ["src/services/pushRegistration.ts", "src/services/groupFacts.ts"]) {
      const text = read(file);
      assert.ok(!/console\.\w+\(/.test(text), `${file} logs`);
      assert.ok(!text.includes("expo-notifications"), `${file} imports expo-notifications`);
    }
    const screen = read("src/screens/reading/ReadingGroupScreen.tsx");
    // The screen reads its words as \`words\` (copy.groups).
    assert.ok(screen.includes("const words = copy.groups;"));
    for (const needle of ["words.encourage.from(", "GROUP_ENCOURAGEMENT_SHOWN_MS", '"GroupSharing"', '"GroupMembers"']) {
      assert.ok(screen.includes(needle), needle);
    }
    // What members share, and Encourage, are the members' page's.
    const members = read("src/screens/reading/GroupMembersScreen.tsx");
    assert.ok(members.includes("const words = copy.groups;"));
    for (const needle of ["words.facts.both(", "words.encourage.encourage", "GROUP_ENCOURAGEMENT_SHOWN_MS", "<EncourageSheet"]) {
      assert.ok(members.includes(needle), needle);
      if (needle !== "GROUP_ENCOURAGEMENT_SHOWN_MS") assert.ok(!screen.includes(needle), `${needle} is not the group's screen's any more`);
    }
  });
}

// ================================================================== prompt 50: groups anyone can find
// What the phone keeps: every table's rows (sealed or not) and its storage, read after the app settles.
async function keptSnapshot(w) {
  await W.settle();
  const tables = rawRows(w, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").map((row) => row.name);
  return {
    rows: Object.fromEntries(tables.map((table) => [table, JSON.stringify(rawRows(w, `SELECT * FROM "${table}"`))])),
    storage: JSON.stringify([...w.env.storage.entries()]),
  };
}

async function discoverableChecks() {
  await test("switch (prompt 50): the status answer carries the second switch, an older server's reads as off, and while it is not known (a copy kept before prompt 50) the next look asks at once; GROUPS_OFF from any of this step's actions, the group's report included, closes only the second switch with its own line, one from prompt 47's closes both, and an answer past a switch opens what stands behind it", async (w) => {
    const g = groupsOf(w);
    const store = storeOf(w);
    const c = copyOf(w);
    const { selectDiscoverableOpen } = w.use("@/store/groupStore");
    answer(w, "reading-group", { enabled: true, discoverable: true });
    await g.refreshGroupStatus();
    assert.deepEqual([store.getState().enabled, store.getState().discoverable], [true, true]);
    assert.equal(selectDiscoverableOpen(store.getState()), true);
    W.clock.now += 25 * HOUR;
    answer(w, "reading-group", { enabled: true });
    await g.refreshGroupStatus();
    assert.deepEqual([store.getState().enabled, store.getState().discoverable], [true, false], "an older server: the second switch is off");
    store.setState({ discoverable: null });
    answer(w, "reading-group", { enabled: true, discoverable: true });
    await g.refreshGroupStatus();
    assert.equal(calls(w, "reading-group").length, 3, "asked at once while the second switch is not known");
    assert.equal(store.getState().discoverable, true);
    await g.refreshGroupStatus();
    assert.equal(calls(w, "reading-group").length, 3, "then not again within a day");
    const today = DAY(2026, 10, 25);
    const actions = [
      ["find", () => g.findGroups({ arrangement: null, query: "", offset: 0 })],
      ["preview by id", () => g.previewGroupById(GROUP)],
      ["join by id", () => g.joinGroupById(GROUP, NAMES.user_a, today)],
      ["ask", () => g.askToJoin(GROUP, NAMES.user_a)],
      ["requests", () => g.readJoinRequests(GROUP)],
      ["answer", () => g.answerJoinRequest(GROUP, REQUEST_ID, true)],
      ["set-listing", () => g.setListing(GROUP, { visibility: "private" })],
      ["create listed", () => g.createGroup({ name: GROUP_NAME, displayName: NAMES.user_a, planId: SIX, startsOn: today, listing: { joinRule: "request", description: "" } })],
    ];
    for (const [name, run] of actions) {
      store.getState().setStatus(true, Date.now(), true);
      refuse(w, "reading-group", "GROUPS_OFF");
      assert.deepEqual(await run(), { kind: "error", code: "GROUPS_OFF", message: c.groups.find.closed }, name);
      assert.deepEqual([store.getState().enabled, store.getState().discoverable], [true, false], `${name}: only the second switch closes`);
    }
    store.getState().setStatus(true, Date.now(), true);
    refuse(w, "group-post", "GROUPS_OFF");
    assert.deepEqual(await g.report({ groupId: GROUP, about: "group" }, "spam"), { kind: "error", code: "GROUPS_OFF", message: c.groups.find.closed });
    assert.deepEqual([store.getState().enabled, store.getState().discoverable], [true, false], "the group's report: only the second switch closes");
    answer(w, "reading-group", { groups: [], more: false });
    assert.deepEqual(await g.findGroups({ arrangement: null, query: "", offset: 0 }), { kind: "ok", data: { groups: [], more: false } });
    assert.deepEqual([store.getState().enabled, store.getState().discoverable], [true, true], "an answer past both switches opens both");
    refuse(w, "group-post", "GROUPS_OFF");
    assert.equal((await g.sendPost(GROUP, 1, WORDS.mine, null)).message, c.groups.join.closed);
    assert.deepEqual([store.getState().enabled, store.getState().discoverable], [false, false], "groups closed close finding with them");
    answer(w, "reading-group", { name: GROUP_NAME, planId: SIX, members: 2, groupId: null });
    assert.equal((await g.previewGroup(CODE)).kind, "ok");
    assert.deepEqual([store.getState().enabled, store.getState().discoverable], [true, false], "an answer past the first switch opens groups alone");
    assert.deepEqual(w.analyticsCalls, [], "no event");
  });

  await test("find: offline nothing is sent; the search goes trimmed and only from two characters, the arrangement only when one is chosen and the offset only past the first page; an answer of the wrong shape and a barred person have their lines; what Find shows is kept nowhere (the phone's database, its storage, the store) and searching sends no event", async (w) => {
    const g = groupsOf(w);
    const c = copyOf(w);
    const { SUPPORT_EMAIL } = w.use("@/constants/app");
    storeOf(w).getState().setStatus(true, Date.now(), true);
    const found = { groupId: OTHER_GROUP, name: OTHER_NAME, planId: OTHER_PLAN, members: 3, leaderName: NAMES.user_b, description: WORDS.description, joinRule: "request", member: false };
    const all = { arrangement: null, query: "", offset: 0 };
    const before = await keptSnapshot(w);
    setOnline(w, false);
    assert.deepEqual(await g.findGroups(all), { kind: "error", code: "NETWORK", message: c.groups.find.offline });
    setOnline(w, true);
    answer(w, "reading-group", { groups: [found], more: true });
    assert.deepEqual(await g.findGroups({ ...all, query: " E " }), { kind: "ok", data: { groups: [found], more: true } });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "find" }, "under two characters: every group");
    answer(w, "reading-group", { groups: [], more: false });
    assert.deepEqual(await g.findGroups({ arrangement: "chronological", query: `  ${WORDS.search}  `, offset: 20 }), { kind: "ok", data: { groups: [], more: false } });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "find", arrangement: "chronological", query: WORDS.search, offset: 20 });
    for (const odd of [
      { groups: [found] },
      { groups: [{ ...found, member: "no" }], more: false },
      { groups: [{ ...found, joinRule: "invite" }], more: false },
      { groups: [{ ...found, leaderName: null }], more: false },
    ]) {
      answer(w, "reading-group", odd);
      assert.deepEqual(await g.findGroups(all), { kind: "error", code: "UNKNOWN", message: c.groups.find.failed });
    }
    refuse(w, "reading-group", "BARRED");
    assert.deepEqual(await g.findGroups(all), { kind: "error", code: "BARRED", message: c.groups.join.barred(SUPPORT_EMAIL) });
    const after = await keptSnapshot(w);
    assert.deepEqual(after, before, "nothing of Find is kept");
    assert.ok(!after.storage.includes(WORDS.search) && !after.storage.includes(OTHER_GROUP), "nor the search or a group found");
    assert.deepEqual(w.analyticsCalls, [], "searching sends no event");
  });

  await test("page: a group's page is read by its id with what a stranger may see, its join rule and the person's own request; NOT_TAKING_MEMBERS has its line; Ask to join sends the group and the name: offline nothing is sent, and heavy (with no log line), refused, the day's limit, a group not taking members and three plans send no event; a request taken sends one event with no properties, and someone already in the group gets its id and no event; Join the group joins by the id with every rule of an invitation join", async (w) => {
    const g = groupsOf(w);
    const r = readingOf(w);
    const c = copyOf(w);
    storeOf(w).getState().setStatus(true, Date.now(), true);
    seedGroup(w, { members: ["user_b"] });
    const page = { name: GROUP_NAME, planId: SIX, members: 1, groupId: null, leaderName: NAMES.user_b, description: WORDS.description, joinRule: "request", request: "waiting" };
    answer(w, "reading-group", page);
    assert.deepEqual(await g.previewGroupById(GROUP), { kind: "ok", data: page });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "preview", groupId: GROUP });
    answer(w, "reading-group", { ...page, request: "maybe" });
    assert.equal((await g.previewGroupById(GROUP)).code, "UNKNOWN", "a request neither waiting nor declined");
    refuse(w, "reading-group", "NOT_TAKING_MEMBERS");
    assert.deepEqual(await g.previewGroupById(GROUP), { kind: "error", code: "NOT_TAKING_MEMBERS", message: c.groups.find.notTaking });
    setOnline(w, false);
    assert.deepEqual(await g.askToJoin(GROUP, NAMES.user_a), { kind: "error", code: "NETWORK", message: c.groups.join.offline });
    setOnline(w, true);
    const logsBefore = w.logs.length;
    answer(w, "reading-group", { heavy: true, helpKind: "abuse" });
    assert.deepEqual(await g.askToJoin(GROUP, WORDS.heavy), { kind: "heavy", helpKind: "abuse" });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "ask", groupId: GROUP, displayName: WORDS.heavy });
    assert.deepEqual(w.logs.slice(logsBefore), [], "a heavy name writes no log line");
    answer(w, "reading-group", { refused: true });
    assert.deepEqual(await g.askToJoin(GROUP, NAMES.user_a), { kind: "refused" });
    const refusals = [
      ["RATE_LIMITED", c.groups.find.askLimit],
      ["NOT_TAKING_MEMBERS", c.groups.find.notTaking],
      ["PLAN_LIMIT", c.groups.join.planLimit],
    ];
    for (const [code, line] of refusals) {
      refuse(w, "reading-group", code);
      assert.deepEqual(await g.askToJoin(GROUP, NAMES.user_a), { kind: "error", code, message: line }, code);
    }
    assert.deepEqual(w.analyticsCalls, [], "nothing taken: no event");
    answer(w, "reading-group", { ok: true });
    assert.deepEqual(await g.askToJoin(GROUP, NAMES.user_a), { kind: "ok", data: { sent: true } });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "ask", groupId: GROUP, displayName: NAMES.user_a });
    assert.deepEqual(w.analyticsCalls, [["group_join_requested", {}]], "one event once the server took the request, no properties");
    answer(w, "reading-group", { groupId: GROUP });
    assert.deepEqual(await g.askToJoin(GROUP, NAMES.user_a), { kind: "ok", data: { groupId: GROUP } });
    assert.equal(w.analyticsCalls.length, 1, "already in the group: no event");
    const today = DAY(2026, 10, 25);
    refuse(w, "reading-group", "GROUP_FULL");
    assert.deepEqual(await g.joinGroupById(GROUP, NAMES.user_a, today), { kind: "error", code: "GROUP_FULL", message: c.groups.join.full });
    refuse(w, "reading-group", "NOT_TAKING_MEMBERS");
    assert.deepEqual(await g.joinGroupById(GROUP, NAMES.user_a, today), { kind: "error", code: "NOT_TAKING_MEMBERS", message: c.groups.find.notTaking });
    assert.deepEqual(await r.readJourneys(), []);
    const journey = groupJourney();
    answer(w, "reading-group", { groupId: GROUP, journey }, () => {
      w.server.state.readingGroups.find((row) => row.id === GROUP).members.push("user_a");
      w.server.state.groupMembers.push(memberRow(GROUP, "user_a", 1));
      serverJourney(w, journey);
    });
    assert.deepEqual(await g.joinGroupById(GROUP, NAMES.user_a, today), { kind: "ok", data: { groupId: GROUP, journey } });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "join", groupId: GROUP, displayName: NAMES.user_a, today: "2026-10-25" });
    const kept = await r.readJourney(JOURNEY);
    assert.deepEqual([kept.groupId, kept.dayOne, kept.startsOn], [GROUP, "2026-01-01", "2026-10-25"]);
    assert.deepEqual(await g.readMyGroups(), [{ id: GROUP, name: GROUP_NAME, planId: SIX, startsOn: "2026-01-01", isLeader: false }]);
    assert.deepEqual(w.analyticsCalls, [["group_join_requested", {}], ["reading_group_joined", {}]], "the join's one event, no properties");
  });

  await test("requests: the leader's waiting requests are read online only, in the server's order, and a picture that is not https is never trusted; Welcome and Decline send the request and the answer; a request that lapsed says so, a full group and a request already gone have their lines, and nothing sends an event", async (w) => {
    const g = groupsOf(w);
    const c = copyOf(w);
    storeOf(w).getState().setStatus(true, Date.now(), true);
    const first = { requestId: REQUEST_ID, displayName: NAMES.user_b, pictureUrl: "https://img.example/ben.png", createdAt: "2026-10-24T09:00:00.000Z" };
    const second = { requestId: SECOND_REQUEST_ID, displayName: NAMES.user_c, pictureUrl: null, createdAt: "2026-10-25T09:00:00.000Z" };
    setOnline(w, false);
    assert.deepEqual(await g.readJoinRequests(GROUP), { kind: "error", code: "NETWORK", message: c.groups.post.actionOffline });
    assert.deepEqual(await g.answerJoinRequest(GROUP, REQUEST_ID, true), { kind: "error", code: "NETWORK", message: c.groups.post.actionOffline });
    setOnline(w, true);
    answer(w, "reading-group", { requests: [first, second] });
    assert.deepEqual(await g.readJoinRequests(GROUP), { kind: "ok", data: [first, second] });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "requests", groupId: GROUP });
    answer(w, "reading-group", { requests: [{ ...first, pictureUrl: "http://img.example/ben.png" }] });
    assert.equal((await g.readJoinRequests(GROUP)).code, "UNKNOWN", "a picture that is not https");
    answer(w, "reading-group", { ok: true });
    assert.deepEqual(await g.answerJoinRequest(GROUP, REQUEST_ID, true), { kind: "ok", data: "done" });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "answer", groupId: GROUP, requestId: REQUEST_ID, welcome: true });
    answer(w, "reading-group", { ok: true });
    assert.deepEqual(await g.answerJoinRequest(GROUP, SECOND_REQUEST_ID, false), { kind: "ok", data: "done" });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "answer", groupId: GROUP, requestId: SECOND_REQUEST_ID, welcome: false });
    answer(w, "reading-group", { lapsed: true });
    assert.deepEqual(await g.answerJoinRequest(GROUP, REQUEST_ID, true), { kind: "ok", data: "lapsed" });
    refuse(w, "reading-group", "GROUP_FULL");
    assert.deepEqual(await g.answerJoinRequest(GROUP, REQUEST_ID, true), { kind: "error", code: "GROUP_FULL", message: c.groups.join.full });
    refuse(w, "reading-group", "NOT_FOUND");
    assert.deepEqual(await g.answerJoinRequest(GROUP, REQUEST_ID, false), { kind: "error", code: "NOT_FOUND", message: c.groups.post.actionFailed });
    assert.deepEqual(w.analyticsCalls, [], "answering requests sends no event");
  });

  await test("listing: Who can find this group is saved online only: private sends only the visibility, discoverable its join rule and the description trimmed (empty clears it); a heavy description answers only the help line's kind with no log line, and refused, a link, a new account and an upheld report have their lines; only a saved listing reads the open group again; a group created discoverable sends its listing, and the description only when there is one; a report of the group sends the group and its reason, a worried one is refused here and sent nowhere, and none of it sends an event beyond the group's creation", async (w) => {
    const g = groupsOf(w);
    const c = copyOf(w);
    storeOf(w).getState().setStatus(true, Date.now(), true);
    setOnline(w, false);
    assert.deepEqual(await g.setListing(GROUP, { visibility: "private" }), { kind: "error", code: "NETWORK", message: c.groups.post.actionOffline });
    assert.deepEqual(await g.readListing(GROUP), { kind: "error", code: "NETWORK", message: c.groups.post.actionOffline });
    setOnline(w, true);
    let emitted = 0;
    const unsubscribe = g.subscribeGroups(() => void (emitted += 1));
    answer(w, "reading-group", { ok: true });
    assert.deepEqual(await g.setListing(GROUP, { visibility: "private" }), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "set-listing", groupId: GROUP, visibility: "private" });
    answer(w, "reading-group", { ok: true });
    await g.setListing(GROUP, { visibility: "discoverable", joinRule: "anyone", description: `  ${WORDS.description}  ` });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "set-listing", groupId: GROUP, visibility: "discoverable", joinRule: "anyone", description: WORDS.description });
    answer(w, "reading-group", { ok: true });
    await g.setListing(GROUP, { visibility: "discoverable", joinRule: "request", description: "   " });
    assert.deepEqual(lastBody(w, "reading-group"), { action: "set-listing", groupId: GROUP, visibility: "discoverable", joinRule: "request", description: "" }, "an empty description clears it");
    const listed = { visibility: "discoverable", joinRule: "request", description: WORDS.description };
    const logsBefore = w.logs.length;
    answer(w, "reading-group", { heavy: true, helpKind: "abuse" });
    assert.deepEqual(await g.setListing(GROUP, { ...listed, description: WORDS.heavy }), { kind: "heavy", helpKind: "abuse" });
    assert.deepEqual(w.logs.slice(logsBefore), [], "no log line");
    answer(w, "reading-group", { refused: true });
    assert.deepEqual(await g.setListing(GROUP, listed), { kind: "refused" });
    const refusals = [
      ["LINK", c.groups.post.link],
      ["ACCOUNT_TOO_NEW", c.groups.listing.tooNew],
      ["LISTING_REFUSED", c.groups.listing.refused],
    ];
    for (const [code, line] of refusals) {
      refuse(w, "reading-group", code);
      assert.deepEqual(await g.setListing(GROUP, listed), { kind: "error", code, message: line }, code);
    }
    assert.equal(emitted, 3, "only a saved listing reads the open group again");
    unsubscribe();
    const input = { name: GROUP_NAME, displayName: NAMES.user_a, planId: SIX, startsOn: DAY(2026, 10, 25) };
    const created = { action: "create", name: GROUP_NAME, displayName: NAMES.user_a, planId: SIX, startsOn: "2026-10-25", visibility: "discoverable" };
    refuse(w, "reading-group", "ACCOUNT_TOO_NEW");
    assert.deepEqual(await g.createGroup({ ...input, listing: { joinRule: "anyone", description: " " } }), { kind: "error", code: "ACCOUNT_TOO_NEW", message: c.groups.listing.tooNew });
    assert.deepEqual(lastBody(w, "reading-group"), { ...created, joinRule: "anyone" }, "no description: none is sent");
    const journey = groupJourney({ dayOne: "2026-10-25" });
    answer(w, "reading-group", { groupId: GROUP, journey }, () => {
      seedGroup(w, { members: ["user_a"], startsOn: "2026-10-25" });
      serverJourney(w, journey);
    });
    assert.equal((await g.createGroup({ ...input, listing: { joinRule: "request", description: ` ${WORDS.description} ` } })).kind, "ok");
    assert.deepEqual(lastBody(w, "reading-group"), { ...created, joinRule: "request", description: WORDS.description });
    answer(w, "group-post", { ok: true });
    assert.deepEqual(await g.report({ groupId: GROUP, about: "group" }, "inappropriate"), { kind: "ok", data: true });
    assert.deepEqual(lastBody(w, "group-post"), { action: "report", groupId: GROUP, reason: "inappropriate" });
    assert.deepEqual(await g.report({ groupId: GROUP, about: "group" }, "worried"), { kind: "error", code: "INVALID_REQUEST", message: c.groups.post.actionFailed });
    assert.equal(calls(w, "group-post").length, 1, "a worried report of the group is sent nowhere");
    setOnline(w, false);
    assert.equal((await g.report({ groupId: GROUP, about: "group" }, "spam")).code, "NETWORK");
    setOnline(w, true);
    assert.deepEqual(w.analyticsCalls, [["reading_group_created", {}]], "a listing and a report send no event");
  });
}

// ================================================================== the shipped files
async function fileChecks() {
  await ntest("files: the screens and sheets of groups send no group event and log nothing (the repository sends each event once the server has done the thing); the heavy sheet makes no haptic; nothing else of groups logs but the remote's table and code; the plan page stops a plan read with a group through leave, with the journey's own group whatever the switch", async () => {
    // Prompt 50: a join by the group's id is the second place reading_group_joined goes, and group_join_requested goes only
    // once the server took the request.
    const events = { reading_group_created: 1, reading_group_joined: 2, group_post_sent: 1, group_join_requested: 1 };
    const repository = read("src/data/groupRepository.ts");
    for (const [event, times] of Object.entries(events)) {
      assert.equal(repository.split(`track("${event}", {})`).length - 1, times, `${event} ${times} time(s) in the repository`);
    }
    assert.ok(repository.includes('if (outcome.kind === "ok" && "sent" in outcome.data) track("group_join_requested", {});'));
    const screens = [
      "src/screens/reading/ReadingGroupScreen.tsx",
      "src/screens/reading/GroupMembersScreen.tsx",
      "src/screens/reading/ReadingGroupCreateScreen.tsx",
      "src/screens/reading/ReadingGroupJoinScreen.tsx",
      "src/screens/reading/ReadingGroupFindScreen.tsx",
      ...fs.readdirSync(path.join(REPO, "src/components/groups")).map((file) => `src/components/groups/${file}`),
    ];
    for (const file of screens) {
      const text = read(file);
      for (const event of Object.keys(events)) assert.ok(!text.includes(`"${event}"`), `${file} sends ${event} itself`);
      assert.ok(!/console\.\w+\(/.test(text), `${file} logs`);
    }
    // Nothing of Find is kept: the screen and its hook reach no database and no storage.
    for (const file of ["src/screens/reading/ReadingGroupFindScreen.tsx", "src/hooks/useReadingGroups.ts"]) {
      const text = read(file);
      for (const banned of ["@/db/", "safeStorage", "async-storage"]) assert.ok(!text.includes(banned), `${file}: ${banned}`);
    }
    const heavySheet = read("src/components/groups/GroupHeavySheet.tsx");
    for (const banned of ["@/services/haptics", "expo-haptics", "@/constants/sounds", "expo-audio", "@/services/analytics"]) {
      assert.ok(!heavySheet.includes(banned), `the heavy sheet makes no haptic, sound or event: ${banned}`);
    }
    for (const file of ["src/data/groupRepository.ts", "src/services/groupLinks.ts", "src/store/groupStore.ts", "src/db/groupDb.ts", "src/utils/groupCode.ts", "src/hooks/useReadingGroups.ts"]) {
      assert.ok(!/console\.\w+\(/.test(read(file)), `${file} logs`);
    }
    assert.deepEqual(read("src/data/groupRemote.ts").match(/console\.\w+\(.*\)/g), ["console.warn(`[supabase] ${describeFailure(table, status, error)}`)"]);
    const plan = read("src/screens/reading/ReadingPlanScreen.tsx");
    assert.ok(plan.includes("const readWith = view?.journey.groupId ?? null;"), "the journey's own group, whatever the switch");
    assert.ok(plan.includes("await leaveGroup(readWith, true)"), "the stop leaves the group");
  });
}

(async () => {
  await loaderChecks();
  await joinChecks();
  await groupChecks();
  await postChecks();
  await lateChecks();
  await sharingChecks();
  await discoverableChecks();
  await fileChecks();
  const total = passed + failures.length;
  finished = true;
  if (failures.length === 0) {
    fs.writeSync(1, `reading groups app: ${passed} of ${total} checks passed\n`);
  } else {
    fs.writeSync(1, `reading groups app: ${passed} of ${total} checks passed, ${failures.length} FAILED:\n\n - ${failures.join("\n - ")}\n`);
    process.exitCode = 1;
  }
})();
