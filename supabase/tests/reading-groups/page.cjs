// The group is its plan's page (2026-12-31, the lead). A plan read with a group opens its group, on Today, from every place that
// opened the plan's own page; Today holds what that page held; the group's members are a page of their own, from the first row
// of the group's menu; and a plan's page that is still open when its plan comes to be read with a group steps aside. The checks
// run the app's real TypeScript in Node on the journal-data world and draw the real screens into a plain tree
// (bible-marks/screens.cjs), pressing their own buttons, on a stack kept by React Navigation's own router, with the two screens
// of a group registered as the navigator registers them (one screen a group). The group function answers as the real one does,
// on the fake's tables. Every check ends by asserting that nothing refused was sent, that nothing buzzes but a tab and a switch,
// and that the development log holds no name, group or id.
//
//   node --no-warnings supabase/tests/reading-groups/page.cjs          (from the repo root; needs Node 22.5 or newer)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/reading-groups/page.cjs
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either); FAILFAST=1; TIMINGS=1.
//
// The Discussion is approval.cjs's, the repository app.cjs's, which notification opens what notifications/run.cjs's, and the
// wizard's order reading-plans/preview.cjs's. What none of them can show is the phone: how it looks, and what VoiceOver says.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { drawWith, inside, labelsOf, makeRig, only, openScreen, textOf, until } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const { CommonActions, StackActions, StackRouter } = require(require.resolve("@react-navigation/routers", { paths: [REPO] }));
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
// One group on the six-month plan, begun two days before the clock's day (Sunday 25 October 2026): today is the group's day 3.
// user_a is the person; the first member leads.
const GROUP = "a1b2c3d4-0000-4000-8000-0000000012a1";
const OTHER_GROUP = "b2c3d4e5-0000-4000-8000-0000000012a1";
const JOURNEY = "f0e1d2c3-0000-4000-8000-0000000012a1";
const OTHER_JOURNEY = "f1e2d3c4-0000-4000-8000-0000000012a1";
const GROUP_NAME = "Morning Readers";
const OTHER_NAME = "Evening Readers";
const NAMES = { user_a: "Ada L.", user_b: "Ben K.", user_c: "Cal M." };
const ASKERS = ["Dana P.", "Eli R."];
const SIX = "traditional-order-6-month";
const OTHER_PLAN = "chronological-6-month";
const STARTS = "2026-10-23";
const HOUR = 3_600_000;
const FORBIDDEN_IN_LOGS = ["user_a", "user_b", "user_c", "tokA", GROUP_NAME, OTHER_NAME, ...Object.values(NAMES), ...ASKERS, "traditional-order", "chronological-", "crisis"];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const at = (msAgo) => new Date(W.clock.now - msAgo).toISOString();

// ------------------------------------------------------------------ the group function, as the real one answers
function groupServer(w, { enabled = true, discoverable = false } = {}) {
  const { state } = w.server;
  const calls = { "reading-group": [], "group-post": [] };
  w.switches = { enabled, discoverable };
  // The people who ask to join the leader's group, as `requests` answers them.
  w.asking = [];
  const groupOf = (id) => state.readingGroups.find((row) => row.id === id);
  const refuse = (status, code) => W.fnError(status, code);
  const done = () => W.json(200, { ok: true });
  const rowOf = (groupId, userId) => state.groupMembers.find((row) => row.group_id === groupId && row.user_id === userId);
  const leaves = (group, userId) => {
    group.members = group.members.filter((id) => id !== userId);
    rowOf(group.id, userId).left_at = at(0);
    if (group.leader_id === userId && group.members.length > 0) group.leader_id = group.members[0];
  };
  const change = (body, sub) => {
    if (body.action === "status") return W.json(200, w.switches);
    if (body.action === "refresh-picture") return W.json(200, { pictureUrl: null });
    const group = groupOf(body.groupId);
    if (group === undefined || !group.members.includes(sub)) return refuse(403, "NOT_MEMBER");
    const leads = group.leader_id === sub;
    switch (body.action) {
      case "leave":
        leaves(group, sub);
        // Stopped, the plan goes with the membership; left, it is read alone and keeps its day one.
        if (body.stop === true) state.readingJourneys = state.readingJourneys.filter((row) => !(row.user_id === sub && row.group_id === group.id));
        else for (const row of state.readingJourneys) if (row.user_id === sub && row.group_id === group.id) row.group_id = null;
        return done();
      case "requests":
        if (!w.switches.discoverable) return refuse(503, "GROUPS_OFF");
        return leads ? W.json(200, { requests: w.asking }) : refuse(404, "NOT_FOUND");
      case "answer": {
        const request = w.asking.find((item) => item.requestId === body.requestId);
        if (!leads || request === undefined) return refuse(404, "NOT_FOUND");
        if (w.full === true && body.welcome) return refuse(409, "GROUP_FULL");
        w.asking = w.asking.filter((item) => item !== request);
        if (body.welcome) {
          const userId = `asker_${request.requestId.slice(-1)}`;
          group.members.push(userId);
          state.groupMembers.push({ ...memberRow(group.id, userId, group.members.length), display_name: request.displayName });
        }
        return done();
      }
      case "hand-over":
        if (!leads || !group.members.includes(body.userId)) return refuse(404, "NOT_FOUND");
        Object.assign(group, { leader_id: body.userId, approve_posts: false });
        return done();
      case "remove":
        if (!leads || !group.members.includes(body.userId)) return refuse(404, "NOT_FOUND");
        leaves(group, body.userId);
        return done();
      case "encourage":
        if (!group.members.includes(body.recipientId)) return refuse(404, "NOT_FOUND");
        state.groupEncouragements.push({ group_id: group.id, sender_id: sub, recipient_id: body.recipientId, line: body.line, sent_at: at(0) });
        return done();
      default:
        return refuse(400, "INVALID_REQUEST");
    }
  };
  const post = (body, sub) => {
    if (body.action !== "block") return refuse(400, "INVALID_REQUEST");
    state.userBlocks.push({ blocker_id: sub, blocked_id: body.userId, created_at: at(0) });
    return done();
  };
  const answers = { "reading-group": change, "group-post": post };
  for (const name of Object.keys(answers)) {
    state.functions[name] = {
      shift: () => async (call) => {
        calls[name].push(call.body);
        return answers[name](call.body, call.sub);
      },
    };
  }
  return calls;
}

