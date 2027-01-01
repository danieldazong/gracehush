// The bench of the Friends suites (app.cjs, prompt 55; prayer.cjs, prompt 56; feed.cjs, prompt 57): the app's real TypeScript in Node on the journal-data
// world, with the real screens drawn into a plain tree (bible-marks/screens.cjs). The friends function answers here as the real one does
// (supabase/functions/friends), on a small model of its tables; what the screening decides, the limits, the locks and what reports lead to
// are proven by the function's Deno tests and rls_selftest.sql. Every check ends by asserting which events were sent (none, unless it
// says so), that nothing refused was sent, that nothing buzzed but the chips, and that neither the development log nor the phone's own
// storage holds a name, a code, a link, a friend's words or an id.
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
const LINK_CODES = ["RNKKKKK3", "RNKKKKK4", "RNKKKKK5"];
const HEAVY = "Words the screening holds back";
// Prompt 56: what a friend asks prayer for, and the person's own words. A friend's are never written to the phone; the person's own only
// as an entry of theirs, sealed.
const THEIRS = "Please pray for the exams this week";
const OWN = "Please pray for my interview on Friday";
const REFUSED = "Words nobody may use as a name";
const PICTURE = "https://img.clerk.com/a-picture";
const FORBIDDEN = [
  ...Object.keys(PEOPLE),
  ...Object.values(PEOPLE).flatMap((person) => Object.values(person)),
  ...NEW_CODES,
  ...LINK_CODES,
  GROUP_NAME,
  SECOND_NAME,
  HEAVY,
  REFUSED,
  THEIRS,
  OWN,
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
    // Prayer requests (prompt 56): { id, by, to, words, at, prayed: [{ by, day, at }], answeredAt, line, hidden, reports: [{ by, reason }] }.
    prayers: [],
    prayerLimit: false,
    // What friends share (prompt 57): { id, by, verse, planId, at, hearts: [{ by, at }], alone } (alone: shown by its reference).
    shares: [],
    // Every body the phone sent, and answers a check puts in place of the next ones.
    asked: [],
    next: [],
    // A promise the next answers wait for, by action.
    hold: {},
    lost: null,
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
      prayers: prayersOf(me),
      shares: sharesOf(me),
      inbox: mine === undefined ? { seenAt: null, items: [] } : { seenAt: mine.seen, items: inboxOf(me) },
    };
  };
  // Prompt 57, on the rules the database holds (rls_selftest.sql, checks 230 to 241).
  const newestFirst = (a, b) => (b.at > a.at ? 1 : b.at < a.at ? -1 : 0);
  const sharesOf = (me) =>
    f.shares
      .filter((row) => row.by === me || friends(row.by, me))
      .sort(newestFirst)
      .map((row) => ({
        shareId: row.id,
        userId: row.by,
        verse: row.verse ?? null,
        planId: row.planId ?? null,
        sharedAt: row.at,
        hearted: row.hearts.some((heart) => heart.by === me),
        hearts: row.by === me ? [...row.hearts].sort(newestFirst).map((heart) => heart.by).filter((id) => friends(me, id)) : null,
        referenceOnly: row.alone === true,
      }));
  const inboxOf = (me) => {
    const said = [
      ...waiting(me).map((row) => ({ kind: "request", userId: row.from, at: row.at })),
      ...f.pairs.filter((row) => row.from === me).map((row) => ({ kind: "friend", userId: row.to, at: row.since })),
      ...f.prayers.filter((row) => row.by !== me && seenBy(row, me) && !row.answeredAt).map((row) => ({ kind: "asked", userId: row.by, at: row.at })),
      ...f.prayers.filter((row) => seenBy(row, me) && row.answeredAt && row.prayed.some((one) => one.by === me)).map((row) => ({ kind: "answered", userId: row.by, at: row.answeredAt })),
      ...f.prayers.filter((row) => row.by === me && !row.hidden).flatMap((row) => row.prayed.filter((one) => friends(me, one.by)).map((one) => ({ kind: "prayed", userId: one.by, at: one.at }))),
      ...f.shares.filter((row) => row.by === me).flatMap((row) => row.hearts.filter((heart) => friends(me, heart.by)).map((heart) => ({ kind: "hearted", userId: heart.by, at: heart.at }))),
    ].sort(newestFirst);
    return said.filter((line, index) => said.findIndex((other) => other.kind === line.kind && other.userId === line.userId) === index);
  };
  const share = (me, body) => {
    if (!Object.keys(f.profiles).some((id) => friends(me, id))) return refuse(404, "NOT_FOUND");
    const what = JSON.stringify([body.verse ?? null, body.planId ?? null]);
    const same = f.shares.find((row) => row.by === me && JSON.stringify([row.verse ?? null, row.planId ?? null]) === what);
    if (same !== undefined) same.at = stamped(0);
    else f.shares.push({ id: `5e${String(f.shares.length).padStart(6, "0")}-0000-4000-8000-000000000057`, by: me, verse: body.verse, planId: body.planId, at: stamped(0), hearts: [] });
    const kept = f.shares.filter((row) => row.by === me).sort(newestFirst).slice(0, 3);
    f.shares = f.shares.filter((row) => row.by !== me || kept.includes(row));
    return good({ ok: true });
  };
  const heart = (me, { shareId, on }) => {
    const row = f.shares.find((one) => one.id === shareId && friends(one.by, me));
    if (row === undefined) return refuse(404, "NOT_FOUND");
    row.hearts = [...row.hearts.filter((one) => one.by !== me), ...(on ? [{ by: me, at: stamped(0) }] : [])];
    return good({ ok: true });
  };
  // Prompt 56, on the rules the database holds (rls_selftest.sql, checks 215 to 229).
  const seenBy = (row, me) => row.to.includes(me) && friends(row.by, me) && !row.hidden && !row.reports.some((report) => report.by === me && report.reason !== "worried");
  const prayersOf = (me) => {
    const said = (row) => ({ requestId: row.id, words: row.words, sharedAt: row.at, answeredAt: row.answeredAt ?? null, answerLine: row.line ?? null });
    const newest = (a, b) => ((b.answeredAt ?? b.at) > (a.answeredAt ?? a.at) ? 1 : -1);
    return {
      asked: f.prayers.filter((row) => seenBy(row, me)).sort(newest).map((row) => ({ ...said(row), userId: row.by, prayedOn: row.prayed.filter((one) => one.by === me).map((one) => one.day).sort().at(-1) ?? null })),
      mine: f.prayers.filter((row) => row.by === me && !row.hidden).sort(newest).map((row) => ({
        ...said(row),
        shown: row.shown ?? true,
        sharedWith: row.to.filter((id) => friends(me, id)).length,
        prayed: [...new Set([...row.prayed].reverse().map((one) => one.by))].filter((id) => friends(me, id)),
      })),
    };
  };
  // The two checks a group's words pass, as the real function answers them.
  const checked = (text) => (text === HEAVY ? good({ heavy: true, helpKind: "crisis" }) : text === REFUSED ? good({ refused: true }) : /example\.com/.test(text) ? refuse(422, "LINK") : null);
  const prayer = (me, body) => {
    const row = f.prayers.find((request) => request.id === body.requestId);
    const gone = refuse(404, "NOT_FOUND");
    switch (body.action) {
      case "share-request": {
        if (row?.by === me) return good({ ok: true });
        const to = Object.keys(f.profiles).filter((id) => friends(me, id) && (body.friends === undefined || body.friends.includes(id)));
        if (to.length === 0) return gone;
        const answer = checked(body.words);
        if (answer !== null) return answer;
        if (f.prayerLimit) return refuse(429, "RATE_LIMITED");
        f.prayers.push({ id: body.requestId, by: me, to, words: body.words, at: stamped(0), prayed: [], reports: [] });
        return good({ ok: true });
      }
      case "pray":
        if (row === undefined || !seenBy(row, me) || row.answeredAt) return gone;
        if (!row.prayed.some((one) => one.by === me && one.day === body.today)) row.prayed.push({ by: me, day: body.today, at: stamped(0) });
        return good({ ok: true });
      case "answer-request": {
        if (row?.by !== me || row.hidden) return gone;
        const answer = body.line === undefined ? null : checked(body.line);
        if (answer !== null) return answer;
        Object.assign(row, { answeredAt: stamped(0), line: body.line });
        return good({ ok: true });
      }
      case "remove-request":
        f.prayers = f.prayers.filter((request) => request !== row || row.by !== me);
        return good({ ok: true });
      case "report-request":
        if (row !== undefined && seenBy(row, me)) row.reports.push({ by: me, reason: body.reason });
        return good({ ok: true });
    }
  };
  const ask = (me, body) => {
    const byCode = body.code !== undefined;
    const nobody = byCode ? refuse(404, "INVITE_INVALID") : refuse(404, "NOT_FOUND");
    const link = byCode ? linkOf(body.code) : undefined;
    const to = byCode ? (link?.from ?? Object.keys(f.profiles).find((id) => f.profiles[id].code === body.code)) : body.userId;
    if (to === undefined || blocked(me, to) || f.barred.has(to)) return nobody;
    if (to === me || f.profiles[me] === undefined) return refuse(400, "INVALID_REQUEST");
    if (friends(me, to)) return good({ state: "friends", made: false });
    if (link !== undefined) {
      if (link.used !== undefined) return nobody;
      if (f.full.has(to)) return refuse(409, "FRIENDS_FULL");
      link.used = me;
      return made(to, me);
    }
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
    if (mine === undefined) f.profiles[me] = { name, picture: null, code: PEOPLE[me].code, on: true, seen: stamped(0) };
    else mine.name = name;
    return good({ ok: true });
  };
  // 2026-12-31: a link of its own for each share, accepted once.
  const linkOf = (code) => (f.links ??= []).find((row) => row.code === code);
  let codes = 0;
  let linked = 0;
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
        f.links = (f.links ?? []).filter((row) => row.from !== me || row.used !== undefined);
        return good({ code: f.profiles[me].code });
      case "invite-link": {
        if (f.limited) return refuse(429, "RATE_LIMITED");
        const code = LINK_CODES[linked++];
        (f.links ??= []).push({ code, from: me });
        return good({ code });
      }
      case "preview": {
        const link = linkOf(body.code);
        const id = link?.from ?? Object.keys(f.profiles).find((other) => f.profiles[other].code === body.code);
        if (id === undefined || blocked(me, id) || f.barred.has(id)) return refuse(404, "INVITE_INVALID");
        const state = id === me ? "self" : friends(me, id) ? "friends" : f.requests.some((row) => row.from === me && row.to === id) ? "waiting" : "none";
        if (link?.used !== undefined && !["self", "friends"].includes(state)) return refuse(404, "INVITE_INVALID");
        return good({ displayName: f.profiles[id].name, pictureUrl: f.profiles[id].picture, state: link !== undefined && state === "waiting" ? "none" : state, invited: link !== undefined });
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
        f.prayers = f.prayers.filter((row) => row.by !== me);
        f.shares = f.shares.filter((row) => row.by !== me);
        return good({ ok: true });
      case "share":
        return share(me, body);
      case "remove-share":
        f.shares = f.shares.filter((row) => row.id !== body.shareId || row.by !== me);
        return good({ ok: true });
      case "heart":
        return heart(me, body);
      case "see-inbox":
        if (body.at > f.profiles[me].seen) f.profiles[me].seen = body.at;
        return good({ ok: true });
      case "share-request":
      case "pray":
      case "answer-request":
      case "remove-request":
      case "report-request":
        return prayer(me, body);
      default:
        return refuse(400, "INVALID_REQUEST");
    }
  };
  state.functions.friends = {
    shift: () => async (call) => {
      f.asked.push(call.body);
      const { status, body } = f.next.length > 0 ? f.next.shift() : f.answer(call.sub, call.body);
      await f.hold[call.body.action]?.promise;
      // Done on the server, and its answer lost on the way.
      if (f.lost === call.body.action) {
        f.lost = null;
        return W.fnError(500, "INTERNAL");
      }
      return W.json(status, body);
    },
  };
  f.sent = (action) => f.asked.filter((body) => body.action === action);
  return f;
}

