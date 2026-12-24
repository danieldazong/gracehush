// The prompt 50c checks on the phone's side: a leader may read posts before the group does. They run the app's real TypeScript in Node
// on the journal-data world and draw the real group's screen into a plain tree (bible-marks/screens.cjs), pressing its own buttons:
// the leader's switch, the posts that wait at the top of their Discussion, a member's own at the end of its day, and the line under
// the composer. The two group functions answer here as the real ones do (supabase/functions/group-post, reading-group), on the
// fake's tables, whose row level security shows a waiting post to its writer and the leader alone; that the checks come first, and
// what the database refuses, is proven by the functions' Deno tests and by rls_selftest.sql. Every check ends by asserting that
// nothing refused was sent and that the development log holds no word, name, group or id.
//
//   node --no-warnings supabase/tests/reading-groups/approval.cjs          (from the repo root; needs Node 22.5 or newer)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/reading-groups/approval.cjs
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either); FAILFAST=1; TIMINGS=1.
//
// What it cannot show is the phone: how it looks, the notification, what VoiceOver says. Those are the walk-through's.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { deferred, drawWith, inside, labelsOf, makeRig, only, openScreen, textOf, until } = require("../bible-marks/screens.cjs");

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
// One group on the six-month plan, begun two days before the clock's day (25 October 2026, the plan's day 117: its days are the
// calendar's). user_a is the person.
const GROUP = "a1b2c3d4-0000-4000-8000-00000000050c";
const GROUP_NAME = "Morning Readers";
const NAMES = { user_a: "Ada L.", user_b: "Ben K.", user_c: "Cal M." };
const TODAY_DAY = 117;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const HEAVY = "Words the screening holds back";
const FORBIDDEN_IN_LOGS = ["user_a", "user_b", "tokA", GROUP_NAME, ...Object.values(NAMES), HEAVY, "stayed with me", "Thank you", "thought number", "crisis"];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

let ids = 0;
const newId = () => {
  ids += 1;
  return `d4e5f6a7-0000-4000-8000-${String(ids).padStart(12, "0")}`;
};
const at = (msAgo) => new Date(W.clock.now - msAgo).toISOString();

// ------------------------------------------------------------------ the two functions, as the real ones answer
function groupServer(w) {
  const { state } = w.server;
  const calls = { "group-post": [], "reading-group": [] };
  const groupOf = (id) => state.readingGroups.find((row) => row.id === id);
  const refuse = (status, code) => W.fnError(status, code);
  const postOf = (row) => ({
    id: row.id,
    groupId: row.group_id,
    userId: row.user_id,
    day: row.day,
    parentId: row.parent_id,
    body: row.body,
    createdAt: row.created_at,
  });
  const blocked = (a, b) =>
    state.userBlocks.some(
      (row) => (row.blocker_id === a && row.blocked_id === b) || (row.blocker_id === b && row.blocked_id === a),
    );
  const post = ({ groupId, day, body, parentId }, sub) => {
    const group = groupOf(groupId);
    if (group === undefined || !group.members.includes(sub)) return refuse(403, "NOT_MEMBER");
    // GraceHush's checks, before anything is decided about waiting.
    if (body === HEAVY) return W.json(200, { heavy: true, helpKind: "crisis" });
    const row = { id: newId(), group_id: groupId, user_id: sub, day, parent_id: parentId ?? null, body, created_at: at(0) };
    if (group.approve_posts === true && group.leader_id !== sub) {
      state.groupWaiting.push({ ...row, declined_at: null });
      // An older server's answer has no word about waiting (w.olderServer).
      return W.json(200, w.olderServer ? { post: postOf(row) } : { post: postOf(row), waiting: true });
    }
    state.groupPosts.push({ ...row, hidden_at: null });
    return W.json(200, { post: postOf(row) });
  };
  const answerPost = ({ postId, approve }, sub) => {
    const row = state.groupWaiting.find((item) => item.id === postId);
    const over = row !== undefined && W.clock.now - Date.parse(row.created_at) >= 7 * DAY;
    if (row === undefined || over || row.declined_at !== null || groupOf(row.group_id)?.leader_id !== sub || blocked(sub, row.user_id)) {
      return refuse(404, "NOT_FOUND");
    }
    if (!approve) {
      row.declined_at = at(0);
      return W.json(200, { state: "declined" });
    }
    state.groupWaiting = state.groupWaiting.filter((item) => item !== row);
    const { declined_at: _declined, ...rest } = row;
    state.groupPosts.push({ ...rest, created_at: at(0), hidden_at: null });
    return W.json(200, { state: "approved" });
  };
  const remove = ({ postId }, sub) => {
    const shown = state.groupPosts.find((item) => item.id === postId && (item.user_id === sub || groupOf(item.group_id)?.leader_id === sub));
    const waits = state.groupWaiting.find((item) => item.id === postId && item.user_id === sub);
    if (shown === undefined && waits === undefined) return refuse(404, "NOT_FOUND");
    state.groupPosts = state.groupPosts.filter((item) => item !== shown);
    state.groupWaiting = state.groupWaiting.filter((item) => item !== waits);
    return W.json(200, { ok: true });
  };
  const change = (body, sub) => {
    if (body.action === "status") return W.json(200, { enabled: true, discoverable: false });
    if (body.action === "refresh-picture") return W.json(200, { pictureUrl: null });
    const group = groupOf(body.groupId);
    if (group === undefined || group.leader_id !== sub) return refuse(404, "NOT_FOUND");
    if (body.action === "set-approval") group.approve_posts = body.on;
    else if (body.action === "hand-over") Object.assign(group, { leader_id: body.userId, approve_posts: false });
    else return refuse(400, "INVALID_REQUEST");
    return W.json(200, { ok: true });
  };
  const answers = {
    "group-post": (body, sub) => (body.action === "post" ? post(body, sub) : body.action === "answer-post" ? answerPost(body, sub) : remove(body, sub)),
    "reading-group": change,
  };
  for (const name of Object.keys(answers)) {
    state.functions[name] = {
      shift: () => async (call) => {
        calls[name].push(call.body);
        await w.holdAnswers?.promise;
        return answers[name](call.body, call.sub);
      },
    };
  }
  return calls;
}