// ------------------------------------------------------------------ one check
const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((item) => [item, item])) });
async function test(name, run, { enabled = true, discoverable = false } = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = W.BASE;
  const rig = makeRig();
  // The real hooks of the groups, the real cards of a plan and the real rows: a way that opens a page is pressed on the card itself.
  const {
    "@/hooks/useReadingGroups": _hooks,
    "@/components/reading/ReadingHeroCard": _hero,
    "@/components/reading/JourneyRow": _row,
    "@/components/today/ReadingCard": _card,
    ...fakes
  } = rig.fakes;
  const w = W.makeLiveWorld({
    fakes: {
      ...fakes,
      "@clerk/expo": { __esModule: true, useAuth: () => ({ userId: "user_a" }), useUser: () => ({ user: { hasImage: false, imageUrl: "" } }) },
      "@/components/HelpLine": host("HelpLine"),
      "@/components/groups/MemberAvatar": host("MemberAvatar"),
      "@/components/reading/PlanCover": host("PlanCover"),
      "@/components/reading/ReadingPicture": {
        ...host("ReadingPicture"),
        orderBanner: (order) => order,
        planBanner: (plan) => plan.id,
        pacePicture: (span) => span,
        orderPicture: (order) => order,
      },
      "@/components/reading/ReminderRow": host("ReminderRow"),
      "@/components/ReminderTimePicker": { ...host("ReminderTimePicker"), ...host("TimeWheel"), openAndroidTimeDialog: () => undefined },
      "@/screens/journal/AiPermissionSheet": host("AiPermissionSheet"),
      // A tapped notification's own module, and the navigator it speaks to: the stack of the check.
      "@/services/notifications": {
        __esModule: true,
        showNotificationsQuietly: () => undefined,
        takeLastTap: () => null,
        addArrivalListener: () => () => undefined,
        addTapListener: (listener) => {
          rig.tap = listener;
          return () => undefined;
        },
      },
      "@/navigation/navigationRef": {
        __esModule: true,
        navigationRef: {
          isReady: () => true,
          getRootState: () => ({ routeNames: ROUTES }),
          navigate: (routeName, params, options) => rig.stack.fromOutside(routeName, params, options),
        },
      },
    },
  });
  w.rig = rig;
  w.unhandledMoves = [];
  Object.assign(rig.native, {
    ...host("KeyboardAvoidingView", "RefreshControl"),
    // A dialog draws what it holds while it is open.
    Modal: ({ visible, children }) => (visible ? { type: "Modal", props: { children } } : null),
  });
  drawWith(w, rig);
  Object.assign(w.use("@react-navigation/native"), { CommonActions, StackActions });
  rig.stack = makeStack(w);
  w.asked = groupServer(w, { enabled, discoverable });
  try {
    await w.signIn();
    await w.startEngine();
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(true, true);
    await w.use("@/store/readingStore").useReadingStore.persist.rehydrate();
    w.use("@/store/profilePrefsStore").useProfilePrefsStore.getState().setAiPermission("user_a", at(24 * HOUR));
    await Promise.race([
      run(w),
      new Promise((_, reject) => {
        pendingLimit = realSetTimeout(() => reject(new Error("the check never finished: a promise was never settled")), CHECK_LIMIT_MS);
      }),
    ]);
    await W.settle(20);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the server or AGENTS.md refuses");
    assert.deepEqual(w.unhandledMoves, [], "a page asked the stack for a move it cannot make");
    assert.deepEqual(w.hapticsCalls.filter((call) => call !== "selection"), [], "nothing here buzzes but a tab and a switch");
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

// ------------------------------------------------------------------ the stack
// The root stack as React Navigation keeps it: its router answers every move, a page asks as the library's own helpers ask (with
// the page as the move's source, and the navigator's state for a move worked out from it), and the two screens of a group are one
// screen a group, as RootNavigator registers them (getId).
const ROUTES = ["MainTabs", "ReadingPlan", "ReadingDay", "ReadingGroup", "GroupMembers", "GroupSharing", "ReadingGroupCreate", "ReadingPlanStart", "NewEntry"];
const DRAWN = {
  ReadingPlan: "@/screens/reading/ReadingPlanScreen",
  ReadingGroup: "@/screens/reading/ReadingGroupScreen",
  GroupMembers: "@/screens/reading/GroupMembersScreen",
};
function makeStack(w) {
  const byGroup = ({ params }) => params?.groupId;
  const options = { routeNames: ROUTES, routeParamList: {}, routeGetIdList: { ReadingGroup: byGroup, GroupMembers: byGroup } };
  const router = StackRouter({ initialRouteName: "MainTabs" });
  let state = router.getInitialState(options);
  const open = new Map();
  function move(source, asked) {
    const action = typeof asked === "function" ? asked(state) : asked;
    const next = router.getStateForAction(state, source === null ? action : { source, ...action }, options);
    // The library only warns of a move no navigator takes; here it fails the check.
    if (next === null) return void w.unhandledMoves.push(action.type);
    state = next;
    // A page whose params changed is given its new route, and one that left the stack is drawn no more.
    for (const [key, screen] of open) {
      const route = state.routes.find((item) => item.key === key);
      if (route !== undefined) screen.set({ route });
      else {
        screen.close();
        open.delete(key);
      }
    }
  }
  const top = () => state.routes[state.index];
  const navigationOf = (key) => ({
    navigate: (name, params, moveOptions) => move(key, CommonActions.navigate(name, params, moveOptions)),
    push: (name, params) => move(key, StackActions.push(name, params)),
    replace: (name, params) => move(key, StackActions.replace(name, params)),
    popTo: (name, params) => move(key, StackActions.popTo(name, params)),
    setParams: (params) => move(key, CommonActions.setParams(params)),
    setOptions: () => undefined,
    goBack: () => move(key, CommonActions.goBack()),
    dispatch: (action) => move(key, action),
    getState: () => state,
    isFocused: () => top().key === key,
    addListener: () => () => undefined,
  });
  // What a hook's useNavigation() gives: the page in front asks.
  w.rig.navigation = new Proxy({}, { get: (_target, method) => (...args) => navigationOf(top().key)[method](...args) });
  return {
    top,
    // Each page by its name and what it was opened with, from the bottom, without the tabs.
    pages: () => state.routes.slice(1).map(({ name, params }) => [name, params ?? null]),
    navigationOf,
    // The page on top, drawn. A page keeps its drawing until it leaves the stack, as a screen under another stays mounted.
    show() {
      const route = top();
      const spec = DRAWN[route.name];
      assert.ok(spec, `${route.name} is not drawn here`);
      const drawn = open.get(route.key);
      if (drawn !== undefined) return drawn;
      const component = Object.values(w.use(spec)).find((value) => typeof value === "function");
      const screen = openScreen(w, component, { navigation: navigationOf(route.key), route });
      open.set(route.key, screen);
      return screen;
    },
    // What the tabs would do, and the phone's back.
    begin: (name, params) => move(state.routes[0].key, StackActions.push(name, params)),
    back: () => move(top().key, CommonActions.goBack()),
    // The navigator's own ref, as a tapped notification uses it.
    fromOutside: (name, params, moveOptions) => move(null, CommonActions.navigate(name, params, moveOptions)),
  };
}

// ------------------------------------------------------------------ helpers
const DAY = (year, month, day) => ({ year, month, day });
const copyOf = (w) => w.use("@/constants/copy").copy;
const groupsOf = (w) => w.use("@/data/groupRepository");
const repo = (w) => w.use("@/data/readingRepository");
const reading = (w) => w.use("@/store/readingStore").useReadingStore;
const setOnline = (w, online) => {
  w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
  w.server.state.offline = !online;
};
const asked = (w, action) => w.asked["reading-group"].filter((body) => body.action === action);
const memberRow = (groupId, userId, index, fields = {}) => ({
  group_id: groupId,
  user_id: userId,
  display_name: NAMES[userId] ?? userId,
  picture_url: null,
  joined_at: `2026-10-22T0${index + 1}:00:00.000Z`,
  left_at: null,
  welcome_encouragement: true,
  finished_on: null,
  days_read: null,
  ...fields,
});
// A group on the fake server, in database shape; the first member leads.
function seedGroup(w, { id = GROUP, name = GROUP_NAME, leader = "user_b", planId = SIX, startsOn = STARTS, facts = {} } = {}) {
  const members = [leader, ...Object.keys(NAMES).filter((userId) => userId !== leader)];
  w.server.state.readingGroups.push({
    id,
    name,
    plan_id: planId,
    starts_on: startsOn,
    leader_id: leader,
    invite_code: id === GROUP ? "K7M2P9QX" : "ABCD2345",
    created_at: "2026-10-22T09:00:00.000Z",
    approve_posts: false,
    members,
  });
  members.forEach((userId, index) => w.server.state.groupMembers.push(memberRow(id, userId, index, facts[userId])));
}
// The person's plan with a group, on the phone and on the server, as creating or joining leaves it: the group's start is its day one.
async function groupPlan(w, { id = JOURNEY, groupId = GROUP, planId = SIX, startsOn = STARTS, dayOne = startsOn } = {}) {
  const journey = { id, planId, startsOn, createdAt: `${startsOn}T09:00:00.000Z`, finishedAt: null, groupId, yearOne: 2026, dayOne };
  w.server.state.readingJourneys.push({
    id,
    user_id: "user_a",
    plan_id: planId,
    starts_on: startsOn,
    created_at: journey.createdAt,
    finished_at: null,
    group_id: groupId,
    year_one: 2026,
    day_one: dayOne,
  });
  await repo(w).keepServerJourney(journey);
  return journey;
}
// A plan read alone, begun the day the groups began.
let clockTick = 0;
async function ownPlan(w, planId) {
  clockTick += 1000;
  W.clock.now = W.BASE + clockTick;
  const result = await repo(w).startReadingJourney(planId, DAY(2026, 10, 23));
  assert.equal(result.ok, true, `${planId} runs`);
  await until(async () => (await repo(w).countPendingReadingChanges()) === 0, "the start sent", 4000);
  return result.data;
}
// What the phone knows before a page opens, as after any look at the Plans tab: the switch's answer and the person's groups.
async function known(w) {
  await groupsOf(w).refreshGroupStatus(true);
  await groupsOf(w).refreshMyGroups(true);
  await W.settle(6);
}
const fileOf = async (w, planId = SIX) => (await repo(w).loadPlanFile(planId)).data;
const titleOf = (w, file, day) => w.use("@/utils/planCalendar").dayTitle(file.days[day - 1]);
async function readDay(w, journeyId, file, day) {
  for (const [position] of file.days[day - 1].readings.entries()) await repo(w).setReadingRead(journeyId, day, position, true);
  await W.settle(6);
}
const buttons = (nodes) => labelsOf(nodes, "Pressable");
const tabsOf = (nodes) => nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityRole === "tab");
const chosenTab = (nodes) => tabsOf(nodes).find((node) => node.props.accessibilityState.selected)?.props.accessibilityLabel ?? null;
const headings = (nodes) => nodes.filter((node) => node.type === "Text" && node.props.accessibilityRole === "header").map((node) => [node.props.children].flat().join(""));
// A line anywhere on the page: in its text, or in a notice's banner.
const has = (nodes, line) => textOf(nodes).includes(line) || nodes.some((node) => node.type === "NoticeBanner" && node.props.message === line);
// A menu's rows, read and closed again.
async function menuOf(screen, label = "Group options") {
  const nodes = await screen.press(label);
  const sheet = nodes.find((node) => node.type === "BottomSheet");
  const items = labelsOf(inside(nodes, sheet), "Pressable");
  sheet.props.onClose();
  await screen.still();
  return items;
}
// A choice in a menu: it goes on once the sheet has gone (its own timer).
async function choose(screen, menu, item) {
  await screen.press(menu);
  await screen.press(item);
  await W.advance(1_000);
  return screen.still();
}
// The group's page, opened as a plan's card opens it: by its id alone.
async function openGroup(w, params = {}) {
  w.rig.stack.begin("ReadingGroup", { groupId: GROUP, ...params });
  const screen = w.rig.stack.show();
  await screen.shown((nodes) => textOf(nodes).includes(GROUP_NAME), "the group");
  await screen.still();
  return screen;
}
async function openMembers(w) {
  const screen = w.rig.stack.show();
  await screen.shown((nodes) => textOf(nodes).some((line) => / members?$/.test(line)), "the members");
  return screen.still().then(() => screen);
}
// The buttons of My plans that open a plan: the card's words, and each row.
const opensPlan = (w, nodes, part) =>
  nodes.filter(
    (node) => node.type === "Pressable" && node.props.accessibilityHint === copyOf(w).reading.a11y.planHint && node.at.includes(`/${part}`),
  );

// ================================================================== where a plan opens
async function wayChecks() {
  await test("a plan read with a group opens its group, by its id alone, from My plans' card (its words and its painting) and from its row; a plan read alone opens its own page from each", async (w) => {
    seedGroup(w);
    const withGroup = await groupPlan(w);
    const alone = await ownPlan(w, OTHER_PLAN);
    await known(w);
    reading(w).getState().setLead(withGroup.id);
    const { stack } = w.rig;
    const plans = openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen);
    let nodes = await plans.shown((drawn) => opensPlan(w, drawn, "JourneyRow").length === 1, "the card and one row");

    const [words] = opensPlan(w, nodes, "ReadingHeroCard");
    assert.match(words.props.accessibilityLabel, /^Your plan\. Traditional order · 6 months\. Day 3 of 181/);
    words.props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: GROUP }]], "the card's words: the group, with no part named");
    stack.back();
    // The painting takes a finger to the same page: the one button around the card that a screen reader does not hear.
    const painting = nodes.find((node) => node.type === "Pressable" && node.props.accessible === false && node.at.includes("/ReadingHeroCard"));
    painting.props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: GROUP }]], "the painting");
    stack.back();
    const [row] = opensPlan(w, nodes, "JourneyRow");
    assert.match(row.props.accessibilityLabel, /^Chronological order · 6 months, Day 3 of 181/);
    row.props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: alone.id }]], "a plan read alone: its own page");
    stack.back();

    // The other way round: the plan read alone leads, and the one read with a group is the row, which says so.
    reading(w).getState().setLead(alone.id);
    nodes = await plans.shown((drawn) => /With Morning Readers/.test(opensPlan(w, drawn, "JourneyRow")[0]?.props.accessibilityLabel ?? ""), "the row of the group's plan");
    opensPlan(w, nodes, "JourneyRow")[0].props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: GROUP }]], "the row");
    stack.back();
    opensPlan(w, nodes, "ReadingHeroCard")[0].props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: alone.id }]], "the card of a plan read alone");
    plans.close();
  });

  await test("Home's card and every card that opens a plan by its name follow the same rule: “Open your plan” opens the group of a plan read with one", async (w) => {
    seedGroup(w);
    const withGroup = await groupPlan(w);
    const alone = await ownPlan(w, OTHER_PLAN);
    await known(w);
    reading(w).getState().setLead(withGroup.id);
    const { stack } = w.rig;
    // Today's passages read: Home's card is one button, "Open your plan".
    await readDay(w, withGroup.id, await fileOf(w), 3);
    const card = openScreen(w, w.use("@/components/today/ReadingCard").ReadingCard);
    let nodes = await card.shown((drawn) => buttons(drawn).some((label) => label.endsWith("Open your plan")), "Home's card");
    only(nodes, buttons(nodes).find((label) => label.endsWith("Open your plan"))).props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: GROUP }]]);
    stack.back();
    card.close();
    // A plan opened by its name (Find, a shelf, a finish card, what a friend shared): useOpenPlan.
    const { useOpenPlan, useReadingPlans } = w.use("@/hooks/useReadingPlans");
    const hook = w.renderHook(() => {
      const { journeys } = useReadingPlans();
      return { known: journeys.length, open: useOpenPlan(journeys) };
    });
    await until(() => hook.result.current.known === 2, "the plans read");
    hook.result.current.open(SIX);
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: GROUP }]], "by its name");
    stack.back();
    hook.result.current.open(OTHER_PLAN);
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: alone.id }]], "a plan read alone, by its name");
    hook.unmount();
    stack.back();
    // The rule itself: a finished plan read with a group keeps its own page, whoever asks for it.
    const rule = w.renderHook(() => w.use("@/hooks/useReadingPlans").useOpenJourney());
    rule.result.current({ id: withGroup.id, groupId: GROUP, finishedAt: at(HOUR) });
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: withGroup.id }]], "finished: its own page");
    stack.back();
    rule.result.current({ id: withGroup.id, groupId: GROUP, finishedAt: null });
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: GROUP }]], "running: its group");
    rule.unmount();
  });

  await test("while reading groups are closed nothing of a group shows: a plan read with one opens its own page, as every plan does", async (w) => {
    seedGroup(w);
    const withGroup = await groupPlan(w);
    await known(w);
    const { stack } = w.rig;
    const plans = openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen);
    const nodes = await plans.shown((drawn) => opensPlan(w, drawn, "ReadingHeroCard").length === 1, "the card");
    assert.ok(!textOf(nodes).some((line) => line.startsWith("With ")), "no group's name");
    opensPlan(w, nodes, "ReadingHeroCard")[0].props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: withGroup.id }]]);
    const page = stack.show();
    await page.shown((drawn) => buttons(drawn).includes("Stop this plan"), "the plan's own page");
    await page.still();
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: withGroup.id }]], "and it stays");
    assert.deepEqual(asked(w, "requests"), []);
    plans.close();
  }, { enabled: false });
}

