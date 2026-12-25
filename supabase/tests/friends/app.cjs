// The prompt 55 checks on the phone's side: friends. They run the app's real TypeScript in Node on the journal-data world and draw the
// real screens into a plain tree (bible-marks/screens.cjs), pressing their own buttons: the Bible tab's two chips, the Friends view,
// the name, an invitation's link and code, a request and its two answers, the people from the person's groups, and the ways to end it.
// The friends function answers here as the real one does (supabase/functions/friends), on a small model of its four tables; what the
// screening decides, the limits, the locks and what reports lead to are proven by the function's Deno tests and rls_selftest.sql.
// Every check ends by asserting which events were sent (none, unless it says so), that nothing refused was sent, that nothing buzzed
// but the chips, and that neither the development log nor the phone's own storage holds a name, a code, a link or an id.
//
//   node --no-warnings supabase/tests/friends/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/friends/app.cjs
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either); FAILFAST=1; TIMINGS=1.
//
// The token's rule and the two taps are in ../notifications/run.cjs, the event and the quiet stretch in ../analytics/run.cjs. What
// none of them can show is the phone: how it looks, a link tapped in Messages, what VoiceOver says. Those are the walk-through's.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { deferred, drawWith, inside, labelsOf, makeRig, only, openScreen, textOf } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8").replace(/\r\n/g, "\n");

let passed = 0;
const failures = [];
let running = null;
let finished = false;
let stopped = false;
let pendingLimit;
const realSetTimeout = setTimeout;
const realClearTimeout = clearTimeout;
const CHECK_LIMIT_MS = 30_000;
let unhandled = null;
process.on("unhandledRejection", (error) => {
  unhandled = error;
});
process.on("exit", () => {
  if (finished) return;
  fs.writeSync(1, `${passed} passed, stopped while running: ${running}\n`);
  process.exitCode = 1;
});
const wanted = (name) => process.env.ONLY === undefined || process.env.ONLY.split("|").some((part) => name.includes(part));

// ------------------------------------------------------------------ test data
// user_a is the person, Ada Lark. The others are among friends by one name and in the group by another, so a check sees which shows.
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const GROUP = "a1b2c3d4-0000-4000-8000-000000000055";
const SECOND_GROUP = "b2c3d4e5-0000-4000-8000-000000000055";
const GROUP_NAME = "Morning Readers";
const SECOND_NAME = "Evening Readers";
const PEOPLE = {
  user_a: { friend: "Ada L.", group: "Ada in the group", code: "ADAAAAA2" },
  user_b: { friend: "Ben Kindly", group: "Ben from church", code: "BENBBBB2" },
  user_c: { friend: "Cal Morrow", group: "Cal from church", code: "CABCCCC2" },
  user_d: { friend: "Dee Song", group: "Dee from church", code: "DEEDDDD2" },
};
const NEW_CODES = ["NEWNNNN3", "NEWNNNN4", "NEWNNNN5"];
const HEAVY = "Words the screening holds back";
const REFUSED = "Words nobody may use as a name";
const PICTURE = "https://img.clerk.com/a-picture";
const FORBIDDEN = [
  ...Object.keys(PEOPLE),
  ...Object.values(PEOPLE).flatMap((person) => Object.values(person)),
  ...NEW_CODES,
  GROUP_NAME,
  SECOND_NAME,
  HEAVY,
  REFUSED,
  "gracehush.com/",
  "img.clerk.com",
  "tokA",
  "crisis",
];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const at = (msAgo) => new Date(W.clock.now - msAgo).toISOString();
// As the database writes a time inside jsonb.
const stamped = (msAgo) => at(msAgo).replace("Z", "456+00:00");

// ------------------------------------------------------------------ the friends function, as the real one answers
function friendServer(w) {
  const { state } = w.server;
  const f = {
    enabled: true,
    profiles: {},
    pairs: [],
    requests: [],
    barred: new Set(),
    closed: new Set(),
    full: new Set(),
    limited: false,
    reports: [],
    // Every body the phone sent, and answers a check puts in place of the next ones.
    asked: [],
    next: [],
    // A promise the next answers wait for, by action.
    hold: {},
  };
  const refuse = (status, code) => ({ status, body: { error: { code, message: "A fixed message", requestId: "req-1" } } });
  const good = (body) => ({ status: 200, body });
  const between = (a, b) => (row) => (row.from === a && row.to === b) || (row.from === b && row.to === a);
  const blocked = (a, b) => state.userBlocks.some((row) => between(a, b)({ from: row.blocker_id, to: row.blocked_id }));
  const friends = (a, b) => f.pairs.some(between(a, b));
  const waiting = (me) => f.requests.filter((row) => row.to === me && row.passed === undefined);
  const inOneGroup = (a, b) => state.readingGroups.some((group) => group.members.includes(a) && group.members.includes(b));
  const person = (id) => ({ userId: id, displayName: f.profiles[id].name, pictureUrl: f.profiles[id].picture });
  const end = (a, b) => {
    f.pairs = f.pairs.filter((row) => !between(a, b)(row));
    f.requests = f.requests.filter((row) => !between(a, b)(row));
  };
  const made = (asker, other) => {
    end(asker, other);
    f.pairs.push({ from: asker, to: other, since: stamped(0) });
    return good({ state: "friends", made: true });
  };
  const home = (me) => {
    const mine = f.profiles[me];
    const byName = (a, b) => (a.displayName.toLowerCase() < b.displayName.toLowerCase() ? -1 : 1);
    return {
      me: mine === undefined ? null : { displayName: mine.name, pictureUrl: mine.picture, code: mine.code, notificationsOn: mine.on },
      friends: f.pairs
        .filter((row) => row.from === me || row.to === me)
        .map((row) => ({ ...person(row.from === me ? row.to : row.from), since: row.since }))
        .sort(byName),
      requests: mine === undefined ? [] : waiting(me).slice(0, 50).map((row) => ({ ...person(row.from), askedAt: row.at })),
      waiting: waiting(me).length,
      asked: f.requests.filter((row) => row.from === me).map((row) => row.to),
    };
  };
  const ask = (me, body) => {
    const byCode = body.code !== undefined;
    const nobody = byCode ? refuse(404, "INVITE_INVALID") : refuse(404, "NOT_FOUND");
    const to = byCode ? Object.keys(f.profiles).find((id) => f.profiles[id].code === body.code) : body.userId;
    if (to === undefined || blocked(me, to) || f.barred.has(to)) return nobody;
    if (to === me || f.profiles[me] === undefined) return refuse(400, "INVALID_REQUEST");
    if (friends(me, to)) return good({ state: "friends", made: false });
    if (f.requests.some((row) => row.from === to && row.to === me)) return f.full.has(to) ? refuse(409, "FRIENDS_FULL") : made(to, me);
    if (!byCode && !inOneGroup(me, to)) return nobody;
    if (f.closed.has(me)) return refuse(403, "FRIENDS_CLOSED");
    if (f.requests.some((row) => row.from === me && row.to === to)) return good({ state: "asked" });
    if (f.full.has(me)) return refuse(409, "FRIENDS_FULL");
    if (f.limited) return refuse(429, "RATE_LIMITED");
    f.requests.push({ from: me, to, at: stamped(0) });
    return good({ state: "asked" });
  };
  const answer = (me, { userId, accept }) => {
    if (friends(me, userId)) return good({ state: "friends", made: false });
    const row = waiting(me).find((request) => request.from === userId);
    if (row === undefined) return refuse(404, "NOT_FOUND");
    if (!accept) {
      row.passed = true;
      return good({ state: "passed" });
    }
    return f.full.has(userId) ? refuse(409, "FRIENDS_FULL") : made(userId, me);
  };
  const block = (me, other) => {
    if (friends(me, other) || f.requests.some((row) => row.from === other && row.to === me)) {
      state.userBlocks.push({ blocker_id: me, blocked_id: other, blocked_name: f.profiles[other].name, created_at: stamped(0) });
      end(me, other);
    }
    return good({ ok: true });
  };
  const setProfile = (me, name) => {
    const mine = f.profiles[me];
    if (mine?.name === name) return good({ ok: true });
    if (name === HEAVY) return good({ heavy: true, helpKind: "crisis" });
    if (name === REFUSED) return good({ refused: true });
    if (mine === undefined) f.profiles[me] = { name, picture: null, code: PEOPLE[me].code, on: true };
    else mine.name = name;
    return good({ ok: true });
  };
  let codes = 0;
  // What the function answers to one person.
  f.answer = (me, body) => {
    if (body.action === "status") {
      if (!f.enabled) return good({ enabled: false, joined: false, waiting: 0 });
      return good({ enabled: true, joined: f.profiles[me] !== undefined, waiting: waiting(me).length });
    }
    if (!f.enabled) return refuse(503, "FRIENDS_OFF");
    if (f.barred.has(me)) return refuse(403, "BARRED");
    switch (body.action) {
      case "home":
        return good(home(me));
      case "set-profile":
        return setProfile(me, body.displayName);
      case "refresh-picture":
        f.profiles[me].picture = f.accountPicture ?? null;
        return good({ pictureUrl: f.profiles[me].picture });
      case "new-code":
        f.profiles[me].code = NEW_CODES[codes++];
        return good({ code: f.profiles[me].code });
      case "preview": {
        const id = Object.keys(f.profiles).find((other) => f.profiles[other].code === body.code);
        if (id === undefined || blocked(me, id) || f.barred.has(id)) return refuse(404, "INVITE_INVALID");
        const state = id === me ? "self" : friends(me, id) ? "friends" : f.requests.some((row) => row.from === me && row.to === id) ? "waiting" : "none";
        return good({ displayName: f.profiles[id].name, pictureUrl: f.profiles[id].picture, state });
      }
      case "ask":
        return ask(me, body);
      case "answer":
        return answer(me, body);
      case "remove":
        f.pairs = f.pairs.filter((row) => !between(me, body.userId)(row));
        return good({ ok: true });
      case "block":
        return block(me, body.userId);
      case "report":
        f.reports.push({ by: me, about: body.userId, reason: body.reason });
        return block(me, body.userId);
      case "set-notifications":
        f.profiles[me].on = body.on;
        return good({ ok: true });
      case "leave":
        f.requests = f.requests.filter((row) => row.from !== me && row.to !== me);
        f.pairs = f.pairs.filter((row) => row.from !== me && row.to !== me);
        delete f.profiles[me];
        return good({ ok: true });
      default:
        return refuse(400, "INVALID_REQUEST");
    }
  };
  state.functions.friends = {
    shift: () => async (call) => {
      f.asked.push(call.body);
      const { status, body } = f.next.length > 0 ? f.next.shift() : f.answer(call.sub, call.body);
      await f.hold[call.body.action]?.promise;
      return W.json(status, body);
    },
  };
  f.sent = (action) => f.asked.filter((body) => body.action === action);
  return f;
}