// ------------------------------------------------------------------ one check
// `real`: parts drawn as they are, where the bench has a stand-in for them.
async function test(name, run, { real = [] } = {}) {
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
  for (const part of real) delete fakes[part];
  const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((item) => [item, item])) });
  const account = { user: { hasImage: false, imageUrl: "", firstName: "Ada", lastName: "Lark" } };
  // Where a link takes the person: the screens there are, and what was opened.
  const navigator = { names: ["MainTabs"], went: [] };
  const w = W.makeLiveWorld({
    fakes: {
      ...fakes,
      "@clerk/expo": { __esModule: true, useAuth: () => ({ userId: "user_a" }), useUser: () => ({ user: account.user }) },
      "@/components/HelpLine": host("HelpLine"),
      "@/components/groups/MemberAvatar": host("MemberAvatar"),
      "@/components/reading/ReadingPicture": { __esModule: true, orderBanner: () => "hero", orderPicture: () => "hero", planBanner: () => "hero", ReadingPicture: "ReadingPicture" },
      // A plan's own page (prompt 57): its reminder is the reading plans' suites'.
      "@/components/reading/ReminderRow": host("ReminderRow"),
      "@/components/ReminderTimePicker": { ...host("ReminderTimePicker"), openAndroidTimeDialog: () => undefined },
      "@/screens/journal/AiPermissionSheet": host("AiPermissionSheet"),
      "@/navigation/navigationRef": {
        __esModule: true,
        navigationRef: {
          isReady: () => true,
          getRootState: () => ({ routeNames: navigator.names }),
          navigate: (...args) => void navigator.went.push(args),
        },
      },
      "@/services/verseAudio": { __esModule: true, clearVerseAudio: () => undefined, stopVerse: () => undefined },
    },
  });
  Object.assign(w, { rig, account, navigator, events: [] });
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
    assert.deepEqual(w.hapticsCalls, [], "nothing here buzzes");
    assert.equal(unhandled, null, "an error nobody handled");
    const kept = [...w.logs, ...[...w.env.storage].filter(([key]) => key !== "gracehush.profilePrefs").map((pair) => pair.join("=")), ...(await inTheDatabase(w))];
    for (const line of kept) {
      for (const word of FORBIDDEN) {
        // The person's own groups are kept, their name sealed (prompt 47): their ids and plan are no friend's.
        assert.ok(!line.includes(word), `the phone keeps "${word}": ${line.slice(0, 120)}`);
      }
      // Nor has a prayer request (prompt 56) an id here: its copy is an entry of the person's own, under its own. A reading plan of theirs
      // (prompt 45) has one too.
      if (!/^(?:(?:reading_groups|entries_cache|affirmations_cache|outbox|reading_journeys) |gracehush\.reading=)/.test(line)) assert.ok(!UUID.test(line), `the phone keeps an id: ${line.slice(0, 120)}`);
      for (const { id } of [...w.f.prayers, ...w.f.sent("share-request").map(({ requestId }) => ({ id: requestId })), ...w.f.shares]) {
        assert.ok(!line.includes(id), `the phone keeps the id of a request or a share: ${line.slice(0, 120)}`);
      }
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
  w.f.profiles[id] = { name: PEOPLE[id].friend, picture: null, code: PEOPLE[id].code, on: true, seen: stamped(0), ...fields };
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
async function openPlans(w) {
  const { PlansScreen } = w.use("@/screens/plans/PlansScreen");
  const screen = openScreen(w, PlansScreen);
  await settled(screen);
  return screen;
}
// The words over the Plans tab, in their order.
const chipsOf = (nodes) => labelsOf(nodes.filter((node) => node.at.includes("/ChoiceChip#")), "Pressable");
// The Plans tab on its "Friends" chip.
async function openFriends(w) {
  const screen = await openPlans(w);
  const label = chipsOf(screen.draw()).find((item) => /^Friends(,|$)/.test(item));
  assert.ok(label, "the chip is there");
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

// Runs a suite's checks, then says how many passed and what failed.
function runSuite(name, groups) {
  (async () => {
    for (const checks of groups) await checks();
    finished = true;
    console.log(`${name}: ${passed} of ${passed + failures.length} checks passed`);
    if (failures.length > 0) {
      console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
      process.exit(1);
    }
  })().catch((error) => {
    finished = true;
    console.log("THE RUN CRASHED", error);
    process.exit(1);
  });
}

module.exports = {
  ...require("../bible-marks/screens.cjs"),
  REPO,
  read,
  MINUTE,
  DAY,
  GROUP,
  SECOND_GROUP,
  GROUP_NAME,
  SECOND_NAME,
  PEOPLE,
  LINK_CODES,
  NEW_CODES,
  HEAVY,
  THEIRS,
  OWN,
  REFUSED,
  PICTURE,
  FORBIDDEN,
  UUID,
  at,
  stamped,
  test,
  inTheDatabase,
  allowAi,
  setOnline,
  words,
  store,
  repository,
  seedPerson,
  befriend,
  asks,
  seedGroup,
  settled,
  comeBack,
  openPlans,
  chipsOf,
  openFriends,
  openSetup,
  openInvite,
  buttons,
  primary,
  hasPrimary,
  tapPrimary,
  has,
  notices,
  sheets,
  rows,
  fieldOf,
  type,
  choose,
  menuOf,
  confirm,
  friendAdded,
  runSuite,
};