// ================================================================== the plan's page steps aside
async function asideChecks() {
  await test("a plan's page still open when its plan comes to be read with a group leaves the stack: under the group it goes, so back from the group is where the person was; in front, the group takes its place", async (w) => {
    seedGroup(w);
    seedGroup(w, { id: OTHER_GROUP, name: OTHER_NAME, planId: OTHER_PLAN });
    const first = await ownPlan(w, SIX);
    const second = await ownPlan(w, OTHER_PLAN);
    await known(w);
    const { stack } = w.rig;
    // The plan's page, then (as "Read this plan with others" ends) its group over it.
    stack.begin("ReadingPlan", { journeyId: first.id });
    const page = stack.show();
    await page.shown((drawn) => buttons(drawn).includes("Stop this plan"), "the plan's own page");
    stack.navigationOf(stack.top().key).push("ReadingGroup", { groupId: GROUP });
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: first.id }], ["ReadingGroup", { groupId: GROUP }]]);
    await groupPlan(w, { id: first.id });
    await until(() => stack.pages().length === 1, "the plan's page gone from under the group");
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: GROUP }]]);
    stack.back();
    assert.deepEqual(stack.pages(), [], "back from the group: the tabs, never the plan's page");

    // In front when it happens (joined on another phone, say): the group takes the page's place.
    stack.begin("ReadingPlan", { journeyId: second.id });
    const other = stack.show();
    await other.shown((drawn) => buttons(drawn).includes("Stop this plan"), "the other plan's page");
    await groupPlan(w, { id: second.id, groupId: OTHER_GROUP, planId: OTHER_PLAN });
    await until(() => stack.top().name === "ReadingGroup", "the group in its place");
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: OTHER_GROUP }]]);
  });

  await test("a finished plan read with a group keeps its page, with the way to its group; so does a plan read alone", async (w) => {
    seedGroup(w);
    const withGroup = await groupPlan(w);
    const alone = await ownPlan(w, OTHER_PLAN);
    const finishedAt = at(HOUR);
    w.server.state.readingJourneys.find((row) => row.id === withGroup.id).finished_at = finishedAt;
    await w.use("@/db/readingDb").setJourneyFinished(withGroup.id, finishedAt);
    await known(w);
    const { stack } = w.rig;
    stack.begin("ReadingPlan", { journeyId: withGroup.id });
    const page = stack.show();
    const nodes = await page.shown((drawn) => buttons(drawn).includes("Remove this journey"), "the finished plan's page");
    await page.still();
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: withGroup.id }]], "it stays");
    assert.ok(textOf(nodes).includes("With Morning Readers"));
    stack.back();
    stack.begin("ReadingPlan", { journeyId: alone.id });
    const own = stack.show();
    await own.shown((drawn) => buttons(drawn).includes("Stop this plan"), "the plan read alone");
    await own.still();
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: alone.id }]]);
  });
}