// ------------------------------------------------------------------ one check
async function test(name, run) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = Date.parse("2026-12-24T12:00:00Z");
  const rig = makeRig();
  // The parts of this step are the real ones.
  const { "@/hooks/useReadingGroups": _groups, "@/components/friends/FriendsView": _view, ...fakes } = rig.fakes;
  const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((item) => [item, item])) });
  const account = { user: { hasImage: false, imageUrl: "", firstName: "Ada", lastName: "Lark" } };
  let stops = 0;
  // Where a link takes the person: the screens there are, and what was opened.
  const navigator = { names: ["MainTabs"], went: [] };
  const w = W.makeLiveWorld({
    fakes: {
      ...fakes,
      "@clerk/expo": { __esModule: true, useAuth: () => ({ userId: "user_a" }), useUser: () => ({ user: account.user }) },
      "@/components/HelpLine": host("HelpLine"),
      "@/components/groups/MemberAvatar": host("MemberAvatar"),
      "@/components/reading/ReadingPicture": { __esModule: true, orderBanner: () => "hero" },
      "@/screens/journal/AiPermissionSheet": host("AiPermissionSheet"),
      "@/navigation/navigationRef": {
        __esModule: true,
        navigationRef: {
          isReady: () => true,
          getRootState: () => ({ routeNames: navigator.names }),
          navigate: (...args) => void navigator.went.push(args),
        },
      },
      "@/services/verseAudio": { __esModule: true, clearVerseAudio: () => undefined, stopVerse: () => void (stops += 1) },
    },
  });
  Object.assign(w, { rig, account, navigator, verseStops: () => stops, events: [] });
  Object.assign(rig.native, {
    ...host("KeyboardAvoidingView", "RefreshControl"),
    // A dialog draws what it holds while it is open.
    Modal: ({ visible, children }) => (visible ? { type: "Modal", props: { children } } : null),
  });
  drawWith(w, rig);
  Object.assign(rig.navigation, { addListener: () => () => undefined, isFocused: () => true });
  w.f = friendServer(w);
  try {
    await w.signIn();
    allowAi(w, true);
    await Promise.race([
      run(w),
      new Promise((_, reject) => {
        pendingLimit = realSetTimeout(() => reject(new Error("the check never finished: a promise was never settled")), CHECK_LIMIT_MS);
      }),
    ]);
    await W.settle(10);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the server or AGENTS.md refuses");
    assert.deepEqual(w.analyticsCalls, w.events, "the events");
    assert.deepEqual(w.hapticsCalls.filter((call) => call !== "selection"), [], "nothing here buzzes but the chips");
    assert.equal(unhandled, null, "an error nobody handled");
    const kept = [...w.logs, ...[...w.env.storage].filter(([key]) => key !== "gracehush.profilePrefs").map((pair) => pair.join("=")), ...(await inTheDatabase(w))];
    for (const line of kept) {
      for (const word of FORBIDDEN) {
        // The person's own groups are kept, their name sealed (prompt 47): their ids and plan are no friend's.
        assert.ok(!line.includes(word), `the phone keeps "${word}": ${line.slice(0, 120)}`);
      }
      if (!line.startsWith("reading_groups")) assert.ok(!UUID.test(line), `the phone keeps an id: ${line.slice(0, 120)}`);
    }
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 9).join("\n    ")}`);
    if (process.env.FAILFAST) stopped = true;
  } finally {
    realClearTimeout(pendingLimit);
    w.close();
    W.uninstallVirtualDate();
    W.uninstallClock();
    if (process.env.TIMINGS) {
      process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
    }
  }
}

// ------------------------------------------------------------------ helpers
// Every row of the phone's database, as text.
async function inTheDatabase(w) {
  const { getDb, isDatabaseOpen } = w.use("@/db/database");
  if (!isDatabaseOpen()) return [];
  const tables = await getDb().getAllAsync("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%'");
  const rows = await Promise.all(tables.map(async ({ name }) => (await getDb().getAllAsync(`SELECT * FROM "${name}"`)).map((row) => `${name} ${JSON.stringify(row)}`)));
  return rows.flat();
}
const allowAi = (w, on) =>
  w.use("@/store/profilePrefsStore").useProfilePrefsStore.getState().setAiPermission("user_a", on ? at(DAY) : null);
const setOnline = (w, online) => {
  w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
  w.server.state.offline = !online;
};
const words = (w) => w.use("@/constants/copy").copy;
const store = (w) => w.use("@/store/friendStore").useFriendStore.getState();
const repository = (w) => w.use("@/data/friendRepository");
function seedPerson(w, id, fields = {}) {
  w.f.profiles[id] = { name: PEOPLE[id].friend, picture: null, code: PEOPLE[id].code, on: true, ...fields };
}
const befriend = (w, id, msAgo = 0) => {
  seedPerson(w, id);
  w.f.pairs.push({ from: id, to: "user_a", since: stamped(msAgo) });
};
const asks = (w, id, fields = {}) => {
  seedPerson(w, id);
  w.f.requests.push({ from: id, to: "user_a", at: stamped(DAY), ...fields });
};
// A group the person reads in with others, the first to join first, on the fake server.
function seedGroup(w, members, { id = GROUP, name = GROUP_NAME, hour = 10 } = {}) {
  w.server.state.functions["reading-group"] = { shift: () => async () => W.json(200, { enabled: true, discoverable: false }) };
  w.use("@/store/groupStore").useGroupStore.getState().setStatus(true, W.clock.now, false);
  const all = ["user_a", ...members];
  w.server.state.readingGroups.push({
    id,
    name,
    plan_id: "traditional-order-6-month",
    starts_on: "2026-12-01",
    leader_id: "user_a",
    invite_code: "K7M2P9QX",
    created_at: "2026-12-01T09:00:00.000Z",
    approve_posts: false,
    members: all,
  });
  all.forEach((userId, index) =>
    w.server.state.groupMembers.push({
      group_id: id,
      user_id: userId,
      display_name: PEOPLE[userId]?.group ?? `Reader ${userId.slice(5)}`,
      picture_url: null,
      joined_at: `2026-12-01T${hour}:${String(index).padStart(2, "0")}:00.000Z`,
      left_at: null,
      welcome_encouragement: true,
      finished_on: null,
      days_read: null,
    }),
  );
}
// What the tab asks for when it comes to the front, answered.
const settled = async (screen) => {
  await screen.still();
  return screen.still();
};
// Another screen covers the tab, and it comes back to the front.
async function comeBack(w, screen) {
  w.setFocused(false);
  await screen.still();
  w.setFocused(true);
  return settled(screen);
}
async function openBible(w) {
  const { BibleScreen } = w.use("@/screens/bible/BibleScreen");
  const screen = openScreen(w, BibleScreen);
  await settled(screen);
  return screen;
}
// The Bible tab on its "Friends" chip.
async function openFriends(w) {
  const screen = await openBible(w);
  const label = labelsOf(screen.draw(), "Pressable").find((item) => /^Friends(,|$)/.test(item));
  assert.ok(label, "the chips are there");
  await screen.press(label);
  await settled(screen);
  return screen;
}
const openSetup = (w) => openScreen(w, w.use("@/screens/friends/FriendSetupScreen").FriendSetupScreen);
async function openInvite(w, code) {
  const { FriendInviteScreen } = w.use("@/screens/friends/FriendInviteScreen");
  const screen = openScreen(w, FriendInviteScreen, { route: { params: code === undefined ? undefined : { code } } });
  await settled(screen);
  return screen;
}
const buttons = (nodes) => labelsOf(nodes, "Pressable");
const primary = (nodes, label) => {
  const found = nodes.filter((node) => node.type === "PrimaryButton" && node.props.label === label);
  assert.equal(found.length, 1, `${found.length} of "${label}" (there are: ${nodes.filter((n) => n.type === "PrimaryButton").map((n) => n.props.label).join(" | ")})`);
  return found[0].props;
};
const hasPrimary = (nodes, label) => nodes.some((node) => node.type === "PrimaryButton" && node.props.label === label);
async function tapPrimary(screen, label) {
  const button = primary(screen.draw(), label);
  assert.ok(!button.disabled && !button.loading, `"${label}" is not ready`);
  button.onPress();
  return settled(screen);
}
// A line anywhere on the screen: in its text, or in the notice's banner.
const has = (nodes, line) => textOf(nodes).includes(line) || nodes.some((node) => node.type === "NoticeBanner" && node.props.message === line);
const notices = (nodes) => nodes.filter((node) => node.type === "NoticeBanner").map((node) => node.props.message);
const sheets = (nodes) => nodes.filter((node) => ["BottomSheet", "Modal", "AiPermissionSheet"].includes(node.type));
// What a screen reader hears of each person as one.
const rows = (nodes) =>
  nodes.filter((node) => node.type === "View" && node.props?.accessible === true && node.props.accessibilityLabel).map((node) => node.props.accessibilityLabel);
const fieldOf = (nodes) => nodes.find((node) => node.type === "TextInput");
async function type(screen, text) {
  fieldOf(screen.draw()).props.onChangeText(text);
  return screen.still();
}
// A menu, and a choice in it: the choice goes on once the sheet has gone (its own timer).
async function choose(screen, menu, item) {
  await screen.press(menu);
  await screen.press(item);
  await W.advance(1_000);
  return screen.still();
}
const menuOf = async (screen, menu) => {
  const nodes = await screen.press(menu);
  const sheet = nodes.find((node) => node.type === "BottomSheet");
  const items = labelsOf(inside(nodes, sheet), "Pressable");
  sheet.props.onClose();
  await screen.still();
  return items;
};
// The dialog's own button: a row's menu may offer the same words.
async function confirm(screen, label) {
  const nodes = screen.draw();
  const dialog = nodes.find((node) => node.type === "Modal");
  assert.ok(dialog, "a question is open");
  only(inside(nodes, dialog), label).props.onPress();
  return settled(screen);
}
const friendAdded = ["friend_added", {}];

// ================================================================== the chips
async function chipChecks() {
  await test("chips: none before the server's first answer, nor while it says Friends is closed; then two, “For you” first with the home under it as it was; the server is asked once a day, never offline", async (w) => {
    const { chips, a11y } = words(w).friends;
    w.f.enabled = false;
    w.f.hold.status = deferred();
    const screen = await openBible(w);
    const home = labelsOf(screen.draw());
    assert.ok(home.includes("Search the Bible") && !home.includes(a11y.chips), "nothing until the server has answered");
    w.f.hold.status.resolve();
    await settled(screen);
    assert.deepEqual(labelsOf(screen.draw()), home, "the home as it was");
    assert.equal(w.f.sent("status").length, 1);
    assert.deepEqual([store(w).enabled, store(w).joined], [false, false]);
    w.f.enabled = true;
    await comeBack(w, screen);
    assert.equal(w.f.sent("status").length, 1, "asked within the day");
    W.clock.now += DAY;
    setOnline(w, false);
    await comeBack(w, screen);
    assert.equal(w.f.sent("status").length, 1, "nothing is asked offline");
    setOnline(w, true);
    const nodes = await settled(screen);
    assert.equal(w.f.sent("status").length, 2);
    const tabs = nodes.filter((node) => node.props?.accessibilityRole === "tab").map((node) => [node.props.accessibilityLabel, node.props.accessibilityState.selected]);
    assert.deepEqual(tabs, [[chips.forYou, true], [chips.friends, false]]);
    for (const label of home) assert.ok(labelsOf(nodes).includes(label), `"${label}" stays on “For you”`);
    assert.deepEqual(w.f.sent("home"), [], "someone who is not in Friends has nothing read for “For you”");
    screen.close();
  });

  await test("chips: “Friends” takes the home's place, stops the verse of the day, and the home comes back with “For you”; when the server closes Friends the chips go and the home is there again", async (w) => {
    const screen = await openBible(w);
    assert.equal(w.verseStops(), 0);
    let nodes = await screen.press("Friends");
    assert.equal(w.verseStops(), 1, "its card has left the screen");
    assert.ok(!labelsOf(nodes).includes("Search the Bible"));
    assert.ok(has(nodes, words(w).friends.start.title));
    nodes = await screen.press("For you");
    assert.ok(labelsOf(nodes).includes("Search the Bible") && !has(nodes, words(w).friends.start.title));
    assert.equal(w.verseStops(), 1);
    await screen.press("Friends");
    w.f.enabled = false;
    await repository(w).refreshFriends(true);
    nodes = await settled(screen);
    assert.ok(labelsOf(nodes).includes("Search the Bible") && !buttons(nodes).includes("For you"));
    screen.close();
  });

  await test("chips: how many people wait stands on the chip and is said with it (one, two), and is gone at none; for someone in Friends it is read whichever chip shows, at most once a minute, also when the app comes back to the front with the tab open", async (w) => {
    seedPerson(w, "user_a");
    asks(w, "user_b");
    asks(w, "user_c");
    const screen = await openBible(w);
    let nodes = screen.draw();
    assert.equal(w.f.sent("home").length, 1, "read on “For you” too");
    const chip = only(nodes, "Friends, 2 people are waiting for your answer");
    assert.ok(textOf(inside(nodes, chip)).includes("2"));
    w.f.requests.pop();
    await comeBack(w, screen);
    assert.equal(w.f.sent("home").length, 1, "within the minute");
    W.clock.now += MINUTE;
    nodes = await comeBack(w, screen);
    only(nodes, "Friends, 1 person is waiting for your answer");
    w.f.requests.pop();
    W.clock.now += MINUTE;
    nodes = await comeBack(w, screen);
    assert.deepEqual(textOf(inside(nodes, only(nodes, "Friends"))), ["Friends"]);
    // Someone asks while the phone is locked with the tab in front, and it is unlocked with no tap on the notification.
    asks(w, "user_d");
    const status = async (value, later = 0) => {
      W.clock.now += later;
      w.appState.emit(value);
      return settled(screen);
    };
    const reads = () => w.f.sent("home").length;
    const before = reads();
    await status("inactive", MINUTE);
    await status("background");
    assert.equal(reads(), before, "nothing on the way out");
    nodes = await status("active");
    only(nodes, "Friends, 1 person is waiting for your answer");
    await status("active");
    assert.equal(reads(), before + 1, "within the minute");
    w.setFocused(false);
    await screen.still();
    await status("active", MINUTE);
    assert.equal(reads(), before + 1, "another screen is in front");
    screen.close();
  });
}

// ================================================================== the name
async function nameChecks() {
  await test("start: one card says what Friends is and how many people wait, and nothing of who; “Get started” opens the setup, which offers the person's name, what friends see and the group rules", async (w) => {
    const { start, setup } = words(w).friends;
    asks(w, "user_b");
    const screen = await openFriends(w);
    let nodes = screen.draw();
    assert.deepEqual([has(nodes, start.title), has(nodes, start.body), has(nodes, "1 person would like to be your friend.")], [true, true, true]);
    assert.ok(!textOf(nodes).some((line) => line.includes(PEOPLE.user_b.friend)), "who asks is not said");
    asks(w, "user_c");
    await repository(w).refreshFriends(true);
    nodes = await settled(screen);
    assert.ok(has(nodes, "2 people would like to be your friends."));
    await tapPrimary(screen, "Get started");
    assert.deepEqual(w.rig.navigated, [["FriendSetup"]]);
    const form = openSetup(w);
    nodes = await form.still();
    assert.equal(fieldOf(nodes).props.value, "Ada L.", "the first name and the last initial");
    assert.deepEqual([has(nodes, setup.sharing), has(nodes, setup.rules), buttons(nodes).includes("Read the rules")], [true, true, true]);
    await type(form, "   ");
    assert.equal(primary(form.draw(), "Start").disabled, true, "a name is needed");
    form.close();
    screen.close();
  });

  await test("start: “Start” sends the name alone, trimmed, and goes back; the view then holds the person's name, their code and link, and on a phone that never answered it, the notification question once the view has settled", async (w) => {
    const { list, invite, notify } = words(w).friends;
    w.neverAnswered = true;
    const screen = await openFriends(w);
    const form = openSetup(w);
    await type(form, "  Ada Lark ");
    await tapPrimary(form, "Start");
    assert.deepEqual(w.f.sent("set-profile"), [{ action: "set-profile", displayName: "Ada Lark" }]);
    assert.deepEqual(w.rig.navigated, [["back"]]);
    form.close();
    let nodes = await settled(screen);
    assert.deepEqual([has(nodes, list.seenAs("Ada Lark")), has(nodes, invite.code("ADAAAAA2")), has(nodes, invite.body)], [true, true, true]);
    assert.ok(!has(nodes, list.title), "no friend yet: no empty list");
    assert.ok(labelsOf(nodes).includes("Your code: A D A A A A A 2"), "read letter by letter");
    assert.deepEqual(sheets(nodes), [], "not while the setup may still be sliding away");
    await W.advance(1_000);
    nodes = await screen.still();
    assert.ok(has(nodes, notify), "the question");
    await tapPrimary(screen, "Allow notifications");
    assert.ok(w.pushCalls.includes("allow"));
    await tapPrimary(screen, "Share my link");
    assert.deepEqual(w.rig.shared, ["Let’s pray and read the Bible together on GraceHush: https://gracehush.com/friend/ADAAAAA2 My friend code: ADAAAAA2"]);
    // Another account's name is not kept anywhere: the check's end looks at the log, the storage and the database.
    screen.close();
  });

  await test("start: the AI permission comes before a name is sent, on both screens; “Not now” sends nothing and keeps the name typed; “Allow” goes on by itself", async (w) => {
    allowAi(w, false);
    seedPerson(w, "user_b");
    const screens = [
      [openSetup(w), "Start"],
      [await openInvite(w, PEOPLE.user_b.code), "Add Ben Kindly as a friend"],
    ];
    for (const [screen, button] of screens) {
      await type(screen, "Ada Lark");
      let nodes = await tapPrimary(screen, button);
      const [sheet] = nodes.filter((node) => node.type === "AiPermissionSheet");
      assert.ok(sheet, "the permission");
      assert.deepEqual(w.f.sent("set-profile"), []);
      sheet.props.onNotNow();
      nodes = await screen.still();
      assert.deepEqual([sheets(nodes), fieldOf(nodes).props.value, w.f.sent("set-profile"), w.f.sent("ask")], [[], "Ada Lark", [], []]);
    }
    const [[setup], [invite]] = screens;
    setup.close();
    await tapPrimary(invite, "Add Ben Kindly as a friend");
    invite.draw().find((node) => node.type === "AiPermissionSheet").props.onAllow();
    const nodes = await settled(invite);
    assert.deepEqual([w.f.sent("set-profile").length, w.f.sent("ask")], [1, [{ action: "ask", code: PEOPLE.user_b.code }]]);
    assert.ok(has(nodes, "Your request was sent. You’ll be friends when Ben Kindly says yes."));
    invite.close();
  });

  await test("a heavy name: the private sheet with Friends' own line and one help line, and nothing else: it is kept nowhere, the person is not in Friends, no notice, no event; “Keep it in my journal” takes the words to a private entry, “Close” leaves them typed", async (w) => {
    const { heavy } = words(w).groups;
    for (const [open, button] of [
      [async () => openSetup(w), "Start"],
      [async () => openInvite(w, PEOPLE.user_b.code), "Add Ben Kindly as a friend"],
    ]) {
      seedPerson(w, "user_b");
      const screen = await open();
      await type(screen, HEAVY);
      let nodes = await tapPrimary(screen, button);
      assert.deepEqual([has(nodes, words(w).friends.heavy), has(nodes, heavy.second), has(nodes, heavy.line)], [true, true, false]);
      assert.deepEqual(nodes.filter((node) => node.type === "HelpLine").map((node) => node.props.kind), ["crisis"]);
      assert.deepEqual([notices(nodes), w.f.profiles.user_a, store(w).joined, w.f.sent("ask")], [[], undefined, false, []]);
      nodes = await tapPrimary(screen, "Close");
      assert.equal(fieldOf(nodes).props.value, HEAVY);
      await tapPrimary(screen, button);
      await tapPrimary(screen, "Keep it in my journal");
      await W.advance(1_000);
      assert.deepEqual(w.rig.navigated.splice(0), [["NewEntry", { mode: "write", origin: "today", words: HEAVY, returnTo: "back" }]]);
      screen.close();
    }
  });

  await test("a refused name says so in Friends' own words and keeps nothing; a later change is a sheet with the same words, saves the new name and shows it at once, and a heavy one opens the private sheet; the same name again is simply saved", async (w) => {
    const { setup, list, heavy } = words(w).friends;
    const form = openSetup(w);
    await type(form, REFUSED);
    let nodes = await tapPrimary(form, "Start");
    assert.deepEqual([notices(nodes), w.f.profiles.user_a, w.rig.navigated], [[setup.refused], undefined, []]);
    form.close();
    seedPerson(w, "user_a");
    await repository(w).refreshFriendStatus(true);
    const screen = await openFriends(w);
    nodes = await choose(screen, list.options, list.changeName);
    assert.equal(fieldOf(nodes).props.value, "Ada L.");
    await type(screen, REFUSED);
    nodes = await tapPrimary(screen, "Save");
    assert.ok(textOf(nodes).includes(setup.refused) && !textOf(nodes).includes(words(w).groups.post.refused));
    await type(screen, "Ada Lark");
    w.f.hold.home = deferred();
    await tapPrimary(screen, "Save");
    await W.advance(1_000);
    nodes = await screen.still();
    assert.ok(has(nodes, list.seenAs("Ada Lark")), "before the server is read again");
    w.f.hold.home.resolve();
    await choose(screen, list.options, list.changeName);
    await tapPrimary(screen, "Save");
    await W.advance(1_000);
    assert.equal(w.f.profiles.user_a.name, "Ada Lark");
    await choose(screen, list.options, list.changeName);
    await type(screen, HEAVY);
    await tapPrimary(screen, "Save");
    await W.advance(1_000);
    nodes = await screen.still();
    assert.ok(has(nodes, heavy), "the private sheet, once the name's own has gone");
    assert.equal(w.f.profiles.user_a.name, "Ada Lark");
    await tapPrimary(screen, "Keep it in my journal");
    await W.advance(1_000);
    assert.deepEqual(w.rig.navigated, [["NewEntry", { mode: "write", origin: "today", words: HEAVY, returnTo: "back" }]]);
    screen.close();
  });

  await test("a change of name without the AI permission goes to the setup screen, which holds the name they have and asks first; nothing is sent before “Allow”", async (w) => {
    const { list } = words(w).friends;
    seedPerson(w, "user_a", { name: "Ada in Friends" });
    const screen = await openFriends(w);
    allowAi(w, false);
    await choose(screen, list.options, list.changeName);
    assert.deepEqual(w.rig.navigated, [["FriendSetup"]]);
    const form = openSetup(w);
    assert.equal(fieldOf(await form.still()).props.value, "Ada in Friends");
    await type(form, "Ada Lark");
    await tapPrimary(form, "Start");
    assert.equal(w.f.profiles.user_a.name, "Ada in Friends");
    form.draw().find((node) => node.type === "AiPermissionSheet").props.onAllow();
    await settled(form);
    assert.equal(w.f.profiles.user_a.name, "Ada Lark");
    form.close();
    screen.close();
  });

  await test("the picture: when the account's is not the one friends see, the server is asked to read it again, once each time the view opens", async (w) => {
    seedPerson(w, "user_a");
    w.account.user = { ...w.account.user, hasImage: true, imageUrl: PICTURE };
    w.f.accountPicture = PICTURE;
    const screen = await openFriends(w);
    await settled(screen);
    assert.equal(w.f.sent("refresh-picture").length, 1);
    const own = screen.draw().find((node) => node.type === "MemberAvatar");
    assert.equal(own.props.pictureUrl, PICTURE);
    await screen.press("For you");
    await screen.press("Friends");
    await settled(screen);
    assert.equal(w.f.sent("refresh-picture").length, 1, "it is the same now");
    screen.close();
  });
}

// ================================================================== links and codes
async function linkChecks() {
  await test("a link: its code waits in memory until the signed-in screens are up, then opens the invitation once; a second code opens another screen; a group's link still opens Join, and any other address does nothing", async (w) => {
    const listeners = [];
    const native = w.use("react-native");
    let opening = "https://gracehush.com/friend/benbbbb2/";
    native.Linking = { addEventListener: (_, listener) => (listeners.push(listener), { remove: () => undefined }), getInitialURL: async () => opening };
    const routes = w.navigator;
    routes.names = ["Onboarding", "SignIn"];
    const links = w.use("@/services/groupLinks");
    links.startGroupLinks();
    await W.settle(5);
    assert.deepEqual([store(w).pendingCode, routes.went], [PEOPLE.user_b.code, []]);
    routes.names = ["MainTabs", "ReadingGroupJoin", "FriendInvite"];
    links.openPendingInvite();
    links.openPendingInvite();
    assert.deepEqual(routes.went.splice(0), [["FriendInvite", { code: PEOPLE.user_b.code }]]);
    assert.equal(store(w).pendingCode, null);
    for (const url of [
      `https://gracehush.com/friend/${PEOPLE.user_c.code}?x=1`,
      "https://gracehush.com/join/K7M2P9QX",
      "https://gracehush.com/friend/",
      "https://gracehush.com/friend/SHORT",
      `https://gracehush.com/friend/${PEOPLE.user_c.code}/more`,
      `https://example.com/friend/${PEOPLE.user_c.code}`,
      `gracehush://friend/${PEOPLE.user_c.code}`,
    ]) {
      listeners[0]({ url });
    }
    assert.deepEqual(routes.went, [["FriendInvite", { code: PEOPLE.user_c.code }], ["ReadingGroupJoin", { code: "K7M2P9QX" }]]);
    const navigator = read("src/navigation/RootNavigator.tsx");
    assert.match(navigator, /name="FriendInvite" component=\{FriendInviteScreen\} getId=\{\(\{ params \}\) => params\?\.code\}/);
  });

  await test("a link, for someone in Friends: whose it is, and one button; opening it asks nobody; the button asks, and the line says what happened; opened again it says the same with no button", async (w) => {
    const { add } = words(w).friends;
    seedPerson(w, "user_a");
    seedPerson(w, "user_b", { picture: PICTURE });
    const screen = await openInvite(w, PEOPLE.user_b.code);
    let nodes = screen.draw();
    assert.deepEqual(w.f.asked.map(({ action }) => action).sort(), ["preview", "status"], "nothing is asked of Ben by opening it");
    assert.ok(has(nodes, PEOPLE.user_b.friend));
    assert.equal(nodes.find((node) => node.type === "MemberAvatar").props.pictureUrl, PICTURE);
    assert.equal(fieldOf(nodes), undefined, "they have a name already");
    assert.ok(!has(nodes, words(w).friends.setup.rules));
    nodes = await tapPrimary(screen, add.add(PEOPLE.user_b.friend));
    assert.deepEqual(w.f.requests.map(({ from, to }) => [from, to]), [["user_a", "user_b"]]);
    assert.deepEqual(w.f.pairs, [], "asked is not friends");
    assert.deepEqual([has(nodes, add.asked(PEOPLE.user_b.friend)), hasPrimary(nodes, add.add(PEOPLE.user_b.friend))], [true, false]);
    screen.close();
    const again = await openInvite(w, PEOPLE.user_b.code);
    assert.ok(has(again.draw(), add.asked(PEOPLE.user_b.friend)));
    again.close();
  });

  await test("a link, for someone who is not in Friends yet: the name, what friends see and the rules on the same screen; one press saves the name and then asks; a refused name asks nobody", async (w) => {
    const { add, setup } = words(w).friends;
    seedPerson(w, "user_b");
    const screen = await openInvite(w, PEOPLE.user_b.code);
    let nodes = screen.draw();
    assert.equal(fieldOf(nodes).props.value, "Ada L.");
    assert.deepEqual([has(nodes, setup.sharing), has(nodes, setup.rules)], [true, true]);
    await type(screen, REFUSED);
    nodes = await tapPrimary(screen, add.add(PEOPLE.user_b.friend));
    assert.deepEqual([notices(nodes), w.f.sent("ask")], [[setup.refused], []]);
    await type(screen, "Ada Lark");
    nodes = await tapPrimary(screen, add.add(PEOPLE.user_b.friend));
    const sent = w.f.asked.filter(({ action }) => ["set-profile", "ask"].includes(action)).slice(-2);
    assert.deepEqual(sent, [
      { action: "set-profile", displayName: "Ada Lark" },
      { action: "ask", code: PEOPLE.user_b.code },
    ]);
    assert.ok(has(nodes, add.asked(PEOPLE.user_b.friend)));
    assert.equal(store(w).joined, true);
    screen.close();
  });

  await test("a link never writes over a name: whether the person is in Friends is asked with it, and when that cannot be known nothing but “Try again” is offered", async (w) => {
    seedPerson(w, "user_a", { name: "Ada in Friends" });
    seedPerson(w, "user_b");
    assert.equal(store(w).joined, false, "this phone does not know it yet");
    w.f.next.push({ status: 500, body: { error: { code: "INTERNAL", message: "", requestId: "r" } } });
    const screen = await openInvite(w, PEOPLE.user_b.code);
    let nodes = screen.draw();
    assert.equal(fieldOf(nodes), undefined);
    assert.ok(!hasPrimary(nodes, "Add Ben Kindly as a friend"));
    nodes = await tapPrimary(screen, "Try again");
    assert.equal(fieldOf(nodes), undefined, "in Friends: no name is asked for");
    await tapPrimary(screen, "Add Ben Kindly as a friend");
    assert.deepEqual([w.f.sent("set-profile"), w.f.profiles.user_a.name], [[], "Ada in Friends"]);
    screen.close();
  });

  await test("a typed code: “Have a code?” opens the field; small letters, spaces and dashes are read; one that is not a code or that nobody has says so above the field and another can be typed; one's own says it is one's own", async (w) => {
    const { add, invite } = words(w).friends;
    seedPerson(w, "user_a");
    seedPerson(w, "user_b");
    const view = await openFriends(w);
    await view.press(invite.haveCode);
    assert.deepEqual(w.rig.navigated, [["FriendInvite"]]);
    view.close();
    const screen = await openInvite(w);
    assert.equal(primary(screen.draw(), add.find).disabled, true);
    const before = w.f.asked.length;
    await type(screen, "nope");
    let nodes = await tapPrimary(screen, add.find);
    assert.deepEqual([notices(nodes), w.f.asked.length], [[add.invalid], before], "nothing is sent for what cannot be a code");
    await type(screen, "ZZZZ-ZZZ2");
    nodes = await tapPrimary(screen, add.find);
    assert.deepEqual([notices(nodes), fieldOf(nodes) !== undefined], [[add.invalid], true]);
    await type(screen, " benb bbb-2 ");
    nodes = await tapPrimary(screen, add.find);
    assert.deepEqual([notices(nodes), hasPrimary(nodes, add.add(PEOPLE.user_b.friend))], [[], true]);
    screen.close();
    const own = await openInvite(w, PEOPLE.user_a.code);
    assert.deepEqual([has(own.draw(), add.own), own.draw().some((node) => node.type === "PrimaryButton")], [true, false]);
    own.close();
  });

  await test("a link that brings nobody: a code nobody has, a block either way and a barred person say the same words and offer nothing; Friends closed and the person barred have their own; offline and a failure can be tried again", async (w) => {
    const { add, errors } = words(w).friends;
    seedPerson(w, "user_a");
    for (const id of ["user_b", "user_c", "user_d"]) seedPerson(w, id);
    w.server.state.userBlocks.push({ blocker_id: "user_b", blocked_id: "user_a", blocked_name: "x", created_at: stamped(0) });
    w.server.state.userBlocks.push({ blocker_id: "user_a", blocked_id: "user_c", blocked_name: "x", created_at: stamped(0) });
    w.f.barred.add("user_d");
    const drawn = async (code) => {
      const screen = await openInvite(w, code);
      const nodes = screen.draw();
      const said = [textOf(nodes).filter((line) => line !== add.title), nodes.filter((node) => node.type === "PrimaryButton").map((node) => node.props.label)];
      screen.close();
      return said;
    };
    for (const code of ["ZZZZZZZ2", PEOPLE.user_b.code, PEOPLE.user_c.code, PEOPLE.user_d.code]) {
      assert.deepEqual(await drawn(code), [[add.invalid], []], code);
    }
    w.f.barred.add("user_a");
    assert.deepEqual(await drawn(PEOPLE.user_b.code), [[errors.barred("support@nouvrix.com")], []]);
    w.f.enabled = false;
    assert.deepEqual(await drawn(PEOPLE.user_b.code), [[errors.closed], []]);
    setOnline(w, false);
    assert.deepEqual(await drawn(PEOPLE.user_b.code), [[words(w).groups.post.actionOffline], ["Try again"]]);
    setOnline(w, true);
    Object.assign(w.f, { enabled: true });
    w.f.barred.clear();
    w.server.state.userBlocks = [];
    w.f.next.push({ status: 500, body: {} }, { status: 500, body: {} });
    const screen = await openInvite(w, PEOPLE.user_b.code);
    assert.ok(has(screen.draw(), words(w).groups.post.actionFailed));
    const nodes = await tapPrimary(screen, "Try again");
    assert.ok(hasPrimary(nodes, add.add(PEOPLE.user_b.friend)));
    screen.close();
  });
}