// ------------------------------------------------------------------ one check
async function test(name, run) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  ids = 0;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = W.BASE;
  const rig = makeRig();
  const { "@/hooks/useReadingGroups": _faked, ...fakes } = rig.fakes;
  const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((item) => [item, item])) });
  const w = W.makeLiveWorld({
    fakes: {
      ...fakes,
      "@clerk/expo": { __esModule: true, useAuth: () => ({ userId: "user_a" }), useUser: () => ({ user: { hasImage: false, imageUrl: "" } }) },
      "@/components/HelpLine": host("HelpLine"),
      "@/components/groups/MemberAvatar": host("MemberAvatar"),
      "@/components/reading/ReadingPicture": { __esModule: true, orderBanner: () => "hero" },
      "@/screens/journal/AiPermissionSheet": host("AiPermissionSheet"),
    },
  });
  w.rig = rig;
  Object.assign(rig.native, {
    ...host("KeyboardAvoidingView", "RefreshControl"),
    // A dialog draws what it holds while it is open.
    Modal: ({ visible, children }) => (visible ? { type: "Modal", props: { children } } : null),
  });
  drawWith(w, rig);
  rig.navigation.addListener = () => () => undefined;
  w.asked = groupServer(w);
  try {
    await w.signIn();
    w.use("@/store/profilePrefsStore").useProfilePrefsStore.getState().setAiPermission("user_a", at(DAY));
    await Promise.race([
      run(w),
      new Promise((_, reject) => {
        pendingLimit = realSetTimeout(() => reject(new Error("the check never finished: a promise was never settled")), CHECK_LIMIT_MS);
      }),
    ]);
    await W.settle(10);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the server or AGENTS.md refuses");
    assert.deepEqual(w.hapticsCalls.filter((call) => call !== "selection"), [], "nothing here buzzes but the tabs");
    assert.equal(unhandled, null, "an error nobody handled");
    for (const line of w.logs) {
      for (const word of FORBIDDEN_IN_LOGS) assert.ok(!line.includes(word), `the development log says too much: ${line.slice(0, 80)}`);
      assert.ok(!UUID.test(line), "the development log holds an id");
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
const setOnline = (w, online) => {
  w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
  w.server.state.offline = !online;
};
const words = (w) => w.use("@/constants/copy").copy.groups;
const groupRow = (w) => w.server.state.readingGroups[0];
// The group on the fake server; the first member leads.
function seedGroup(w, { leader = "user_b", approve = true } = {}) {
  const members = [leader, ...Object.keys(NAMES).filter((id) => id !== leader)];
  w.server.state.readingGroups.push({
    id: GROUP,
    name: GROUP_NAME,
    plan_id: "traditional-order-6-month",
    starts_on: "2026-10-23",
    leader_id: leader,
    invite_code: "K7M2P9QX",
    created_at: "2026-10-22T09:00:00.000Z",
    approve_posts: approve,
    members,
  });
  members.forEach((userId, index) =>
    w.server.state.groupMembers.push({
      group_id: GROUP,
      user_id: userId,
      display_name: NAMES[userId],
      picture_url: null,
      joined_at: `2026-10-22T0${index + 1}:00:00.000Z`,
      left_at: null,
      welcome_encouragement: true,
      finished_on: null,
      days_read: null,
    }),
  );
}
function seedPost(w, userId, body, fields = {}) {
  const row = { id: newId(), group_id: GROUP, user_id: userId, day: TODAY_DAY, parent_id: null, body, created_at: at(5 * HOUR), hidden_at: null, ...fields };
  w.server.state.groupPosts.push(row);
  return row;
}
function seedWaiting(w, userId, body, fields = {}) {
  const row = { id: newId(), group_id: GROUP, user_id: userId, day: TODAY_DAY, parent_id: null, body, created_at: at(HOUR), declined_at: null, ...fields };
  w.server.state.groupWaiting.push(row);
  return row;
}
async function openGroup(w, params = {}) {
  const { ReadingGroupScreen } = w.use("@/screens/reading/ReadingGroupScreen");
  const screen = openScreen(w, ReadingGroupScreen, { route: { params: { groupId: GROUP, ...params } } });
  await screen.shown((nodes) => textOf(nodes).includes(GROUP_NAME), "the group");
  await screen.still();
  return screen;
}
const buttons = (nodes) => labelsOf(nodes, "Pressable");
// A line anywhere on the screen: in its text, or in the notice's banner.
const has = (nodes, line) => textOf(nodes).includes(line) || nodes.some((node) => node.type === "NoticeBanner" && node.props.message === line);
// The group's menu, and a choice in it: the choice goes on once the sheet has gone (its own timer).
async function choose(w, screen, menu, item) {
  await screen.press(menu);
  await screen.press(item);
  await W.advance(1_000);
  return screen.still();
}
const menuOf = async (screen) => {
  const nodes = await screen.press("Group options");
  const sheet = nodes.find((node) => node.type === "BottomSheet");
  const items = labelsOf(inside(nodes, sheet), "Pressable");
  sheet.props.onClose();
  await screen.still();
  return items;
};
const composerOf = (nodes) => nodes.find((node) => node.type === "TextInput");
async function write(screen, text) {
  composerOf(screen.draw()).props.onChangeText(text);
  await screen.still();
  return screen.press("Send");
}
// What a screen reader hears of each post drawn as one (the threads' and the ones that wait).
const spoken = (nodes) => nodes.filter((node) => node.type === "View" && node.props?.accessible === true && node.props.accessibilityLabel).map((node) => node.props.accessibilityLabel);
const reads = (w) => w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_group_waiting_posts").length;

// ================================================================== the leader's switch
async function switchChecks() {
  await test("the switch: in the leader's menu alone, after Rename; it asks before it turns on and says what it does; Not now changes nothing; then the menu offers to stop, and asks again", async (w) => {
    const c = words(w).approval;
    seedGroup(w, { leader: "user_a", approve: false });
    const screen = await openGroup(w);
    const items = await menuOf(screen);
    assert.equal(items[items.indexOf("Rename") + 1], "Approve posts first");
    assert.ok(!items.includes("Stop approving posts"));

    let nodes = await choose(w, screen, "Group options", "Approve posts first");
    assert.deepEqual([has(nodes, c.onTitle), has(nodes, c.onBody)], [true, true]);
    assert.match(c.onBody, /up to 7 days\. GraceHush still checks every post first/);
    nodes = await screen.press("Not now");
    assert.deepEqual([has(nodes, c.onTitle), groupRow(w).approve_posts], [false, false]);
    assert.deepEqual(w.asked["reading-group"].filter(({ action }) => action === "set-approval"), []);

    await choose(w, screen, "Group options", "Approve posts first");
    await screen.press("Turn on");
    await screen.still();
    assert.deepEqual(w.asked["reading-group"].filter(({ action }) => action === "set-approval"), [{ action: "set-approval", groupId: GROUP, on: true }]);
    assert.equal(groupRow(w).approve_posts, true);
    const after = await menuOf(screen);
    assert.deepEqual([after.includes("Approve posts first"), after.includes("Stop approving posts")], [false, true]);
    assert.ok(!has(screen.draw(), c.composer), "the leader's own posts show at once: no line for them");

    nodes = await choose(w, screen, "Group options", "Stop approving posts");
    assert.deepEqual([has(nodes, c.offTitle), has(nodes, c.offBody)], [true, true]);
    await screen.press("Keep it on");
    assert.equal(groupRow(w).approve_posts, true);
    await choose(w, screen, "Group options", "Stop approving posts");
    await screen.press("Stop");
    await screen.still();
    assert.equal(groupRow(w).approve_posts, false);
    screen.close();
  });

  await test("the switch: a member's menu has no word of it, and while it is on they are told under the composer before they write; off, there is no line", async (w) => {
    const c = words(w).approval;
    seedGroup(w);
    const screen = await openGroup(w);
    const items = await menuOf(screen);
    assert.ok(!items.some((item) => /approv/i.test(item)));
    const nodes = screen.draw();
    assert.ok(has(nodes, c.composer));
    const lines = nodes.map((node) => node.text ?? (node.type === "TextInput" ? "composer" : null)).filter(Boolean);
    assert.ok(lines.indexOf("composer") < lines.indexOf(c.composer), "under the field");
    screen.close();
    groupRow(w).approve_posts = false;
    const again = await openGroup(w);
    assert.ok(!has(again.draw(), c.composer));
    again.close();
  });

  await test("the switch goes off when the lead is handed over, and the one who led has nothing left to answer; what already waited is there for the new leader, though the switch is off", async (w) => {
    seedGroup(w, { leader: "user_a" });
    seedWaiting(w, "user_c", "This reading stayed with me");
    const screen = await openGroup(w);
    assert.ok(has(screen.draw(), "Waiting for you"));
    await screen.press("Members");
    await choose(w, screen, "Options for Ben K.", "Hand over");
    await screen.press("Hand over");
    await screen.still();
    assert.deepEqual([groupRow(w).leader_id, groupRow(w).approve_posts], ["user_b", false]);
    let nodes = await screen.press("Discussion");
    assert.ok(!has(nodes, "Waiting for you"));
    assert.ok(!(await menuOf(screen)).some((item) => /approv/i.test(item)));
    // And handed back: the post waits for this person again, with the switch still off.
    Object.assign(groupRow(w), { leader_id: "user_a", approve_posts: false });
    w.setFocused(false);
    await screen.still();
    w.setFocused(true);
    nodes = await screen.shown((all) => has(all, "Waiting for you"), "what already waited");
    assert.ok(buttons(nodes).includes("Approve the post by Cal M."));
    screen.close();
  });
}

// ================================================================== a post that waits
async function writerChecks() {
  await test("a member's post waits: it stands at the end of its day with its words and its line, in no thread, the composer is empty, and the event goes once, as for any post", async (w) => {
    const c = words(w).approval;
    seedGroup(w);
    seedPost(w, "user_b", "This reading stayed with me all day");
    const screen = await openGroup(w);
    const nodes = await write(screen, "Thank you all for this week.");
    assert.deepEqual(w.asked["group-post"], [{ action: "post", groupId: GROUP, day: TODAY_DAY, body: "Thank you all for this week." }]);
    const said = spoken(nodes);
    assert.equal(said.length, 2);
    assert.match(said[1], /^Ada L\., Today.*, Thank you all for this week\., Waiting for your leader$/, "its words are kept, and it reads as one");
    assert.ok(has(nodes, c.waiting) && !buttons(nodes).includes("Keep it in my journal"));
    assert.equal(composerOf(nodes).props.value, "");
    assert.equal(buttons(nodes).filter((label) => label.startsWith("Heart")).length, 1, "a post that waits has no heart and no reply");
    assert.equal(w.server.state.groupPosts.length, 1);
    assert.deepEqual(w.analyticsCalls, [["group_post_sent", {}]]);
    // The next refresh changes nothing: it is read from the server, for its writer alone.
    await W.advance(30_000);
    assert.ok(has(await screen.still(), c.waiting));
    screen.close();
  });

  await test("a reply waits with whom it answers, and a day with nothing but one's own waiting post does not say no one has shared", async (w) => {
    seedGroup(w);
    const theirs = seedPost(w, "user_b", "This reading stayed with me all day");
    const screen = await openGroup(w);
    await screen.press("Reply to Ben K.");
    let nodes = await write(screen, "Thank you for this.");
    assert.equal(w.asked["group-post"][0].parentId, theirs.id);
    assert.ok(has(nodes, "Reply to Ben K."));
    assert.ok(spoken(nodes).some((line) => /^Ada L\., .*, Reply to Ben K\., Thank you for this\., Waiting for your leader$/.test(line)));
    nodes = await screen.press("Earlier day");
    assert.ok(has(nodes, words(w).group.empty), "another day has its own posts alone");
    seedWaiting(w, "user_a", "Thank you, day two", { day: TODAY_DAY - 1 });
    await W.advance(30_000);
    nodes = await screen.still();
    assert.deepEqual([has(nodes, words(w).group.empty), has(nodes, "Thank you, day two")], [false, true]);
    screen.close();
  });

  await test("an answer with no word about waiting (an older server) shows the post as today", async (w) => {
    seedGroup(w);
    w.olderServer = true;
    const screen = await openGroup(w);
    const nodes = await write(screen, "Thank you all.");
    assert.ok(!has(nodes, "Waiting for your leader"));
    assert.ok(spoken(nodes).some((line) => line.endsWith("Thank you all.")));
    assert.deepEqual(w.analyticsCalls, [["group_post_sent", {}]]);
    screen.close();
  });

  await test("a switch turned on while the person was writing: their post waits all the same, and the line under the composer comes with it", async (w) => {
    seedGroup(w, { approve: false });
    const screen = await openGroup(w);
    assert.ok(!has(screen.draw(), words(w).approval.composer));
    groupRow(w).approve_posts = true;
    await write(screen, "Thank you all.");
    const nodes = await screen.shown((all) => has(all, words(w).approval.composer), "the group as it is now");
    assert.ok(has(nodes, "Waiting for your leader"));
    screen.close();
  });

  await test("a heavy post with the switch on: the private sheet and nothing else, exactly as without it; it waits nowhere and the words stay in the composer", async (w) => {
    for (const approve of [true, false]) {
      w.server.state.readingGroups.length = 0;
      w.server.state.groupMembers.length = 0;
      seedGroup(w, { approve });
      const screen = await openGroup(w);
      const before = labelsOf(screen.draw());
      const nodes = await write(screen, HEAVY);
      assert.equal(nodes.filter((node) => node.type === "HelpLine" && node.props.kind === "crisis").length, 1);
      assert.ok(has(nodes, words(w).heavy.line));
      assert.ok(!has(nodes, "Waiting for your leader"));
      assert.equal(composerOf(nodes).props.value, HEAVY);
      assert.deepEqual(before.filter((label) => !labelsOf(nodes).includes(label)), [], "nothing else changed");
      screen.close();
    }
    assert.deepEqual([w.server.state.groupWaiting, w.server.state.groupPosts, w.analyticsCalls], [[], [], []]);
  });

  await test("not shared: declined, or not answered in 7 days, it says so to its writer alone, and offers their journal with its words; it stays until they delete it", async (w) => {
    const c = words(w).approval;
    seedGroup(w);
    seedWaiting(w, "user_a", "Thank you, the first", { declined_at: at(HOUR) });
    seedWaiting(w, "user_a", "Thank you, the second", { created_at: at(7 * DAY + HOUR) });
    seedWaiting(w, "user_a", "Thank you, the third", { created_at: at(7 * DAY - HOUR) });
    const screen = await openGroup(w);
    let nodes = screen.draw();
    assert.deepEqual(
      textOf(nodes).filter((line) => [c.waiting, c.declined, c.unanswered].includes(line)),
      [c.unanswered, c.waiting, c.declined],
      "the oldest first, each where it stands",
    );
    const keeps = nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Keep it in my journal");
    assert.equal(keeps.length, 2, "not for the one that still waits");
    keeps[1].props.onPress();
    assert.deepEqual(w.rig.navigated.at(-1), ["NewEntry", { mode: "write", origin: "today", words: "Thank you, the first", returnTo: "back" }]);
    nodes = await screen.still();
    assert.ok(has(nodes, "Thank you, the first"), "it stays");

    // Its menu holds Delete alone, which asks first.
    const menus = nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Options for the post by Ada L.");
    menus[2].props.onPress();
    nodes = await screen.still();
    assert.deepEqual(labelsOf(inside(nodes, nodes.find((node) => node.type === "BottomSheet")), "Pressable"), ["Delete"]);
    await screen.press("Delete");
    await W.advance(1_000);
    nodes = await screen.still();
    assert.ok(has(nodes, "Delete this post?"));
    await screen.press("Delete");
    nodes = await screen.still();
    assert.ok(!has(nodes, "Thank you, the first") && has(nodes, "Thank you, the second"));
    assert.deepEqual(w.asked["group-post"].map(({ action }) => action), ["delete"]);
    screen.close();
  });

  await test("deleting one's own post that the leader approved meanwhile: it says it is not waiting any more, and the day shows it", async (w) => {
    seedGroup(w);
    const mine = seedWaiting(w, "user_a", "Thank you all");
    const screen = await openGroup(w);
    await choose(w, screen, "Options for the post by Ada L.", "Delete");
    w.server.state.groupWaiting.length = 0;
    w.server.state.groupPosts.push({ ...mine, created_at: at(0), hidden_at: null });
    // The function finds the published post and deletes it, as today: here it is another's word that comes first.
    w.server.state.functions["group-post"] = { shift: () => () => W.fnError(404, "NOT_FOUND") };
    await screen.press("Delete");
    const nodes = await screen.shown((all) => has(all, words(w).approval.gone), "the line");
    assert.ok(!has(nodes, "Waiting for your leader"));
    assert.ok(buttons(nodes).some((label) => label.startsWith("Heart")), "it is in the thread now");
    screen.close();
  });
}

// ================================================================== the leader's list
async function leaderChecks() {
  await test("the leader's list: at the top of the Discussion whatever day they are about, the oldest first, five and then all, each read as one with its day; the tab carries the number", async (w) => {
    seedGroup(w, { leader: "user_a" });
    const theirs = seedPost(w, "user_c", "This reading stayed with me all day", { day: 1 });
    for (let n = 7; n >= 1; n -= 1) {
      seedWaiting(w, n % 2 === 0 ? "user_c" : "user_b", `A thought number ${n}`, {
        day: n === 7 ? 1 : TODAY_DAY,
        parent_id: n === 7 ? theirs.id : null,
        created_at: at(n * HOUR),
      });
    }
    const screen = await openGroup(w);
    let nodes = screen.draw();
    const tab = nodes.find((node) => node.type === "Pressable" && node.props.accessibilityRole === "tab" && node.props.accessibilityLabel.startsWith("Discussion"));
    assert.equal(tab.props.accessibilityLabel, "Discussion, 7 posts waiting for you");
    assert.ok(textOf(inside(nodes, tab)).includes("7"));
    const list = () => spoken(screen.draw()).filter((line) => /A thought number/.test(line));
    assert.deepEqual(list().map((line) => line.slice(-1)), ["7", "6", "5", "4", "3"]);
    assert.match(list()[0], /^Ben K\., .*, Day 1.*, Reply to Cal M\., A thought number 7$/, "who, the day, what it answers, the words");
    const lines = textOf(nodes);
    assert.ok(lines.indexOf("Waiting for you") < lines.findIndex((line) => line.startsWith("Today’s reading")), "above the day");
    assert.ok(buttons(nodes).includes("Approve the post by Ben K.") && buttons(nodes).includes("Decline the post by Cal M."));
    nodes = await screen.press("Show all");
    assert.equal(list().length, 7);
    assert.ok(!buttons(nodes).includes("Show all"));
    // The number shows on the other parts too.
    nodes = await screen.press("Members");
    assert.ok(buttons(nodes).includes("Discussion, 7 posts waiting for you"));
    screen.close();
  });

  await test("Approve: the post leaves the list and is its day's newest; Decline: it is in nobody's thread; one answer at a time, with a spinner in its button and nothing sent twice", async (w) => {
    seedGroup(w, { leader: "user_a" });
    seedPost(w, "user_a", "Thank you for reading along", { created_at: at(2 * HOUR) });
    const first = seedWaiting(w, "user_b", "A thought number one", { created_at: at(3 * HOUR) });
    const second = seedWaiting(w, "user_c", "A thought number two", { created_at: at(HOUR) });
    const screen = await openGroup(w);
    w.holdAnswers = deferred();
    only(screen.draw(), "Approve the post by Ben K.").props.onPress();
    let nodes = await screen.still();
    const approving = only(nodes, "Approve the post by Ben K.");
    assert.deepEqual(approving.props.accessibilityState, { disabled: true, busy: true });
    assert.equal(inside(nodes, approving).filter((node) => node.type === "ActivityIndicator").length, 1);
    const other = only(nodes, "Decline the post by Cal M.");
    assert.deepEqual([other.props.disabled, other.props.accessibilityState.busy], [true, false], "one at a time");
    w.holdAnswers.resolve();
    w.holdAnswers = null;
    nodes = await screen.shown((all) => !buttons(all).includes("Approve the post by Ben K."), "answered");
    assert.deepEqual(w.asked["group-post"], [{ action: "answer-post", postId: first.id, approve: true }]);
    assert.deepEqual(
      spoken(nodes).filter((line) => !/number two/.test(line)).map((line) => line.split(", ").at(-1)),
      ["Thank you for reading along", "A thought number one"],
      "with the time of the yes: the newest",
    );
    assert.ok(buttons(nodes).includes("Discussion, 1 post waiting for you"));

    nodes = await screen.press("Decline the post by Cal M.");
    assert.deepEqual(w.asked["group-post"].at(-1), { action: "answer-post", postId: second.id, approve: false });
    assert.ok(!has(nodes, "A thought number two") && !has(nodes, "Waiting for you"));
    assert.ok(buttons(nodes).includes("Discussion"), "no number");
    await W.advance(30_000);
    assert.ok(!has(await screen.still(), "A thought number two"));
    screen.close();
  });

  await test("a post answered on another phone, or taken back by its writer: it says it is not waiting any more, and the list is read again", async (w) => {
    seedGroup(w, { leader: "user_a" });
    const first = seedWaiting(w, "user_b", "A thought number one", { created_at: at(3 * HOUR) });
    seedWaiting(w, "user_c", "A thought number two");
    const screen = await openGroup(w);
    w.server.state.groupWaiting = w.server.state.groupWaiting.filter((row) => row !== first);
    await screen.press("Approve the post by Ben K.");
    const nodes = await screen.shown((all) => has(all, "This post isn’t waiting anymore."), "the line");
    assert.ok(!has(nodes, "A thought number one") && has(nodes, "A thought number two"));
    screen.close();
  });

  await test("offline an answer says it needs the internet and nothing is sent; the list stays as this session read it, and an answer that fails leaves the post waiting", async (w) => {
    seedGroup(w, { leader: "user_a" });
    seedWaiting(w, "user_b", "A thought number one");
    const screen = await openGroup(w);
    setOnline(w, false);
    let nodes = await screen.press("Approve the post by Ben K.");
    assert.ok(has(nodes, "Connect to the internet to do this.") && has(nodes, "A thought number one"));
    assert.deepEqual(w.asked["group-post"], []);
    setOnline(w, true);
    const real = w.server.state.functions["group-post"];
    w.server.state.functions["group-post"] = { shift: () => () => W.fnError(500, "INTERNAL") };
    nodes = await screen.press("Decline the post by Ben K.");
    assert.ok(has(nodes, "That didn’t go through. Try again.") && has(nodes, "A thought number one"));
    w.server.state.functions["group-post"] = real;
    screen.close();
  });

  await test("a leader's own post from before they led stands in their list, never as waiting for their leader; one 7 days old or across a block is not theirs to see", async (w) => {
    seedGroup(w, { leader: "user_a", approve: false });
    seedWaiting(w, "user_a", "A thought number one");
    seedWaiting(w, "user_b", "A thought number two", { created_at: at(7 * DAY + 1) });
    seedWaiting(w, "user_c", "A thought number three");
    w.server.state.userBlocks.push({ blocker_id: "user_c", blocked_id: "user_a", blocked_name: "Ada L.", created_at: at(HOUR) });
    const screen = await openGroup(w);
    const nodes = screen.draw();
    assert.ok(buttons(nodes).includes("Approve the post by Ada L."));
    assert.ok(!has(nodes, "Waiting for your leader"));
    assert.ok(!has(nodes, "A thought number two") && !has(nodes, "A thought number three"));
    screen.close();
  });
}

// ================================================================== reads, the tap, and what goes at sign-out
async function restChecks() {
  await test("the waiting posts are read once when a group opens, then every 30 seconds only while the switch is on or some wait, and not while the Discussion is out of sight", async (w) => {
    seedGroup(w, { approve: false });
    const screen = await openGroup(w);
    assert.equal(reads(w), 1, "once, though the switch is off: a new leader must find what already waited");
    await W.advance(90_000);
    await screen.still();
    assert.equal(reads(w), 1);
    groupRow(w).approve_posts = true;
    w.setFocused(false);
    await screen.still();
    w.setFocused(true);
    await screen.still();
    const now = reads(w);
    await W.advance(60_000);
    await screen.still();
    assert.equal(reads(w), now + 2);
    await screen.press("Members");
    const away = reads(w);
    await W.advance(90_000);
    assert.equal(reads(w), away);
    screen.close();
  });

  await test("a refresh that began before a post was sent, or before an answer, and comes back after it undoes neither: the new post stays, the answered one does not come back", async (w) => {
    // The next refresh of the posts that wait answers what the server held as it began, once `late` is settled.
    const holdRefresh = async () => {
      const late = deferred();
      const before = w.server.state.groupWaiting.map((row) => ({ ...row }));
      let held = 0;
      w.server.state.forceResponse = ({ method, path: asked }) => {
        if (method !== "GET" || asked !== "/rest/v1/reading_group_waiting_posts" || held > 0) return undefined;
        held += 1;
        return late.promise.then(() => W.json(200, before));
      };
      await W.advance(30_000);
      assert.equal(held, 1, "a refresh is on its way");
      return late;
    };
    seedGroup(w);
    const screen = await openGroup(w);
    let late = await holdRefresh();
    await write(screen, "This reading stayed with me.");
    late.resolve();
    let nodes = await screen.still();
    assert.ok(has(nodes, "This reading stayed with me.") && has(nodes, "Waiting for your leader"), "the writer's words stay on the screen");

    Object.assign(groupRow(w), { leader_id: "user_a" });
    seedWaiting(w, "user_b", "A thought number one");
    w.setFocused(false);
    await screen.still();
    w.setFocused(true);
    await screen.shown((all) => buttons(all).includes("Decline the post by Ben K."), "the leader's list");
    late = await holdRefresh();
    await screen.press("Decline the post by Ben K.");
    late.resolve();
    nodes = await screen.still();
    assert.ok(!has(nodes, "A thought number one"), "an answered post does not come back");
    screen.close();
  });

  // Which notification opens what is supabase/tests/notifications' (group_waiting: this group, this section, no day).
  await test("the group opened by the leader's notification: its Discussion, on the group's own day, with the posts that wait at the top whatever day they are about", async (w) => {
    seedGroup(w, { leader: "user_a" });
    seedWaiting(w, "user_b", "A thought number one", { day: 1 });
    const screen = await openGroup(w, { section: "discussion" });
    const nodes = screen.draw();
    assert.ok(has(nodes, "Waiting for you") && textOf(nodes).some((line) => line.startsWith("Today’s reading")));
    screen.close();
  });

  await test("in memory only: gone at sign-out, and nothing of a waiting post is written on the phone", async (w) => {
    seedGroup(w, { leader: "user_a" });
    seedWaiting(w, "user_b", "A thought number one");
    const g = w.use("@/data/groupRepository");
    await g.openGroup(GROUP);
    assert.equal((await g.loadWaiting(GROUP)).length, 1);
    setOnline(w, false);
    assert.equal((await g.loadWaiting(GROUP)).length, 1, "this session's copy, offline");
    assert.ok(!JSON.stringify([...w.env.storage]).includes("thought number"));
    const db = w.use("@/db/database").getDb();
    for (const { name } of await db.getAllAsync("SELECT name FROM sqlite_master WHERE type = 'table'")) {
      assert.ok(!JSON.stringify(await db.getAllAsync(`SELECT * FROM "${name}"`)).includes("thought number"), name);
    }
    g.forgetGroupMemory();
    assert.deepEqual(await g.loadWaiting(GROUP), []);
  });

  await test("the words: the Terms and the privacy policy say who reads a waiting post, for how long, and what the one new notification says", async () => {
    const terms = read("docs/terms-of-use.md");
    const policy = read("docs/privacy-policy.md");
    for (const part of [
      "The leader can also choose to read posts before the group does. A post then waits for the leader’s answer for up to 7 days, and only you and the leader see it. If it is declined or not answered, it is not shared, and only you see it.",
    ]) {
      assert.ok(terms.includes(part), part.slice(0, 60));
    }
    assert.ok(/waits for the leader/.test(policy) && /a post is waiting/i.test(policy), "the policy");
  });

  await test("source: a waiting post is written by the server alone, read by one module, and nothing here logs, buzzes or sends an event of its own; the phone and the database count the same 7 days", async () => {
    const { GROUP_WAITING_MS } = require("../profile-sync/loader.cjs").makeEnv().use("@/constants/app");
    assert.equal(GROUP_WAITING_MS, 7 * DAY);
    const migration = read("supabase/migrations/20261224180000_group_post_approval.sql");
    assert.equal(migration.split("interval '7 days'").length - 1, 2, "in the answer and in what the leader may read");
    const all = fs.readdirSync(path.join(REPO, "src"), { recursive: true }).map((file) => String(file).replaceAll("\\", "/")).filter((file) => /\.tsx?$/.test(file));
    const using = (pattern) => all.filter((file) => pattern.test(read(`src/${file}`))).sort();
    assert.deepEqual(using(/from\("reading_group_waiting_posts"\)/), ["data/groupRemote.ts"]);
    const card = read("src/components/groups/WaitingPostCard.tsx");
    assert.doesNotMatch(card, /console\.|track\(|haptics|AsyncStorage/);
    assert.deepEqual(using(/answer-post/).filter((file) => !file.startsWith("types/")), ["api/journalApi.ts", "data/groupRepository.ts"]);
  });
}

(async () => {
  await switchChecks();
  await writerChecks();
  await leaderChecks();
  await restChecks();
  finished = true;
  console.log(`reading groups approval: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) {
    console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
    process.exit(1);
  }
})().catch((error) => {
  finished = true;
  console.log("THE RUN CRASHED", error);
  process.exit(1);
});