// ================================================================== the group's page
async function todayChecks() {
  await test("the group opens on Today, and its parts are Today and Discussion alone; a part that is named is the one shown", async (w) => {
    seedGroup(w);
    await groupPlan(w);
    await known(w);
    const screen = await openGroup(w);
    let nodes = screen.draw();
    assert.deepEqual(tabsOf(nodes).map((node) => node.props.accessibilityLabel), ["Today", "Discussion"]);
    assert.equal(chosenTab(nodes), "Today");
    assert.ok(!nodes.some((node) => node.type === "TextInput"), "no composer on Today");
    // Today runs to the screen's edge, as the plan's own page did, its last line clear of the home bar (seen cut off above it on the
    // iPhone, 2026-12-31); the Discussion ends above its composer, which stands on the safe area.
    const foot = (drawn) => [
      drawn.find((node) => node.type === "SafeAreaView").props.edges,
      drawn.find((node) => node.type === "ScrollView").props.contentContainerStyle.paddingBottom,
      drawn.find((node) => node.type === "ScrollView").props.scrollIndicatorInsets.bottom,
    ];
    assert.deepEqual(foot(nodes), [["top"], 34 + 36, 34]);
    nodes = await screen.press("Discussion");
    assert.equal(chosenTab(nodes), "Discussion");
    assert.ok(nodes.some((node) => node.type === "TextInput"), "the composer is the Discussion's");
    assert.deepEqual(foot(nodes), [["top", "bottom"], 24, 0]);
    // A day's "Comment" and a reply's notification name the Discussion, and the page follows them while it is open.
    w.rig.stack.back();
    const named = await openGroup(w, { section: "discussion", day: 2 });
    assert.equal(chosenTab(named.draw()), "Discussion");
    w.rig.stack.fromOutside("ReadingGroup", { groupId: GROUP, section: "today" }, { pop: true });
    assert.equal(chosenTab(await named.still()), "Today");
    assert.deepEqual(w.rig.stack.pages(), [["ReadingGroup", { groupId: GROUP, section: "today" }]], "one group is one screen");
  });

  await test("Today holds what the plan's page held: where the plan stands, “Readings” with today's card and its play button, the earlier readings not fully read (the newest first, each opening its day) and what the plan is; the reminder left it for the menu", async (w) => {
    seedGroup(w);
    const journey = await groupPlan(w);
    await known(w);
    const copy = copyOf(w);
    const file = await fileOf(w);
    const screen = await openGroup(w);
    let nodes = await screen.shown((drawn) => buttons(drawn).some((label) => label.startsWith("October 24")), "the earlier readings");
    const lines = textOf(nodes);
    assert.ok(lines.includes("Day 3 of 181"));
    assert.ok(!lines.some((line) => /days read/.test(line)), "no count before a day is read");
    assert.deepEqual(headings(nodes).filter((line) => line !== GROUP_NAME), ["Readings", "About this plan"]);
    assert.ok(lines.includes(w.use("@/utils/planName").planAbout(w.use("@/constants/readingPlans").calendarPlanById(SIX))), "what the plan is");
    // Today's card: the day, and the play button beside it.
    const today = buttons(nodes).find((label) => label.startsWith("Today. "));
    assert.equal(today, `Today. ${titleOf(w, file, 3)}`);
    const earlier = buttons(nodes).filter((label) => /^October \d+, /.test(label));
    assert.deepEqual(earlier, [`October 24, ${titleOf(w, file, 2)}`, `October 23, ${titleOf(w, file, 1)}`], "the newest first, and no count of them");
    assert.ok(lines.indexOf("Readings") < lines.indexOf("About this plan"));
    const { stack } = w.rig;
    await screen.press(today);
    assert.deepEqual(stack.pages().at(-1), ["ReadingDay", { journeyId: journey.id, day: 3 }]);
    stack.back();
    await screen.press(earlier[1]);
    assert.deepEqual(stack.pages().at(-1), ["ReadingDay", { journeyId: journey.id, day: 1 }]);
    stack.back();
    await screen.press(copy.reading.listen.title);
    assert.deepEqual(stack.pages().at(-1), ["ReadingDay", { journeyId: journey.id, day: 3 }], "the play button opens the day, where the player is");
    stack.back();
    // A day read: it leaves the earlier readings, and the plan says what it has read, as on every card.
    await readDay(w, journey.id, file, 1);
    nodes = await screen.shown((drawn) => textOf(drawn).includes("1 of 181 days read"), "what the plan has read");
    assert.deepEqual(buttons(nodes).filter((label) => /^October \d+, /.test(label)), [`October 24, ${titleOf(w, file, 2)}`]);
    assert.ok(!textOf(nodes).some((line) => /behind|missed|left to read/i.test(line)), "nothing says how far behind");
    // 2026-12-31 (the lead): the reminder is a row of the group's menu (its own check below).
    assert.ok(!nodes.some((node) => node.type === "ReminderRow"), "no reminder on the page");
    // The plan's own page is opened by nothing here: the group is that page.
    assert.ok(!buttons(nodes).some((label) => /Open your plan|Open the group/.test(label)));
  });

  await test("a member who joined later is on the group's day: Today says the group's day, and the earlier readings begin on the day they joined, never on the group's first", async (w) => {
    // The group began six days ago; this member joined two days ago.
    seedGroup(w, { startsOn: "2026-10-19" });
    await groupPlan(w, { startsOn: "2026-10-23", dayOne: "2026-10-19" });
    await known(w);
    const file = await fileOf(w);
    const screen = await openGroup(w);
    const nodes = await screen.shown((drawn) => textOf(drawn).includes("Day 7 of 181"), "the group's day 7, not the member's third");
    assert.equal(buttons(nodes).find((label) => label.startsWith("Today. ")), `Today. ${titleOf(w, file, 7)}`);
    assert.deepEqual(
      buttons(nodes).filter((label) => /^October \d+, /.test(label)),
      [`October 24, ${titleOf(w, file, 6)}`, `October 23, ${titleOf(w, file, 5)}`],
      "days 6 and 5: nothing from before they joined",
    );
  });

  await test("Today before the group's start says when it begins, and what is received in encouragement stands under today's card", async (w) => {
    seedGroup(w, { startsOn: "2026-10-26" });
    await groupPlan(w, { startsOn: "2026-10-26" });
    await known(w);
    const screen = await openGroup(w);
    let nodes = await screen.still();
    assert.ok(textOf(nodes).includes("The group begins on October 26, 2026."));
    assert.deepEqual(headings(nodes).filter((line) => line !== GROUP_NAME), ["About this plan"]);
    assert.ok((await menuOf(screen)).includes("Remind me each day"), "the reminder can be set before the start");
    w.rig.stack.back();
    // A group that runs, and a word of encouragement from the last day.
    const group = w.server.state.readingGroups[0];
    group.starts_on = STARTS;
    await w.use("@/db/readingDb").deleteJourney?.(JOURNEY);
    w.server.state.readingJourneys.length = 0;
    await groupPlan(w, { id: OTHER_JOURNEY });
    w.server.state.groupEncouragements.push({ group_id: GROUP, sender_id: "user_b", recipient_id: "user_a", line: "praying", sent_at: at(2 * HOUR) });
    await groupsOf(w).refreshMyGroups(true);
    const again = await openGroup(w);
    nodes = await again.shown((drawn) => textOf(drawn).some((line) => line.startsWith("Encouragement from")), "the encouragement");
    const lines = textOf(nodes);
    const cheer = lines.indexOf("Encouragement from Ben K.: Praying for you today.");
    assert.ok(cheer > lines.indexOf("Readings") && cheer < lines.indexOf("About this plan"), "with the readings");
  });

  await test("Today is the phone's own: offline, a group never opened in this session shows its name, its plan and the readings; the Discussion says it needs the internet, the menu waits, and back online the group is whole", async (w) => {
    seedGroup(w);
    const journey = await groupPlan(w);
    await known(w);
    const file = await fileOf(w);
    setOnline(w, false);
    const screen = await openGroup(w);
    let nodes = await screen.shown((drawn) => buttons(drawn).some((label) => label.startsWith("Today. ")), "today's card, offline");
    const lines = textOf(nodes);
    assert.ok(lines.includes("Traditional order · 6 months"), "the plan, with no count of members the phone does not keep");
    assert.ok(!lines.some((line) => / members? · /.test(line)));
    assert.ok(lines.includes("Day 3 of 181"));
    assert.ok(buttons(nodes).includes(`October 24, ${titleOf(w, file, 2)}`));
    assert.ok(!buttons(nodes).includes("Group options"), "the menu is the server's");
    assert.ok(!has(nodes, "Connect to the internet to open this group."), "no wall in the plan's place");
    await screen.press(`Today. ${titleOf(w, file, 3)}`);
    assert.deepEqual(w.rig.stack.pages().at(-1), ["ReadingDay", { journeyId: journey.id, day: 3 }], "the day opens offline");
    w.rig.stack.back();
    nodes = await screen.press("Discussion");
    assert.ok(has(nodes, "Connect to the internet to see this day’s posts."));
    assert.ok(!nodes.some((node) => node.type === "TextInput"), "nothing to write into");
    setOnline(w, true);
    nodes = await screen.shown((drawn) => buttons(drawn).includes("Group options"), "the group, once the phone is online");
    assert.ok(nodes.some((node) => node.type === "TextInput"));
    nodes = await screen.press("Today");
    assert.ok(textOf(nodes).includes("3 members · Traditional order · 6 months"));
  });

  await test("a group the phone does not keep says, offline, that it needs the internet, and one the person is no longer in says so with the way back", async (w) => {
    seedGroup(w);
    await known(w);
    setOnline(w, false);
    w.rig.stack.begin("ReadingGroup", { groupId: OTHER_GROUP });
    const unknown = w.rig.stack.show();
    let nodes = await unknown.shown((drawn) => has(drawn, "Connect to the internet to open this group."), "the line");
    assert.deepEqual(tabsOf(nodes), [], "no parts of a group that is not here");
    w.rig.stack.back();
    setOnline(w, true);
    // Removed from the group meanwhile.
    const group = w.server.state.readingGroups[0];
    group.members = group.members.filter((userId) => userId !== "user_a");
    w.server.state.groupMembers.find((row) => row.user_id === "user_a").left_at = at(HOUR);
    w.rig.stack.begin("ReadingGroup", { groupId: GROUP });
    const gone = w.rig.stack.show();
    nodes = await gone.shown((drawn) => has(drawn, "You’re no longer in this group."), "the line");
    assert.deepEqual(tabsOf(nodes), []);
    assert.ok(nodes.some((node) => node.type === "PrimaryButton" && node.props.label === "Back"));
  });
}