// ================================================================== requests
async function requestChecks() {
  await test("being asked: who, with “Accept” and “Not now”, each read with the name; “Accept” moves them to “Your friends” at once with this month, the count goes, and one event says two people are friends", async (w) => {
    const { list } = words(w).friends;
    seedPerson(w, "user_a");
    asks(w, "user_b");
    const screen = await openFriends(w);
    let nodes = screen.draw();
    assert.deepEqual(rows(nodes).filter((label) => label.startsWith("Ben")), ["Ben Kindly, would like to be your friend"]);
    for (const label of ["Accept Ben Kindly", "Not now, Ben Kindly", "Options for Ben Kindly"]) assert.ok(buttons(nodes).includes(label), label);
    w.f.hold.home = deferred();
    nodes = await screen.press("Accept Ben Kindly");
    assert.deepEqual(w.f.sent("answer"), [{ action: "answer", userId: "user_b", accept: true }]);
    assert.deepEqual(rows(nodes).filter((label) => label.startsWith("Ben")), ["Ben Kindly, friends since December 2026"], "before the server is read again");
    assert.ok(has(nodes, list.title) && buttons(nodes).includes("Friends"), "and nobody waits");
    w.f.hold.home.resolve();
    nodes = await settled(screen);
    assert.deepEqual(rows(nodes).filter((label) => label.startsWith("Ben")), ["Ben Kindly, friends since December 2026"]);
    assert.deepEqual(w.f.answer("user_b", { action: "home" }).body.friends.map((friend) => friend.userId), ["user_a"]);
    w.events = [friendAdded];
    screen.close();
  });

  await test("“Not now”: the request leaves the list and nothing more: no question, no line, no event, and the asker still sees what they saw; asking them later is a yes, and says so", async (w) => {
    seedPerson(w, "user_a");
    asks(w, "user_b");
    const before = w.f.answer("user_b", { action: "home" }).body;
    const screen = await openFriends(w);
    let nodes = await screen.press("Not now, Ben Kindly");
    nodes = await settled(screen);
    assert.deepEqual([rows(nodes).filter((label) => label.startsWith("Ben")), notices(nodes), sheets(nodes)], [[], [], []]);
    assert.ok(buttons(nodes).includes("Friends"), "nobody waits");
    assert.deepEqual(w.f.answer("user_b", { action: "home" }).body, before, "the asker is told nothing");
    screen.close();
    const link = await openInvite(w, PEOPLE.user_b.code);
    nodes = await tapPrimary(link, "Add Ben Kindly as a friend");
    assert.ok(has(nodes, "You and Ben Kindly are friends."));
    w.events = [friendAdded];
    link.close();
  });

  await test("both asked: the second ask makes them friends at once, and only the phone whose tap did it says so to the count; friends already is said with no event", async (w) => {
    seedPerson(w, "user_a");
    seedPerson(w, "user_b");
    let link = await openInvite(w, PEOPLE.user_b.code);
    await tapPrimary(link, "Add Ben Kindly as a friend");
    link.close();
    // Ben asks back from his own phone: his tap makes them friends, not this one's.
    assert.deepEqual(w.f.answer("user_b", { action: "ask", code: PEOPLE.user_a.code }).body, { state: "friends", made: true });
    link = await openInvite(w, PEOPLE.user_b.code);
    assert.ok(has(link.draw(), "You and Ben Kindly are friends."));
    link.close();
    assert.deepEqual(await repository(w).addFriend({ code: PEOPLE.user_b.code }), { kind: "ok", data: "friends" });
    assert.deepEqual(w.analyticsCalls, [], "not this phone's to count");
  });

  await test("a request that is not there any more leaves the list with its line; one of the two with all the friends allowed keeps it waiting, with its line; offline nothing is sent and the row stays", async (w) => {
    const { requests, errors } = words(w).friends;
    seedPerson(w, "user_a");
    asks(w, "user_b");
    asks(w, "user_c");
    const screen = await openFriends(w);
    w.f.requests = w.f.requests.filter((row) => row.from !== "user_b");
    let nodes = await screen.press("Accept Ben Kindly");
    nodes = await settled(screen);
    assert.deepEqual([notices(nodes), buttons(nodes).includes("Accept Ben Kindly")], [[requests.gone], false]);
    w.f.full.add("user_c");
    nodes = await screen.press("Accept Cal Morrow");
    assert.deepEqual([notices(nodes), buttons(nodes).includes("Accept Cal Morrow")], [[errors.full], true]);
    setOnline(w, false);
    const sent = w.f.asked.length;
    nodes = await screen.press("Not now, Cal Morrow");
    assert.deepEqual([notices(nodes), buttons(nodes).includes("Not now, Cal Morrow"), w.f.asked.length], [[words(w).groups.post.actionOffline], true, sent]);
    screen.close();
  });

  await test("one answer at a time: while one is on its way no other button of the lists can be pressed", async (w) => {
    seedPerson(w, "user_a");
    asks(w, "user_b");
    asks(w, "user_c");
    const screen = await openFriends(w);
    w.f.hold.answer = deferred();
    only(screen.draw(), "Not now, Ben Kindly").props.onPress();
    const nodes = await screen.still();
    for (const label of ["Accept Ben Kindly", "Accept Cal Morrow", "Not now, Cal Morrow"]) assert.equal(only(nodes, label).props.disabled, true, label);
    w.f.hold.answer.resolve();
    await settled(screen);
    assert.equal(only(screen.draw(), "Accept Cal Morrow").props.disabled, false);
    screen.close();
  });
}

// ================================================================== the people in the person's groups
async function peopleChecks() {
  await test("people you may know: who reads in one of the person's groups now, each once with the group, by their name there; never themselves, a friend, someone who asks, someone who left, or someone either of the two blocked; from one read", async (w) => {
    const { people } = words(w).friends;
    seedPerson(w, "user_a");
    befriend(w, "user_b");
    asks(w, "user_c");
    seedGroup(w, ["user_b", "user_c", "user_d", "user_e", "user_f", "user_g", "user_h"]);
    seedGroup(w, ["user_d", "user_i"], { id: SECOND_GROUP, name: SECOND_NAME, hour: 11 });
    w.server.state.groupMembers.find((row) => row.user_id === "user_e").left_at = "2026-12-10T10:00:00.000Z";
    w.server.state.userBlocks.push({ blocker_id: "user_f", blocked_id: "user_a", blocked_name: "x", created_at: stamped(0) });
    w.server.state.userBlocks.push({ blocker_id: "user_a", blocked_id: "user_g", blocked_name: "x", created_at: stamped(0) });
    const screen = await openFriends(w);
    const nodes = await settled(screen);
    assert.ok(has(nodes, people.title));
    assert.deepEqual(rows(nodes).filter((label) => label.includes("reads with you")), [
      "Dee from church, reads with you in Morning Readers",
      "Reader h, reads with you in Morning Readers",
      "Reader i, reads with you in Evening Readers",
    ]);
    const asked = w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_group_members" && /user_id=neq/.test(request.search));
    assert.equal(asked.length, 1);
    assert.match(asked[0].search, /limit=200/);
    screen.close();
  });

  await test("people you may know: five of them, then “Show all”; the same for every list; none while the person is in no group, and none when nobody is left", async (w) => {
    seedPerson(w, "user_a");
    const many = Array.from({ length: 7 }, (_, index) => `user_p${index}`);
    seedGroup(w, many);
    const screen = await openFriends(w);
    let nodes = await settled(screen);
    const shown = () => rows(screen.draw()).filter((label) => label.includes("reads with you")).length;
    assert.equal(shown(), 5);
    nodes = await screen.press("Show all");
    assert.equal(shown(), 7);
    assert.ok(!buttons(nodes).includes("Show all"));
    screen.close();
  });

  await test("“Add”: asks that person by their id, and the row says “Request sent” at once in its place; the same whether or not they use Friends; when they had asked before, the two are friends", async (w) => {
    seedPerson(w, "user_a");
    asks(w, "user_c", { passed: true });
    seedGroup(w, ["user_b", "user_c"]);
    const screen = await openFriends(w);
    await settled(screen);
    w.f.hold.home = deferred();
    let nodes = await screen.press("Add Ben from church");
    assert.deepEqual(w.f.sent("ask"), [{ action: "ask", userId: "user_b" }]);
    assert.ok(rows(nodes).includes("Request sent to Ben from church") && !buttons(nodes).includes("Add Ben from church"));
    assert.equal(w.f.profiles.user_b, undefined, "Ben is not in Friends, and nothing says so");
    w.f.hold.home.resolve();
    await settled(screen);
    nodes = await screen.press("Add Cal from church");
    nodes = await settled(screen);
    assert.ok(rows(nodes).includes("Cal Morrow, friends since December 2026"), "by the name Cal has among friends");
    assert.ok(!rows(nodes).some((label) => label.startsWith("Cal from church")));
    w.events = [friendAdded];
    screen.close();
  });

  await test("“Add” that cannot be: each reason has its line (nobody to add any more, the person's way closed, all the friends allowed, too many waiting), and nothing changes", async (w) => {
    const { people, errors } = words(w).friends;
    seedPerson(w, "user_a");
    seedGroup(w, ["user_b", "user_c"]);
    const screen = await openFriends(w);
    await settled(screen);
    const line = async () => notices(await screen.press("Add Ben from church"));
    w.f.closed.add("user_a");
    assert.deepEqual(await line(), [errors.cantAdd("support@nouvrix.com")]);
    w.f.closed.clear();
    w.f.full.add("user_a");
    assert.deepEqual(await line(), [errors.full]);
    w.f.full.clear();
    w.f.limited = true;
    assert.deepEqual(await line(), [errors.limit]);
    w.f.limited = false;
    const [group] = w.server.state.readingGroups;
    group.members = group.members.filter((id) => id !== "user_b");
    w.server.state.groupMembers.find((row) => row.user_id === "user_b").left_at = stamped(0);
    assert.deepEqual(await line(), [people.cantAdd]);
    const nodes = await settled(screen);
    assert.ok(!buttons(nodes).includes("Add Ben from church"), "Ben has left the group, and the list was read again");
    assert.ok(buttons(nodes).includes("Add Cal from church"));
    screen.close();
  });
}