// ================================================================== the menu
async function menuChecks() {
  await test("the menu: Members first for everyone, and “Stop this plan” under “Leave the group”; a member has no leader's row", async (w) => {
    seedGroup(w);
    await groupPlan(w);
    await known(w);
    const screen = await openGroup(w);
    assert.deepEqual(await menuOf(screen), ["Members", "Invite", "Sharing and notifications", "Remind me each day", "Change my name in groups", "Leave the group", "Stop this plan"]);
    w.rig.stack.back();
    w.server.state.readingGroups[0].leader_id = "user_a";
    const leader = await openGroup(w);
    assert.deepEqual(await menuOf(leader), [
      "Members",
      "Invite",
      "Sharing and notifications",
      "Remind me each day",
      "Change my name in groups",
      "Leave the group",
      "Stop this plan",
      "Rename",
      "Approve posts first",
      "New invitation code",
      "Hand over",
      "Delete the group",
    ]);
    assert.deepEqual(asked(w, "requests"), [], "nobody's requests are asked for while groups anyone can find are closed");
    // Members, and "Hand over" (each member's menu hands the group over there), open the members' page over the group.
    await choose(leader, "Group options", "Members");
    assert.deepEqual(w.rig.stack.pages(), [["ReadingGroup", { groupId: GROUP }], ["GroupMembers", { groupId: GROUP }]]);
    w.rig.stack.back();
    await choose(leader, "Group options", "Hand over");
    assert.deepEqual(w.rig.stack.pages().at(-1), ["GroupMembers", { groupId: GROUP }]);
  });

  await test("“Remind me each day” is a row of the menu while the person's plan runs: its sheet holds the plans' one switch and its time, whose wheel opens under the row and never in a second sheet; while it is on the row says when, and a refused permission leaves it off", async (w) => {
    seedGroup(w);
    await groupPlan(w);
    await known(w);
    const store = w.use("@/store/readingStore").useReadingStore;
    const screen = await openGroup(w);
    const row = (nodes) => nodes.find((node) => node.type === "ReminderRow");
    let nodes = await choose(screen, "Group options", "Remind me each day");
    assert.deepEqual([row(nodes).props.on, row(nodes).props.time, row(nodes).props.denied], [false, "07:00", false]);
    // The switch: it ticks once, for a changed value.
    row(nodes).props.onToggle(true);
    nodes = await screen.still();
    assert.deepEqual([w.readingReminderCalls.enabled, w.hapticsCalls.filter((call) => call === "selection").length], [1, 1]);
    // The time: a wheel under the row, open and closed by the time itself, in the one sheet.
    row(nodes).props.onChangeTime();
    nodes = await screen.still();
    const wheel = nodes.find((node) => node.type === "TimeWheel");
    assert.equal(wheel.props.value, "07:00");
    assert.ok(!nodes.some((node) => node.type === "ReminderTimePicker"), "a picker's sheet is never opened from inside another Modal");
    wheel.props.onChange("06:30");
    nodes = await screen.still();
    assert.deepEqual([store.getState().reminderTime, row(nodes).props.time], ["06:30", "06:30"], "kept at once");
    row(nodes).props.onChangeTime();
    nodes = await screen.still();
    assert.ok(!nodes.some((node) => node.type === "TimeWheel"));
    nodes.find((node) => node.type === "PrimaryButton" && node.props.label === "Done").props.onPress();
    nodes = await screen.still();
    assert.equal(row(nodes), undefined, "Done closes the sheet");
    // On, the row says when; off again, it is the plain row.
    store.getState().setReminderOn(true);
    await screen.still();
    assert.ok((await menuOf(screen)).includes("Remind me each day · 6:30 AM"));
    store.getState().setReminderOn(false);
    // Notifications refused: the switch stays off, with the line that opens Settings, and nothing ticks.
    const ticks = w.hapticsCalls.length;
    w.use("@/services/readingReminder").enableReadingReminder = async () => "denied";
    nodes = await choose(screen, "Group options", "Remind me each day");
    row(nodes).props.onToggle(true);
    nodes = await screen.still();
    assert.deepEqual([row(nodes).props.on, row(nodes).props.denied, store.getState().reminderOn, w.hapticsCalls.length - ticks], [false, true, false, 0]);
  });

  await test("a group whose plan the person does not run offers no reminder and nothing to stop", async (w) => {
    seedGroup(w);
    await known(w);
    const screen = await openGroup(w);
    assert.deepEqual(await menuOf(screen), ["Members", "Invite", "Sharing and notifications", "Change my name in groups", "Leave the group"]);
  });

  await test("“Stop this plan” asks with the plan's and the group's names, and “Keep reading” changes nothing; stopped, the plan and the membership are gone and the page closes; offline it says so and nothing goes", async (w) => {
    seedGroup(w);
    const journey = await groupPlan(w);
    await known(w);
    const copy = copyOf(w);
    const screen = await openGroup(w);
    let nodes = await choose(screen, "Group options", "Stop this plan");
    assert.ok(has(nodes, "Stop Traditional order · 6 months?"));
    assert.ok(has(nodes, "You’ll leave Morning Readers too. Your posts stay in the group."));
    nodes = await screen.press("Keep reading");
    assert.ok(!has(nodes, "Stop Traditional order · 6 months?"));
    assert.deepEqual(asked(w, "leave"), []);
    // Offline: the line the plan's own page had, and nothing is sent.
    setOnline(w, false);
    await choose(screen, "Group options", "Stop this plan");
    nodes = await screen.press("Stop plan");
    assert.ok(has(nodes, copy.reading.plan.stopOffline));
    assert.deepEqual([asked(w, "leave"), (await repo(w).readJourneys()).length], [[], 1]);
    setOnline(w, true);
    await screen.still();
    await choose(screen, "Group options", "Stop this plan");
    await screen.press("Stop plan");
    await until(() => w.rig.stack.pages().length === 0, "the page closed");
    assert.deepEqual(asked(w, "leave"), [{ action: "leave", groupId: GROUP, stop: true }]);
    assert.deepEqual((await repo(w).readJourneys()).map((item) => item.id), [], "the plan is gone from the phone");
    assert.ok(!(await groupsOf(w).readMyGroups()).some((group) => group.id === GROUP), "and so is the group");
    assert.ok(!JSON.stringify(w.server.state.readingJourneys).includes(journey.id));
  });

  await test("a leader who stops the plan is told who leads next; “Leave the group” keeps the plan, read alone, on its own page", async (w) => {
    seedGroup(w, { leader: "user_a" });
    const journey = await groupPlan(w);
    await known(w);
    const copy = copyOf(w);
    const screen = await openGroup(w);
    let nodes = await choose(screen, "Group options", "Stop this plan");
    assert.ok(has(nodes, `You’ll leave Morning Readers too. Your posts stay in the group. ${copy.groups.confirm.leaveLeaderBody}`));
    await screen.press("Keep reading");
    nodes = await choose(screen, "Group options", "Leave the group");
    assert.ok(has(nodes, "Leave Morning Readers?"));
    await screen.press("Leave");
    await until(() => w.rig.stack.pages().length === 0, "the page closed");
    assert.deepEqual(asked(w, "leave"), [{ action: "leave", groupId: GROUP }]);
    const kept = await repo(w).readJourneys();
    assert.deepEqual(kept.map((item) => [item.id, item.groupId]), [[journey.id, null]], "the plan stays, read alone");
    // And its row on My plans opens the plan's own page again.
    const plans = openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen);
    nodes = await plans.shown((drawn) => opensPlan(w, drawn, "ReadingHeroCard").length === 1, "the card");
    opensPlan(w, nodes, "ReadingHeroCard")[0].props.onPress();
    assert.deepEqual(w.rig.stack.pages(), [["ReadingPlan", { journeyId: journey.id }]]);
    plans.close();
  });

  await test("for the leader, while someone asks to join: the menu's button says how many and its Members row too; read when the group comes to the front, never for a member, and nobody's name is shown here", async (w) => {
    seedGroup(w, { leader: "user_a" });
    await groupPlan(w);
    await known(w);
    w.asking = ASKERS.map((displayName, index) => ({ requestId: `a7b8c9d0-0000-4000-8000-00000000005${index}`, displayName, pictureUrl: null, createdAt: at((2 - index) * HOUR) }));
    const screen = await openGroup(w);
    let nodes = await screen.shown((drawn) => buttons(drawn).includes("Group options, 2 people are asking to join"), "the dot's words");
    assert.ok(!textOf(nodes).some((line) => ASKERS.includes(line)), "no name on the group's page");
    assert.equal((await menuOf(screen, "Group options, 2 people are asking to join"))[0], "Members · 2 asking to join");
    // One was answered on the members' page: back in front, the group counts again.
    w.asking = w.asking.slice(1);
    w.setFocused(false);
    await screen.still();
    w.setFocused(true);
    nodes = await screen.shown((drawn) => buttons(drawn).includes("Group options, 1 person is asking to join"), "one left");
    assert.equal((await menuOf(screen, "Group options, 1 person is asking to join"))[0], "Members · 1 asking to join");
    w.asking = [];
    w.setFocused(false);
    await screen.still();
    w.setFocused(true);
    nodes = await screen.shown((drawn) => buttons(drawn).includes("Group options"), "none left");
    assert.equal((await menuOf(screen))[0], "Members");
    // A member's page never asks.
    w.rig.stack.back();
    const before = asked(w, "requests").length;
    w.server.state.readingGroups[0].leader_id = "user_b";
    w.asking = [{ requestId: "a7b8c9d0-0000-4000-8000-000000000059", displayName: ASKERS[0], pictureUrl: null, createdAt: at(HOUR) }];
    const member = await openGroup(w);
    await member.still();
    assert.ok(buttons(member.draw()).includes("Group options"));
    assert.equal(asked(w, "requests").length, before);
  }, { discoverable: true });
}