// ================================================================== the friends, and the ways to end it
async function endChecks() {
  await test("your friends: by name, each with the month; the invitation comes first while there is none and last once there are some", async (w) => {
    const { list, invite } = words(w).friends;
    seedPerson(w, "user_a");
    const screen = await openFriends(w);
    assert.ok(has(screen.draw(), invite.title) && !has(screen.draw(), list.title));
    befriend(w, "user_c", 40 * DAY);
    befriend(w, "user_b");
    seedGroup(w, ["user_d"]);
    await repository(w).refreshFriends(true);
    const nodes = await settled(screen);
    assert.deepEqual(rows(nodes).filter((label) => label.includes("friends since")), ["Ben Kindly, friends since December 2026", "Cal Morrow, friends since November 2026"]);
    const order = [list.title, words(w).friends.people.title, invite.title].map((title) => textOf(nodes).indexOf(title));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    screen.close();
  });

  await test("remove: the menu's first choice asks, and says what it does and that nobody is told; “Cancel” changes nothing; removed, they leave the list at once on both sides and may be added again from the group", async (w) => {
    const { confirm: asked, list } = words(w).friends;
    seedPerson(w, "user_a");
    befriend(w, "user_b");
    seedGroup(w, ["user_b"]);
    const screen = await openFriends(w);
    await settled(screen);
    assert.deepEqual(await menuOf(screen, "Options for Ben Kindly"), [list.remove, list.block, list.report]);
    let nodes = await choose(screen, "Options for Ben Kindly", list.remove);
    assert.deepEqual([has(nodes, asked.removeTitle("Ben Kindly")), has(nodes, asked.removeBody)], [true, true]);
    await confirm(screen, "Cancel");
    assert.deepEqual([w.f.sent("remove"), w.f.pairs.length], [[], 1]);
    await choose(screen, "Options for Ben Kindly", list.remove);
    w.f.hold.home = deferred();
    nodes = await confirm(screen, list.remove);
    assert.deepEqual(w.f.sent("remove"), [{ action: "remove", userId: "user_b" }]);
    assert.ok(!rows(nodes).some((label) => label.startsWith("Ben Kindly")), "at once");
    assert.ok(buttons(nodes).includes("Add Ben from church"));
    w.f.hold.home.resolve();
    await settled(screen);
    assert.deepEqual(w.f.answer("user_b", { action: "home" }).body.friends, []);
    screen.close();
  });

  await test("block: from a friend's row and from a request's, each with words that are true of it; they leave every list at once, and Profile's “Blocked people” holds them by the name they have among friends", async (w) => {
    const { confirm: asked, list } = words(w).friends;
    seedPerson(w, "user_a");
    befriend(w, "user_b");
    asks(w, "user_c");
    seedGroup(w, ["user_b", "user_c", "user_d"]);
    const screen = await openFriends(w);
    await settled(screen);
    assert.deepEqual(await menuOf(screen, "Options for Cal Morrow"), [list.block, list.report]);
    let nodes = await choose(screen, "Options for Ben Kindly", list.block);
    assert.deepEqual([has(nodes, asked.blockTitle("Ben Kindly")), has(nodes, asked.blockBody)], [true, true]);
    w.f.hold.home = deferred();
    nodes = await confirm(screen, list.block);
    assert.ok(![...rows(nodes), ...buttons(nodes)].some((label) => label.includes("Ben")), "gone from the friends and from the people of the group");
    w.f.hold.home.resolve();
    await settled(screen);
    nodes = await choose(screen, "Options for Cal Morrow", list.block);
    assert.deepEqual([has(nodes, asked.blockBody), has(nodes, words(w).groups.block.body)], [false, true], "there is no friendship to end");
    nodes = await confirm(screen, list.block);
    assert.ok(![...rows(nodes), ...buttons(nodes)].some((label) => label.includes("Cal")));
    assert.deepEqual(w.server.state.userBlocks.map((row) => [row.blocker_id, row.blocked_name]), [["user_a", "Ben Kindly"], ["user_a", "Cal Morrow"]]);
    const { BlockedPeopleSheet } = w.use("@/components/groups/BlockedPeopleSheet");
    const sheet = openScreen(w, BlockedPeopleSheet, { visible: true, onClose: () => undefined });
    nodes = await settled(sheet);
    assert.ok(buttons(nodes).includes("Unblock Ben Kindly") && buttons(nodes).includes("Unblock Cal Morrow"));
    sheet.close();
    screen.close();
  });

  await test("report: the sheet first says what else it does, then the three reasons, and thanks in the groups' words; the person leaves the list at once and nothing says what came of it", async (w) => {
    const { report, list } = words(w).friends;
    const { reasons, thanks } = words(w).groups.report;
    seedPerson(w, "user_a");
    befriend(w, "user_b");
    asks(w, "user_c");
    const screen = await openFriends(w);
    let nodes = await choose(screen, "Options for Ben Kindly", list.report);
    const sheet = () => inside(nodes, nodes.find((node) => node.type === "BottomSheet"));
    assert.deepEqual(textOf(sheet()), ["Report", report.line("Ben Kindly"), reasons.unkind, reasons.inappropriate, reasons.spam]);
    nodes = await screen.press(reasons.spam);
    nodes = await settled(screen);
    assert.deepEqual(w.f.reports, [{ by: "user_a", about: "user_b", reason: "spam" }]);
    assert.deepEqual(textOf(sheet()), [thanks("support@nouvrix.com")]);
    assert.ok(!rows(nodes).some((label) => label.startsWith("Ben")), "behind the thanks they are gone");
    await tapPrimary(screen, "Done");
    nodes = await choose(screen, "Options for Cal Morrow", list.report);
    assert.ok(textOf(sheet()).includes(report.askerLine("Cal Morrow")) && !textOf(sheet()).includes(report.line("Cal Morrow")));
    setOnline(w, false);
    nodes = await screen.press(reasons.unkind);
    assert.ok(textOf(sheet()).includes(words(w).groups.post.actionOffline));
    assert.equal(w.f.reports.length, 1);
    screen.close();
  });

  await test("a block made in a reading group: the question says a friendship ends only when it may, and a friend blocked there is gone from the Friends view at once", async (w) => {
    const { mayBeFriend, refreshFriends, personBlocked, readFriends } = repository(w);
    assert.equal(mayBeFriend("user_b"), false, "not in Friends");
    seedPerson(w, "user_a");
    befriend(w, "user_b");
    befriend(w, "user_c");
    await repository(w).refreshFriendStatus(true);
    assert.equal(mayBeFriend("user_d"), true, "nothing is read yet: it may be");
    await refreshFriends(true);
    assert.deepEqual(["user_b", "user_d"].map(mayBeFriend), [true, false]);
    w.f.hold.home = deferred();
    personBlocked("user_b");
    assert.deepEqual(readFriends().home.friends.map((friend) => friend.userId), ["user_c"]);
    w.f.hold.home.resolve();
    const screen = read("src/screens/reading/ReadingGroupScreen.tsx");
    assert.match(screen, /ask\(\{ kind: "block", userId: personId, name, friend: mayBeFriend\(personId\) \}\)/);
    assert.match(screen, /body: confirm\.friend \? copy\.friends\.confirm\.blockBody : words\.block\.body/);
    assert.match(screen, /case "block":\n\s+personBlocked\(asked\.userId\);/);
    w.f.pairs = w.f.pairs.filter((row) => row.from !== "user_b");
  });
}

// ================================================================== the person's own options
async function optionChecks() {
  await test("options: a new link asks first and is shown and shared at once; notifications turn off and on by the same row, and turned on they ask a phone that never answered", async (w) => {
    const { list, confirm: asked, invite, notify } = words(w).friends;
    seedPerson(w, "user_a");
    const screen = await openFriends(w);
    assert.deepEqual(await menuOf(screen, list.options), [list.changeName, list.newLink, list.notificationsOff, list.leave]);
    let nodes = await choose(screen, list.options, list.newLink);
    assert.ok(has(nodes, asked.newLinkTitle));
    w.f.hold.home = deferred();
    nodes = await confirm(screen, list.newLink);
    assert.ok(has(nodes, invite.code(NEW_CODES[0])));
    w.f.hold.home.resolve();
    await tapPrimary(screen, invite.share);
    assert.ok(w.rig.shared[0].includes(`/friend/${NEW_CODES[0]} `) && !w.rig.shared[0].includes(PEOPLE.user_a.code));
    await choose(screen, list.options, list.notificationsOff);
    assert.equal(w.f.profiles.user_a.on, false);
    assert.ok((await menuOf(screen, list.options)).includes(list.notificationsOn));
    w.neverAnswered = true;
    nodes = await choose(screen, list.options, list.notificationsOn);
    assert.equal(w.f.profiles.user_a.on, true);
    assert.ok(has(nodes, notify), "the phone's own question, asked first by ours");
    await tapPrimary(screen, "Not now");
    assert.deepEqual([store(w).askNotifications, w.pushCalls.includes("allow")], [false, false]);
    screen.close();
  });

  await test("“Leave Friends” asks, says what goes and what stays, and leaves the one card; both people are gone from each other's list", async (w) => {
    const { list, confirm: asked, start } = words(w).friends;
    seedPerson(w, "user_a");
    befriend(w, "user_b");
    asks(w, "user_c");
    const screen = await openFriends(w);
    let nodes = await choose(screen, list.options, list.leave);
    assert.deepEqual([has(nodes, asked.leaveTitle), has(nodes, asked.leaveBody)], [true, true]);
    w.pushCalls.length = 0;
    nodes = await confirm(screen, list.leave);
    assert.ok(has(nodes, start.title) && buttons(nodes).includes("Friends"), "and nobody waits any more");
    assert.deepEqual([store(w).joined, repository(w).readFriends().home], [false, null]);
    assert.deepEqual(w.f.answer("user_b", { action: "home" }).body.friends, []);
    assert.deepEqual(w.pushCalls, ["friends read"], "the token follows");
    screen.close();
  });
}