// ================================================================== the members' page
async function memberChecks() {
  await test("Members: the people who read together, the leader marked, with what each shares; Encourage for one who welcomes it; a menu for everyone but oneself, with Hand over and Remove for the leader alone", async (w) => {
    seedGroup(w, { facts: { user_b: { finished_on: "2026-10-25", days_read: 4 }, user_c: { welcome_encouragement: false, days_read: 1 } } });
    await groupPlan(w);
    await known(w);
    const group = await openGroup(w);
    await choose(group, "Group options", "Members");
    const screen = await openMembers(w);
    let nodes = screen.draw();
    assert.deepEqual(headings(nodes), ["Members", "3 members"]);
    const lines = textOf(nodes);
    assert.deepEqual(lines.filter((line) => Object.values(NAMES).includes(line)), ["Ben K.", "Ada L.", "Cal M."], "as they joined");
    assert.equal(lines[lines.indexOf("Ben K.") + 1], "Leader");
    assert.ok(lines.includes("Read today · 4 days read") && lines.includes("1 day read"));
    assert.deepEqual(buttons(nodes).filter((label) => label.startsWith("Encourage ")), ["Encourage Ben K."], "not oneself, and not one who does not welcome it");
    assert.deepEqual(buttons(nodes).filter((label) => label.startsWith("Options for ")), ["Options for Ben K.", "Options for Cal M."]);
    assert.deepEqual(await menuOf(screen, "Options for Cal M."), ["Report", "Block"]);
    assert.ok(!textOf(nodes).includes("Asking to join"));
    // Back is the group, on the part it was on.
    await screen.press("Back");
    assert.deepEqual(w.rig.stack.pages(), [["ReadingGroup", { groupId: GROUP }]]);
    assert.equal(chosenTab(await group.still()), "Today");
    // The leader's menus.
    w.server.state.readingGroups[0].leader_id = "user_a";
    w.setFocused(false);
    await group.still();
    w.setFocused(true);
    await group.still();
    await choose(group, "Group options", "Members");
    const leader = await openMembers(w);
    await leader.shown((drawn) => textOf(drawn)[textOf(drawn).indexOf("Ada L.") + 1] === "Leader", "the leader's mark");
    assert.deepEqual(await menuOf(leader, "Options for Ben K."), ["Report", "Block", "Hand over", "Remove"]);
  });

  await test("from Members the leader hands the group over, removes a member and blocks one, each after its question; an encouragement is sent once, and the row says Encouraged", async (w) => {
    seedGroup(w, { leader: "user_a" });
    await groupPlan(w);
    await known(w);
    w.rig.stack.begin("ReadingGroup", { groupId: GROUP });
    w.rig.stack.begin("GroupMembers", { groupId: GROUP });
    const screen = await openMembers(w);
    // Encourage: one of the three lines, never free text.
    let nodes = await screen.press("Encourage Ben K.");
    assert.ok(has(nodes, "Encourage Ben K."));
    await screen.press("Send: Keep going. You’re doing well.");
    nodes = await screen.shown((drawn) => textOf(drawn).includes("Encouraged"), "sent");
    assert.deepEqual(asked(w, "encourage"), [{ action: "encourage", groupId: GROUP, recipientId: "user_b", line: "keep_going" }]);
    assert.deepEqual(buttons(nodes).filter((label) => label.startsWith("Encourage ")), ["Encourage Cal M."]);
    // Remove: its question says the person cannot come back.
    nodes = await choose(screen, "Options for Cal M.", "Remove");
    assert.ok(has(nodes, "Remove Cal M.?") && has(nodes, "They won’t be able to join this group again."));
    await screen.press("Cancel");
    assert.deepEqual(asked(w, "remove"), []);
    await choose(screen, "Options for Cal M.", "Remove");
    await screen.press("Remove");
    nodes = await screen.shown((drawn) => !textOf(drawn).includes("Cal M."), "the member gone");
    assert.deepEqual(asked(w, "remove"), [{ action: "remove", groupId: GROUP, userId: "user_c" }]);
    assert.deepEqual(headings(nodes), ["Members", "2 members"]);
    // Block: nobody is told.
    nodes = await choose(screen, "Options for Ben K.", "Block");
    assert.ok(has(nodes, "Block Ben K.?"));
    await screen.press(copyOf(w).groups.block.confirm);
    nodes = await screen.shown((drawn) => !textOf(drawn).includes("Ben K."), "the blocked member gone from the list");
    assert.deepEqual(w.asked["group-post"], [{ action: "block", groupId: GROUP, userId: "user_b" }]);
    assert.deepEqual(headings(nodes), ["Members", "1 member"]);
    // Unblocked again (Profile's "Blocked people"), and the page back in front.
    w.server.state.userBlocks.length = 0;
    w.setFocused(false);
    await screen.still();
    w.setFocused(true);
    await screen.shown((drawn) => buttons(drawn).includes("Options for Ben K."), "the member back");
    // Hand over: the one who led has no leader's row left.
    nodes = await choose(screen, "Options for Ben K.", "Hand over");
    assert.ok(has(nodes, "Hand Morning Readers to Ben K.?"));
    await screen.press("Hand over");
    await screen.shown((drawn) => textOf(drawn)[textOf(drawn).indexOf("Ben K.") + 1] === "Leader", "the new leader's mark");
    assert.deepEqual(asked(w, "hand-over"), [{ action: "hand-over", groupId: GROUP, userId: "user_b" }]);
    assert.deepEqual(await menuOf(screen, "Options for Ben K."), ["Report", "Block"]);
    assert.deepEqual(w.analyticsCalls.map(([event]) => event), ["encouragement_sent"], "one event, and none of the page's own");
    assert.deepEqual(asked(w, "requests"), [], "nobody's requests are asked for while groups anyone can find are closed");
  });

  await test("asking to join stands first for the leader: Welcome puts the person among the members, Decline tells nobody, a full group says so and keeps the request; a member sees none of it", async (w) => {
    seedGroup(w, { leader: "user_a" });
    await groupPlan(w);
    await known(w);
    w.asking = ASKERS.map((displayName, index) => ({ requestId: `a7b8c9d0-0000-4000-8000-00000000005${index}`, displayName, pictureUrl: null, createdAt: at((2 - index) * HOUR) }));
    w.rig.stack.begin("ReadingGroup", { groupId: GROUP });
    w.rig.stack.begin("GroupMembers", { groupId: GROUP });
    const screen = w.rig.stack.show();
    let nodes = await screen.shown((drawn) => textOf(drawn).includes("Asking to join"), "the requests");
    assert.deepEqual(headings(nodes), ["Members", "Asking to join", "3 members"], "first on the page");
    assert.deepEqual(buttons(nodes).filter((label) => /^(Welcome|Decline) /.test(label)), ["Welcome Dana P.", "Decline Dana P.", "Welcome Eli R.", "Decline Eli R."]);
    // A full group keeps the request, and says so.
    w.full = true;
    nodes = await screen.press("Welcome Dana P.");
    nodes = await screen.shown((drawn) => has(drawn, "This group is full."), "the line");
    assert.ok(buttons(nodes).includes("Welcome Dana P."));
    w.full = false;
    await screen.press("Welcome Dana P.");
    nodes = await screen.shown((drawn) => headings(drawn).includes("4 members"), "among the members");
    assert.ok(textOf(nodes).includes("Dana P.") && !buttons(nodes).includes("Welcome Dana P."));
    await screen.press("Decline Eli R.");
    nodes = await screen.shown((drawn) => !textOf(drawn).includes("Asking to join"), "no request left");
    assert.deepEqual(asked(w, "answer").map((body) => body.welcome), [true, true, false]);
    assert.ok(!textOf(nodes).includes("Eli R."), "declined: nowhere, and nobody is told");
    // A member's page of the same group asks for nobody's request, and shows none.
    w.rig.stack.back();
    const before = asked(w, "requests").length;
    w.server.state.readingGroups[0].leader_id = "user_b";
    w.asking = [{ requestId: "a7b8c9d0-0000-4000-8000-000000000059", displayName: ASKERS[1], pictureUrl: null, createdAt: at(HOUR) }];
    await groupsOf(w).openGroup(GROUP);
    w.rig.stack.begin("GroupMembers", { groupId: GROUP });
    const member = await openMembers(w);
    await member.shown((drawn) => textOf(drawn)[textOf(drawn).indexOf("Ben K.") + 1] === "Leader", "another leads");
    await member.still();
    assert.ok(!textOf(member.draw()).includes("Asking to join") && !textOf(member.draw()).includes("Eli R."));
    assert.equal(asked(w, "requests").length, before, "a member's page asks for nobody's request");
    assert.deepEqual(w.analyticsCalls.map(([event]) => event).filter((event) => !event.startsWith("group_request_")), []);
  }, { discoverable: true });

  await test("a tapped request to join opens the leader's group with its members over it, whatever is open: nothing, the group itself, or its members already; back from them is the group", async (w) => {
    seedGroup(w, { leader: "user_a" });
    await groupPlan(w);
    await known(w);
    const routing = w.use("@/services/notificationRouting");
    routing.startNotificationRouting();
    routing.setGroupTapLookup(async (groupId) => groupId === GROUP);
    const { stack } = w.rig;
    const both = [["ReadingGroup", { groupId: GROUP }], ["GroupMembers", { groupId: GROUP }]];
    const tap = async (key) => {
      w.rig.tap({ key, data: { kind: "group_request", groupId: GROUP } });
      await W.settle(6);
    };
    await tap("push-1");
    assert.deepEqual(stack.pages(), both, "from the tabs");
    stack.back();
    assert.deepEqual(stack.pages(), [both[0]], "back from the members: the group");
    await tap("push-2");
    assert.deepEqual(stack.pages(), both, "the group was open: its members over it, and no second group");
    await tap("push-3");
    assert.deepEqual(stack.pages(), both, "the members were open: still one page of them");
    // A page over the group: the tap goes back to the group and opens the members.
    stack.back();
    stack.navigationOf(stack.top().key).push("ReadingDay", { journeyId: JOURNEY, day: 3 });
    await tap("push-4");
    assert.deepEqual(stack.pages(), both);
    // A reply's tap still names the Discussion and its day, and another account's group opens nothing.
    w.rig.tap({ key: "push-5", data: { kind: "group_reply", groupId: GROUP, day: 2 } });
    await W.settle(6);
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: GROUP, section: "discussion", day: 2 }]]);
    w.rig.tap({ key: "push-6", data: { kind: "group_request", groupId: OTHER_GROUP } });
    await W.settle(6);
    assert.deepEqual(stack.pages(), [["ReadingGroup", { groupId: GROUP, section: "discussion", day: 2 }]]);
    routing.setGroupTapLookup(null);
  }, { discoverable: true });
}