// ================================================================== what is read when, and what the phone keeps
async function dataChecks() {
  await test("states: the skeleton first; offline what this session loaded stays, and with nothing loaded the line and “Try again”; a failure has its own line; a person barred is told so and offered nothing", async (w) => {
    const { errors, list } = words(w).friends;
    seedPerson(w, "user_a");
    await repository(w).refreshFriendStatus(true);
    w.f.hold.home = deferred();
    let screen = await openFriends(w);
    assert.ok(screen.draw().some((node) => node.type === "Skeleton"));
    w.f.hold.home.resolve();
    delete w.f.hold.home;
    let nodes = await settled(screen);
    assert.ok(has(nodes, list.seenAs("Ada L.")) && !nodes.some((node) => node.type === "Skeleton"));
    setOnline(w, false);
    nodes = await settled(screen);
    assert.ok(has(nodes, list.seenAs("Ada L.")), "what was loaded stays");
    screen.close();
    repository(w).forgetFriendMemory();
    setOnline(w, true);
    await repository(w).refreshFriendStatus(true);
    setOnline(w, false);
    screen = await openFriends(w);
    assert.ok(has(screen.draw(), errors.offline) && hasPrimary(screen.draw(), "Try again"));
    setOnline(w, true);
    w.f.next.push({ status: 500, body: {} });
    nodes = await settled(screen);
    assert.ok(has(nodes, errors.failed), "asked again as the internet came back, and it failed");
    nodes = await tapPrimary(screen, "Try again");
    assert.ok(has(nodes, list.seenAs("Ada L.")));
    screen.close();
    repository(w).forgetFriendMemory();
    await repository(w).refreshFriendStatus(true);
    w.f.barred.add("user_a");
    screen = await openFriends(w);
    nodes = screen.draw();
    assert.deepEqual([has(nodes, errors.barred("support@nouvrix.com")), hasPrimary(nodes, "Try again")], [true, false]);
    screen.close();
  });

  await test("pull to refresh reads the friends and the people again at once, and takes a notice away", async (w) => {
    seedPerson(w, "user_a");
    asks(w, "user_b");
    const screen = await openFriends(w);
    w.f.full.add("user_b");
    await screen.press("Accept Ben Kindly");
    const { list } = words(w).friends;
    befriend(w, "user_c");
    const reads = w.f.sent("home").length;
    const scroll = screen.draw().find((node) => node.type === "ScrollView");
    scroll.props.refreshControl.props.onRefresh();
    const nodes = await settled(screen);
    assert.equal(w.f.sent("home").length, reads + 1);
    assert.deepEqual([notices(nodes), has(nodes, list.title), screen.draw().find((node) => node.type === "ScrollView").props.refreshControl.props.refreshing], [[], true, false]);
    screen.close();
  });

  await test("a read begun before a change never undoes it: the older answer is let go, and the one asked after it is laid down", async (w) => {
    const r = repository(w);
    seedPerson(w, "user_a");
    befriend(w, "user_b");
    befriend(w, "user_c");
    await r.refreshFriends(true);
    const slow = deferred();
    w.f.hold.home = slow;
    const older = r.refreshFriends(true);
    await W.settle(5);
    // The older answer already holds Ben; it arrives after he was removed.
    delete w.f.hold.home;
    await r.removeFriend("user_b");
    await W.settle(10);
    slow.resolve();
    await older;
    await W.settle(10);
    assert.deepEqual(r.readFriends().home.friends.map((friend) => friend.userId), ["user_c"]);
  });

  await test("on the phone: two flags and when they were asked, and nothing of anyone: no name, code, picture or id in the storage, the database or the log, whatever was read and shown", async (w) => {
    seedPerson(w, "user_a", { picture: PICTURE });
    befriend(w, "user_b");
    asks(w, "user_c");
    seedGroup(w, ["user_b", "user_c", "user_d"]);
    const screen = await openFriends(w);
    await settled(screen);
    await screen.press("Accept Cal Morrow");
    await settled(screen);
    const kept = JSON.parse(w.env.storage.get("gracehush.friends"));
    assert.deepEqual(Object.keys(kept.state).sort(), ["checkedAt", "enabled", "joined"]);
    assert.deepEqual([kept.state.enabled, kept.state.joined, typeof kept.state.checkedAt], [true, true, "number"]);
    w.events = [friendAdded];
    screen.close();
  });

  await test("sign-out: who the friends are, the chip, the count, a waiting link and the two flags go; an answer still on its way is laid nowhere, and the next account asks for itself at once", async (w) => {
    const r = repository(w);
    seedPerson(w, "user_a");
    befriend(w, "user_b");
    asks(w, "user_c");
    await r.refreshFriendStatus(true);
    await r.refreshFriends(true);
    store(w).setChip("friends");
    store(w).setPendingCode("BENBBBB2");
    store(w).setAskNotifications(true);
    w.f.hold.home = deferred();
    w.f.hold.status = deferred();
    const late = [r.refreshFriends(true), r.refreshFriendStatus(true)];
    await W.settle(5);
    r.forgetFriendMemory();
    // The account's session is still there for a moment (Clerk signs out last): the answers come now.
    w.f.hold.home.resolve();
    w.f.hold.status.resolve();
    await Promise.all(late);
    await W.settle(10);
    const { enabled, joined, checkedAt, chip, waiting, pendingCode, askNotifications } = store(w);
    assert.deepEqual([enabled, joined, checkedAt, chip, waiting, pendingCode, askNotifications], [null, false, null, "forYou", 0, null, false]);
    assert.deepEqual(r.readFriends(), { home: null, fellows: [], problem: null });
    const { setSupabaseSession } = w.use("@/services/supabaseClient");
    setSupabaseSession(null);
    assert.equal(r.readFriends().home, null, "nor with nobody signed in");
    setSupabaseSession({ userId: "user_a", getToken: async () => "tokA" });
    // Whatever was read under one account is nobody's under another.
    w.f.hold = {};
    await r.refreshFriends(true);
    assert.equal(r.readFriends().home.friends.length, 1);
    setSupabaseSession({ userId: "user_d", getToken: async () => "tokB" });
    assert.equal(r.readFriends().home, null);
    assert.match(read("src/services/account.ts"), /forgetGroupMemory\(\);\n[^\n]*\n\s+forgetFriendMemory\(\);/);
  });

  await test("a session's start asks the status once, whatever was asked before, and hands the taps their read; both go when it ends", async () => {
    const bridge = read("src/components/SupabaseAuthBridge.tsx");
    const start = bridge.indexOf("const stopPushRegistration = startPushRegistration();");
    assert.ok(start > 0 && bridge.indexOf("void refreshFriendStatus(true);") > start, "after the push registration has begun");
    assert.match(bridge, /setFriendTapRefresh\(\(\) => void refreshFriends\(true\)\);/);
    assert.match(bridge, /setFriendTapRefresh\(null\);/);
  });
}

// ================================================================== the shipped files
async function fileChecks() {
  await test("source: the four tables are read by nobody in the app, one gateway calls the function, one module sends the one event, and no friends' file logs, buzzes or keeps", async (w) => {
    const all = fs.readdirSync(path.join(REPO, "src"), { recursive: true }).map((file) => String(file).replaceAll("\\", "/")).filter((file) => /\.tsx?$/.test(file));
    const code = (file) => read(`src/${file}`).replace(/^\s*\/\/.*$/gm, "");
    const using = (pattern) => all.filter((file) => pattern.test(code(file))).sort();
    assert.deepEqual(using(/from\("friend/), []);
    assert.deepEqual(using(/callFunction\("friends"/), ["api/journalApi.ts"]);
    assert.deepEqual(using(/track\("friend_added"/), ["data/friendRepository.ts"]);
    const files = all.filter((file) => /friend/i.test(file));
    assert.ok(files.length >= 8, files.join(", "));
    for (const file of files) assert.doesNotMatch(code(file), /console\.|haptics|AsyncStorage|expo-sqlite|\bfetch\(/, file);
    const { TRACKED_SCREENS } = w.use("@/services/analyticsPolicy");
    assert.ok(!TRACKED_SCREENS.some((name) => name.startsWith("Friend")));
  });

  await test("Profile: “Blocked people” shows while groups or friends are open, under “Groups and friends” while friends are, and the groups' own line only with the groups", async (w) => {
    const profile = read("src/screens/profile/ProfileScreen.tsx");
    assert.match(profile, /\{groupsOpen \|\| friendsOpen \? \(/);
    assert.match(profile, /title=\{friendsOpen \? copy\.friends\.profile : copy\.groups\.profile\.group\}/);
    assert.match(profile, /\{groupsOpen \? \(\s+<Text selectable[^>]*>\s+\{copy\.groups\.profile\.support\(SUPPORT_EMAIL\)\}/);
    assert.equal(words(w).friends.profile, "Groups and friends");
  });

  await test("the words: the numbers of the server are in none of them, the rules are the groups' own, and what a report does is said as it is", async (w) => {
    const { friends, groups } = words(w);
    const all = JSON.stringify(friends, (_, value) => (typeof value === "function" ? value("x", "y") : value));
    assert.doesNotMatch(all, /\b(150|20|30)\b/, "a limit is the server's");
    assert.doesNotMatch(all, /'|"[^"]*\\"/, "typographic marks");
    const same = groups.rules.line.slice(groups.rules.line.indexOf("you agree"));
    assert.ok(friends.setup.rules.endsWith(same), "the same rules");
    assert.match(friends.report.line("Ana"), /^Reporting Ana also ends your friendship and blocks them\. They won’t be told\.$/);
  });
}

(async () => {
  await chipChecks();
  await nameChecks();
  await linkChecks();
  await requestChecks();
  await peopleChecks();
  await endChecks();
  await optionChecks();
  await dataChecks();
  await fileChecks();
  finished = true;
  console.log(`friends: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) {
    console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
    process.exit(1);
  }
})().catch((error) => {
  finished = true;
  console.log("THE RUN CRASHED", error);
  process.exit(1);
});