// ================================================================== the files
async function sourceChecks() {
  await test("source: the navigator registers one members' page a group; nothing but the rule opens a running plan's page; the members' page is no tracked screen, and it logs, buzzes and sends nothing of its own", async () => {
    const navigator = read("src/navigation/RootNavigator.tsx");
    assert.ok(navigator.includes('<Stack.Screen name="GroupMembers" component={GroupMembersScreen} getId={({ params }) => params.groupId} />'));
    assert.ok(read("src/navigation/types.ts").includes('ReadingGroup: { groupId: string; section?: "today" | "discussion"; day?: number };'));
    const all = fs.readdirSync(path.join(REPO, "src"), { recursive: true }).map((file) => String(file).replaceAll("\\", "/")).filter((file) => /\.tsx?$/.test(file));
    const using = (pattern) => all.filter((file) => pattern.test(read(`src/${file}`))).sort();
    // The plan's own page is opened by the rule, by a plan that was just started alone or is finished, and by a short plan's pages.
    assert.deepEqual(using(/(navigate|replace|push)\("ReadingPlan"/), [
      "hooks/useReadingPlans.ts",
      "screens/plans/PlansScreen.tsx",
      "screens/reading/ReadingPlanPreviewScreen.tsx",
      "screens/reading/ReadingPlanStartScreen.tsx",
    ]);
    const plans = read("src/screens/plans/PlansScreen.tsx");
    assert.equal(plans.split('navigate("ReadingPlan"').length - 1, 1, "My plans opens a plan by the rule; Completed's rows alone open the page");
    assert.ok(plans.indexOf('navigate("ReadingPlan"') > plans.indexOf("function Completed("));
    assert.equal(read("src/screens/reading/ReadingPlanStartScreen.tsx").split('"ReadingPlan"').length - 1, 1, "the wizard: the plan it just started, alone");
    assert.deepEqual(using(/navigate\("GroupMembers"/), ["screens/reading/ReadingGroupScreen.tsx", "services/notificationRouting.ts"], "the group's menu and a tapped request open the members' page, and nothing else");
    const policy = read("src/services/analyticsPolicy.ts");
    assert.ok(!policy.includes('"GroupMembers"'), "not a tracked screen");
    const members = read("src/screens/reading/GroupMembersScreen.tsx");
    assert.doesNotMatch(members, /console\.|track\(|haptics|AsyncStorage/);
    const group = read("src/screens/reading/ReadingGroupScreen.tsx");
    assert.doesNotMatch(group, /setSegment\("members"\)|EncourageSheet|answerJoinRequest|words\.facts\./, "nothing of the members' part is left on the group's page");
    assert.ok(group.includes('type Segment = "today" | "discussion";'), "two parts");
    assert.ok(group.includes('useState<Segment>(route.params.section ?? "today")'), "Today first");
  });

  await test("the words: the two new lines say who asks to join, with no long dash, and the rest is words the owner approved before", async () => {
    const { copy } = require("../profile-sync/loader.cjs").makeEnv().use("@/constants/copy");
    assert.deepEqual([copy.groups.group.membersAsking(1), copy.groups.group.membersAsking(3)], ["Members · 1 asking to join", "Members · 3 asking to join"]);
    assert.deepEqual([copy.groups.a11y.groupMenuAsking(1), copy.groups.a11y.groupMenuAsking(3)], ["Group options, 1 person is asking to join", "Group options, 3 people are asking to join"]);
    const menu = require("../profile-sync/loader.cjs").makeEnv().use("@/utils/groupMenu").GROUP_MENU;
    assert.deepEqual([menu.members.label, menu.stopPlan.label, menu.stopPlan.destructive], ["Members", "Stop this plan", true]);
    assert.deepEqual([menu.reminder.label, menu.reminder.destructive, copy.groups.group.remindAt("7:00 AM")], [copy.reading.wizard.remind, false, `${copy.reading.wizard.remind} · 7:00 AM`]);
  });
}

(async () => {
  await wayChecks();
  await asideChecks();
  await todayChecks();
  await menuChecks();
  await memberChecks();
  await sourceChecks();
  finished = true;
  console.log(`the group as its plan's page: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) {
    console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
    process.exit(1);
  }
})().catch((error) => {
  finished = true;
  console.log("THE RUN CRASHED", error);
  process.exit(1);
});
