// The prompt 55 checks on the phone's side: friends. They run the app's real TypeScript in Node on the journal-data world and draw the
// real screens into a plain tree (bible-marks/screens.cjs), pressing their own buttons: the Plans tab's chips, the Friends view,
// the name, an invitation's link and code, a request and its two answers, the people from the person's groups, and the ways to end it.
// The friends function answers here as the real one does (supabase/functions/friends), on a small model of its four tables; what the
// screening decides, the limits, the locks and what reports lead to are proven by the function's Deno tests and rls_selftest.sql.
// Every check ends by asserting which events were sent (none, unless it says so), that nothing refused was sent, that nothing buzzed,
// and that neither the development log nor the phone's own storage holds a name, a code, a link or an id.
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
const vm = require("node:vm");
const W = require("../journal-data/world.cjs");
const {
  allowAi,
  asks,
  at,
  befriend,
  buttons,
  chipsOf,
  choose,
  comeBack,
  confirm,
  DAY,
  deferred,
  fieldOf,
  friendAdded,
  GROUP,
  GROUP_NAME,
  has,
  hasPrimary,
  HEAVY,
  inside,
  labelsOf,
  menuOf,
  MINUTE,
  LINK_CODES,
  NEW_CODES,
  notices,
  only,
  openPlans,
  openFriends,
  openInvite,
  openScreen,
  openSetup,
  PEOPLE,
  PICTURE,
  primary,
  read,
  REFUSED,
  REPO,
  repository,
  rows,
  SECOND_GROUP,
  SECOND_NAME,
  seedGroup,
  seedPerson,
  setOnline,
  settled,
  sheets,
  stamped,
  store,
  tapPrimary,
  test,
  textOf,
  type,
  words,
  runSuite,
} = require("./world.cjs");

// A screen's PrimaryButtons in their order, each with its tone, and the sheet's frame where a screen draws its card itself.
const primaries = (nodes) => nodes.filter((node) => node.type === "PrimaryButton").map((node) => [node.props.label, node.props.tone ?? "default"]);
const frames = (nodes) => nodes.filter((node) => node.type === "SheetFrame");

// ================================================================== the chips
// What stands over the Plans tab while Friends is closed.
const WITHOUT = ["My plans, chosen", "Find plans", "Completed"];
async function chipChecks() {
  await test("chips: no “Friends” before the server's first answer, nor while it says Friends is closed; then it stands last, over the plans as they were; the server is asked once a day, never offline", async (w) => {
    w.f.enabled = false;
    w.f.hold.status = deferred();
    const screen = await openPlans(w);
    assert.deepEqual(chipsOf(screen.draw()), WITHOUT, "nothing until the server has answered");
    const shown = labelsOf(screen.draw());
    w.f.hold.status.resolve();
    await settled(screen);
    assert.deepEqual(labelsOf(screen.draw()), shown, "the tab as it was");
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
    assert.deepEqual(chipsOf(nodes), [...WITHOUT, "Friends"]);
    for (const label of shown) assert.ok(labelsOf(nodes).includes(label), `"${label}" stays`);
    assert.deepEqual(w.f.sent("home"), [], "someone who is not in Friends has nothing read for the count");
    screen.close();
  });

  await test("chips: “Friends” takes the plans' place, and they come back with “My plans”; when the server closes Friends its chip goes and My plans is there again", async (w) => {
    const screen = await openPlans(w);
    const invites = (nodes) => has(nodes, words(w).reading.home.inviteTitle);
    assert.ok(invites(screen.draw()));
    let nodes = await screen.press("Friends");
    assert.deepEqual([invites(nodes), has(nodes, words(w).friends.start.title)], [false, true]);
    assert.deepEqual(chipsOf(nodes), ["My plans", "Find plans", "Completed", "Friends, chosen"]);
    nodes = await screen.press("My plans");
    assert.deepEqual([invites(nodes), has(nodes, words(w).friends.start.title)], [true, false]);
    await screen.press("Friends");
    w.f.enabled = false;
    await repository(w).refreshFriends(true);
    nodes = await settled(screen);
    assert.deepEqual([chipsOf(nodes), invites(nodes)], [WITHOUT, true]);
    screen.close();
  });

  await test("chips: how many people wait stands on the chip and is said with it (one, two), and is gone at none; for someone in Friends it is read whichever chip shows, at most once a minute, also when the app comes back to the front with the tab open", async (w) => {
    seedPerson(w, "user_a");
    asks(w, "user_b");
    asks(w, "user_c");
    const screen = await openPlans(w);
    let nodes = screen.draw();
    assert.equal(w.f.sent("home").length, 1, "read on “My plans” too");
    const chip = only(nodes, "Friends, 2 people are waiting for your answer");
    assert.deepEqual(textOf(inside(nodes, chip)), ["Friends 2"]);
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
    assert.deepEqual(w.rig.shared, ["Let’s pray and read the Bible together on GraceHush: https://gracehush.com/friend/RNKKKKK3 Or type this code in the app: RNKKKKK3. It works once."]);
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

  // 2026-12-30: the check takes some seconds, and nobody is held on a page for it.
  await test("a heavy name whose page was left before the answer: its private sheet is asked for once, over whatever screen is in front, for every place a name is typed (Friends' setup and invitation, a group being made, a group's invitation, a found group), with that place's own words, and nothing else follows; with the page in front the sheet is its own", async (w) => {
    const { friends, groups } = words(w);
    const { useLeftAnswerStore } = w.use("@/store/leftAnswerStore");
    const kept = () => useLeftAnswerStore.getState().heavy;
    const planId = "traditional-order-6-month";
    w.use("@/store/groupStore").useGroupStore.getState().setStatus(true, W.clock.now, true);
    w.navigator.names = ["MainTabs", "HeavyMoment"];
    let held = deferred();
    w.server.state.functions["reading-group"] = {
      shift: () => async ({ body }) => {
        if (body.action === "status") return W.json(200, { enabled: true, discoverable: true });
        const joinRule = body.code === undefined ? "request" : "invite";
        if (body.action === "preview") return W.json(200, { name: GROUP_NAME, planId, members: 3, groupId: null, leaderName: "Ben K.", description: null, joinRule, request: null });
        assert.ok(["create", "join", "ask"].includes(body.action), body.action);
        await held.promise;
        return W.json(200, { heavy: true, helpKind: "crisis" });
      },
    };
    const page = (name, params) => () => openScreen(w, w.use(`@/screens/reading/${name}`)[name], { route: { params } });
    const places = [
      ["Friends' setup", () => openSetup(w), friends.setup.start, friends.heavy],
      ["a friend's invitation", () => openInvite(w, PEOPLE.user_b.code), "Add Ben Kindly as a friend", friends.heavy],
      ["a group being made", page("ReadingGroupCreateScreen", { planId, startsOn: "2026-12-24" }), groups.create.create, groups.heavy.line],
      ["a group's invitation", page("ReadingGroupJoinScreen", { code: "K7M2P9QX" }), groups.join.joinGroup, groups.heavy.line],
      ["a found group", page("ReadingGroupJoinScreen", { groupId: GROUP }), groups.find.ask, groups.heavy.line],
    ];
    for (const [place, open, button, line] of places) {
      seedPerson(w, "user_b");
      for (const leaves of [true, false]) {
        held = w.f.hold["set-profile"] = deferred();
        const screen = await open();
        await settled(screen);
        await type(screen, HEAVY);
        await tapPrimary(screen, button);
        w.rig.navigation.isFocused = () => !leaves;
        if (leaves) screen.close();
        assert.deepEqual([w.navigator.went, kept()], [[], null], `${place}: nothing before the answer`);
        held.resolve();
        await W.settle(60);
        if (leaves) {
          assert.deepEqual(w.navigator.went.splice(0), [["HeavyMoment"]], `${place}: over whatever is in front, once`);
          assert.deepEqual(kept(), { helpKind: "crisis", line, words: HEAVY, post: null }, place);
          useLeftAnswerStore.getState().setHeavy(null);
        } else {
          const nodes = await settled(screen);
          assert.deepEqual(nodes.filter((node) => node.type === "HelpLine").map((node) => node.props.kind), ["crisis"], `${place}: its own sheet`);
          assert.deepEqual([has(nodes, line), notices(nodes), w.navigator.went, kept()], [true, [], [], null], place);
          screen.close();
        }
        assert.deepEqual([w.rig.navigated, store(w).joined, w.f.profiles.user_a, w.f.sent("ask")], [[], false, undefined, []], `${place}: nothing else`);
      }
    }
    assert.match(
      read("src/navigation/RootNavigator.tsx"),
      /<Stack\.Screen name="HeavyMoment" component=\{HeavyMomentScreen\} options=\{cardOptions\} layout=\{modalLayout\} \/>/,
      "a card over the screen, as an invitation is",
    );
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
    await screen.press("My plans");
    await screen.press("Friends");
    await settled(screen);
    assert.equal(w.f.sent("refresh-picture").length, 1, "it is the same now");
    screen.close();
  });
}

// ================================================================== links and codes
async function linkChecks() {
  await test("a link: its code waits in memory until the signed-in screens are up, then opens the invitation once; a second code opens another screen; the website's button brings a code too; a group's link still opens Join, and any other address does nothing", async (w) => {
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
      `other://friend/${PEOPLE.user_c.code}`,
      "gracehush://friend/",
      "gracehush://",
    ]) {
      listeners[0]({ url });
    }
    assert.deepEqual(routes.went.splice(0), [["FriendInvite", { code: PEOPLE.user_c.code }], ["ReadingGroupJoin", { code: "K7M2P9QX" }]]);
    for (const url of [`gracehush://friend/${PEOPLE.user_b.code}`, "gracehush://join/K7M2P9QX"]) listeners[0]({ url });
    assert.deepEqual(routes.went, [["FriendInvite", { code: PEOPLE.user_b.code }], ["ReadingGroupJoin", { code: "K7M2P9QX" }]]);
    const navigator = read("src/navigation/RootNavigator.tsx");
    assert.match(navigator, /name="FriendInvite"\s+component=\{FriendInviteScreen\}\s+getId=\{\(\{ params \}\) => params\?\.code\}/);
  });

  await test("the website's two pages for a link: the App Store's button first, and the one that opens the app after it, for someone who has it", async () => {
    const site = read("docs/site/build.cjs");
    for (const name of ["JOIN_PAGE", "FRIEND_PAGE"]) {
      const page = vm.runInNewContext(new RegExp(`const ${name} = (\`[^\`]+\`);`).exec(site)[1]);
      const parts = page.split("\n").filter((line) => /^(## |[A-Z_]+$)/.test(line));
      assert.deepEqual(parts, ["GET_THE_APP", "## If you already have the app", "OPEN_THE_APP"], name);
    }
  });

  await test("the website's page for a link: its button opens the app with the page's own code, in an address the app reads, and the code is shown; an address without one leaves the button opening the app alone", async (w) => {
    const { friendCodeFromUrl, inviteCodeFromUrl } = w.use("@/utils/groupCode");
    const { FRIEND_INVITE_APP_URL, GROUP_INVITE_APP_URL } = w.use("@/constants/app");
    const scheme = `${JSON.parse(read("app.json")).expo.scheme}://`;
    assert.deepEqual([GROUP_INVITE_APP_URL, FRIEND_INVITE_APP_URL], [`${scheme}join/`, `${scheme}friend/`]);
    const script = vm.runInNewContext(/const INVITE_SCRIPT = (`[^`]+`);/.exec(read("docs/site/build.cjs"))[1]);
    const open = (pathname) => {
      const page = { href: scheme, code: { textContent: "" }, shown: { hidden: true } };
      const button = { getAttribute: () => page.href, setAttribute: (_, href) => (page.href = href) };
      const getElementById = (id) => ({ open: button, code: page.code, shown: page.shown })[id];
      vm.runInNewContext(script, { document: { getElementById }, location: { pathname } });
      return page;
    };
    const code = PEOPLE.user_c.code;
    for (const pathname of [`/friend/${code}`, `/friend/${code.toLowerCase()}/`]) {
      const page = open(pathname);
      assert.deepEqual([friendCodeFromUrl(page.href), inviteCodeFromUrl(page.href)], [code, null], pathname);
      assert.deepEqual([page.code.textContent, page.shown.hidden], [code, false], pathname);
    }
    const group = open("/join/K7M2P9QX");
    assert.deepEqual([inviteCodeFromUrl(group.href), friendCodeFromUrl(group.href)], ["K7M2P9QX", null]);
    for (const pathname of ["/friend/", "/friend/SHORT", "/friend/K7M2P9Q0", `/friend/${code}/more`, `/friend/${code}%22`, `/other/${code}`]) {
      const page = open(pathname);
      assert.deepEqual([page.href, page.code.textContent, page.shown.hidden], [scheme, "", true], pathname);
    }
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
    assert.deepEqual([has(own.draw(), add.own), primaries(own.draw())], [true, [[words(w).common.close, "ghost"]]], "nothing to take: only the way out");
    own.close();
  });

  // ---- a link of its own, accepted once (2026-12-31)
  await test("Share my link: a link of its own each time; one the share sheet was closed on is offered again; too many in a day, and no connection, say so and share nothing", async (w) => {
    const { invite } = words(w).friends;
    seedPerson(w, "user_a");
    const view = await openFriends(w);
    const codes = () => w.rig.shared.map((message) => /friend\/(\w+) /.exec(message)[1]);
    w.rig.shareClosed = true;
    await tapPrimary(view, invite.share);
    w.rig.shareClosed = false;
    await tapPrimary(view, invite.share);
    await tapPrimary(view, invite.share);
    assert.deepEqual([codes(), w.f.sent("invite-link").length], [[LINK_CODES[0], LINK_CODES[0], LINK_CODES[1]], 2]);
    w.f.limited = true;
    const nodes = await tapPrimary(view, invite.share);
    assert.deepEqual([notices(nodes), w.rig.shared.length], [[invite.limit], 3]);
    view.close();
  });

  await test("a link: “Accept Ben Kindly as a friend” makes the two friends at once, with nobody left to answer; opened again it says so; for anyone after the first it is not valid anymore", async (w) => {
    const { add, invite } = words(w).friends;
    seedPerson(w, "user_a");
    seedPerson(w, "user_b");
    w.f.links = [{ code: LINK_CODES[0], from: "user_b" }];
    const screen = await openInvite(w, LINK_CODES[0]);
    let nodes = screen.draw();
    assert.deepEqual(primaries(nodes)[0], ["Accept Ben Kindly as a friend", "default"]);
    assert.ok(!hasPrimary(nodes, add.add(PEOPLE.user_b.friend)));
    assert.deepEqual(w.f.pairs, [], "opening it makes nobody friends");
    nodes = await tapPrimary(screen, add.accept(PEOPLE.user_b.friend));
    assert.deepEqual([has(nodes, add.friends(PEOPLE.user_b.friend)), w.f.requests], [true, []]);
    assert.deepEqual(w.f.pairs.map(({ from, to }) => [from, to]), [["user_b", "user_a"]]);
    screen.close();
    const again = await openInvite(w, LINK_CODES[0]);
    assert.ok(has(again.draw(), add.friends(PEOPLE.user_b.friend)));
    again.close();
    w.f.links = [{ code: LINK_CODES[1], from: "user_c", used: "user_b" }];
    seedPerson(w, "user_c");
    const late = await openInvite(w, LINK_CODES[1]);
    assert.ok(has(late.draw(), add.invalid));
    late.close();
    // The same code typed in, as the message offers for a phone that got the app after it.
    w.f.links = [{ code: LINK_CODES[2], from: "user_c" }];
    const typed = await openInvite(w);
    await type(typed, LINK_CODES[2].toLowerCase());
    nodes = await tapPrimary(typed, add.find);
    nodes = await tapPrimary(typed, add.accept(PEOPLE.user_c.friend));
    assert.ok(has(nodes, add.friends(PEOPLE.user_c.friend)));
    typed.close();
    assert.ok(invite.message("L", "C").includes("L "), "the link stands alone in the message");
    w.events = [friendAdded, friendAdded];
  });

  // ---- an invitation's card (2026-12-30)
  await test("a link's invitation is a card over the screen the person was on: whose it is, its one button and Not now; the veil and Not now close it; once asked, Close stands alone; a code typed in is the screen it was, with its back button", async (w) => {
    const c = words(w);
    const ben = PEOPLE.user_b.friend;
    seedPerson(w, "user_a");
    seedPerson(w, "user_b", { picture: PICTURE });
    const screen = await openInvite(w, PEOPLE.user_b.code);
    let nodes = screen.draw();
    assert.equal(frames(nodes).length, 1, "the card");
    assert.ok(!buttons(nodes).includes(c.reading.a11y.back), "no back button on a card");
    assert.deepEqual([has(nodes, c.friends.add.title), has(nodes, ben)], [true, true]);
    assert.equal(nodes.find((node) => node.type === "MemberAvatar").props.pictureUrl, PICTURE);
    assert.deepEqual(primaries(nodes), [[c.friends.add.add(ben), "default"], [c.common.notNow, "ghost"]]);
    assert.equal(nodes.find((node) => node.props?.accessibilityViewIsModal === true)?.type, "View", "a screen reader stays on the card");
    await tapPrimary(screen, c.common.notNow);
    frames(screen.draw())[0].props.onClose();
    nodes.find((node) => node.props?.accessibilityViewIsModal === true).props.onAccessibilityEscape();
    assert.deepEqual(w.rig.navigated, [["back"], ["back"], ["back"]], "the quiet button, the veil and the two-finger scrub");
    assert.deepEqual(w.f.sent("ask"), [], "closing asks nobody");
    nodes = await tapPrimary(screen, c.friends.add.add(ben));
    assert.deepEqual([has(nodes, c.friends.add.asked(ben)), primaries(nodes)], [true, [[c.common.close, "ghost"]]]);
    screen.close();
    const typed = await openInvite(w);
    nodes = typed.draw();
    assert.deepEqual([frames(nodes).length, buttons(nodes).includes(c.reading.a11y.back)], [0, true], "a typed code keeps its screen");
    await type(typed, PEOPLE.user_b.code);
    nodes = await tapPrimary(typed, c.friends.add.find);
    assert.deepEqual([frames(nodes).length, has(nodes, c.friends.add.asked(ben))], [0, true]);
    typed.close();
  });

  await test("a card, for someone who is not in Friends yet: the name and the rules are on it; with the AI permission not given, the question comes over the card and nothing is sent before Allow; an invitation nobody has offers only Close", async (w) => {
    const c = words(w);
    seedPerson(w, "user_b");
    allowAi(w, false);
    const screen = await openInvite(w, PEOPLE.user_b.code);
    let nodes = screen.draw();
    assert.deepEqual([frames(nodes).length, fieldOf(nodes).props.value, has(nodes, c.friends.setup.rules)], [1, "Ada L.", true]);
    nodes = await tapPrimary(screen, c.friends.add.add(PEOPLE.user_b.friend));
    assert.deepEqual([sheets(nodes).map((node) => node.type), w.f.sent("set-profile"), w.f.sent("ask")], [["AiPermissionSheet"], [], []]);
    const question = nodes.find((node) => node.type === "AiPermissionSheet");
    const card = nodes.find((node) => node.props?.accessibilityViewIsModal === true);
    assert.ok(inside(nodes, card).includes(question), "the question is drawn inside the card's screen, over it");
    question.props.onAllow();
    nodes = await settled(screen);
    assert.deepEqual([w.f.sent("set-profile").length, w.f.sent("ask").length, has(nodes, c.friends.add.asked(PEOPLE.user_b.friend))], [1, 1, true]);
    screen.close();
    const nobody = await openInvite(w, "ZZZZZZZ2");
    nodes = nobody.draw();
    assert.deepEqual([has(nodes, c.friends.add.invalid), primaries(nodes)], [true, [[c.common.close, "ghost"]]]);
    nobody.close();
  });

  await test("a group's invitation, opened by a link, is a card too: the group by its plan's picture, its name and its members, what joining shares, the name, the rules, Join the group and Not now; a refusal says its line on the card; an invitation no longer valid offers only Close; a typed code keeps its screen", async (w) => {
    const c = words(w);
    const CODE = "K7M2P9QX";
    w.use("@/store/groupStore").useGroupStore.getState().setStatus(true, W.clock.now, false);
    const asked = [];
    const group = { name: GROUP_NAME, planId: "traditional-order-6-month", members: 3, groupId: null, leaderName: null, description: null, joinRule: "invite", request: null };
    let preview = () => W.json(200, group);
    w.server.state.functions["reading-group"] = {
      shift: () => async (call) => {
        asked.push(call.body);
        if (call.body.action === "preview") return preview();
        return call.body.action === "join" ? W.fnError(409, "GROUP_FULL") : W.json(200, { enabled: true, discoverable: false });
      },
    };
    const { ReadingGroupJoinScreen } = w.use("@/screens/reading/ReadingGroupJoinScreen");
    const open = async (params) => {
      const screen = openScreen(w, ReadingGroupJoinScreen, { route: { params } });
      await settled(screen);
      return screen;
    };
    const screen = await open({ code: CODE });
    let nodes = screen.draw();
    assert.deepEqual([frames(nodes).length, buttons(nodes).includes(c.reading.a11y.back)], [1, false], "the card, with no back button");
    assert.deepEqual(asked.filter(({ action }) => action === "preview"), [{ action: "preview", code: CODE }]);
    assert.equal(nodes.filter((node) => node.type === "ReadingPicture").length, 1, "the plan's picture");
    assert.deepEqual([has(nodes, c.groups.join.title), has(nodes, GROUP_NAME), textOf(nodes).some((line) => line.startsWith("3 members"))], [true, true, true]);
    assert.deepEqual([has(nodes, c.groups.join.sharing), fieldOf(nodes).props.value, has(nodes, c.groups.rules.line)], [true, "Ada L.", true]);
    assert.deepEqual(primaries(nodes), [[c.groups.join.joinGroup, "default"], [c.common.notNow, "ghost"]]);
    nodes = await tapPrimary(screen, c.groups.join.joinGroup);
    assert.deepEqual(asked.at(-1), { action: "join", code: CODE, displayName: "Ada L.", today: "2026-12-24" });
    assert.deepEqual([notices(nodes), frames(nodes).length, hasPrimary(nodes, c.groups.join.joinGroup)], [[c.groups.join.full], 1, true], "the line is on the card, and the button stays");
    await tapPrimary(screen, c.common.notNow);
    frames(screen.draw())[0].props.onClose();
    assert.deepEqual(w.rig.navigated, [["back"], ["back"]]);
    screen.close();
    preview = () => W.fnError(404, "INVITE_INVALID");
    const gone = await open({ code: CODE });
    nodes = gone.draw();
    assert.deepEqual([has(nodes, c.groups.join.invalid), primaries(nodes)], [true, [[c.common.close, "ghost"]]]);
    gone.close();
    const malformed = await open({ code: "nope" });
    assert.deepEqual([has(malformed.draw(), c.groups.join.invalid), primaries(malformed.draw())], [true, [[c.common.close, "ghost"]]], "a link's code that cannot be one");
    malformed.close();
    preview = () => W.json(200, group);
    const typed = await open(undefined);
    nodes = typed.draw();
    assert.deepEqual([frames(nodes).length, buttons(nodes).includes(c.reading.a11y.back)], [0, true]);
    await type(typed, CODE);
    nodes = await tapPrimary(typed, c.groups.join.find);
    assert.deepEqual([frames(nodes).length, has(nodes, GROUP_NAME), nodes.some((node) => node.type === "ReadingPicture")], [0, true, false], "a typed code's preview is the screen it was");
    assert.equal(has(nodes, c.groups.join.ownPlan), false, "nothing about a plan of their own to someone who follows none");
    typed.close();
  });

  await test("landing in a group: only from the screen in front; an answer that comes once the person has left the invitation takes no screen away and opens nothing; the navigator shows an invitation with a code as a card and leaves the others pushed", async (w) => {
    w.use("@react-navigation/native").CommonActions = { reset: (state) => ({ type: "RESET", payload: state }) };
    const { replaceWithGroup } = w.use("@/screens/reading/ReadingGroupCreateScreen");
    const state = { index: 1, routes: [{ key: "tabs", name: "MainTabs" }, { key: "card", name: "ReadingGroupJoin", params: { code: "K7M2P9QX" } }] };
    const actions = [];
    const navigation = (focused) => ({ isFocused: () => focused, dispatch: (thunk) => void actions.push(thunk(state)) });
    replaceWithGroup(navigation(false), GROUP);
    assert.deepEqual(actions, [], "the person left: nothing moves");
    replaceWithGroup(navigation(true), GROUP);
    assert.deepEqual(actions.map(({ type, payload }) => [type, payload.index, payload.routes.map((route) => [route.name, route.params?.groupId])]), [["RESET", 1, [["MainTabs", undefined], ["ReadingGroup", GROUP]]]]);
    const navigator = read("src/navigation/RootNavigator.tsx");
    assert.match(navigator, /const cardOptions: NativeStackNavigationOptions = \{\s+presentation: "transparentModal",\s+animation: "slide_from_bottom",\s+contentStyle: \{ backgroundColor: "transparent" \},\s+\};/);
    assert.match(navigator, /route\.params\?\.code === undefined \? \{\} : cardOptions;/);
    assert.match(navigator, /route\.params\?\.code === undefined \? children : <SafeAreaProvider>\{children\}<\/SafeAreaProvider>;/);
    for (const name of ["FriendInvite", "ReadingGroupJoin"]) {
      assert.match(navigator, new RegExp(`name="${name}"\\s+component=\\{\\w+\\}\\s+getId=\\{[^\\n]+\\}\\s+options=\\{invitationOptions\\}\\s+layout=\\{invitationLayout\\}`), name);
    }
    assert.equal(navigator.split("invitationOptions}").length - 1, 2, "no other route is a card");
  });

  await test("a link that brings nobody: a code nobody has, a block either way and a barred person say the same words and offer nothing but the way out; Friends closed and the person barred have their own; offline and a failure can be tried again", async (w) => {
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
    // A link's invitation is a card (2026-12-30): its one way out stands under whatever it says.
    const { close } = words(w).common;
    for (const code of ["ZZZZZZZ2", PEOPLE.user_b.code, PEOPLE.user_c.code, PEOPLE.user_d.code]) {
      assert.deepEqual(await drawn(code), [[add.invalid], [close]], code);
    }
    w.f.barred.add("user_a");
    assert.deepEqual(await drawn(PEOPLE.user_b.code), [[errors.barred("support@nouvrix.com")], [close]]);
    w.f.enabled = false;
    assert.deepEqual(await drawn(PEOPLE.user_b.code), [[errors.closed], [close]]);
    setOnline(w, false);
    assert.deepEqual(await drawn(PEOPLE.user_b.code), [[words(w).groups.post.actionOffline], ["Try again", close]]);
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
    assert.ok(has(nodes, list.title) && chipsOf(nodes).includes("Friends, chosen"), "and nobody waits");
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
    assert.ok(chipsOf(nodes).includes("Friends, chosen"), "nobody waits");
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
    const insets = nodes.filter((node) => node.type === "View" && /\blist-row\b/.test(node.props?.className ?? "")).map((node) => node.props.className.split(" ").filter((name) => /^p[lrx]-/.test(name)).join(" "));
    assert.deepEqual(insets, ["pl-4 pr-2", "pl-4 pr-2"], "a name starts where the line between the rows does, and Unblock ends where it ends");
    assert.deepEqual(nodes.filter((node) => node.type === "View" && /\bdivider\b/.test(node.props?.className ?? "")).map((node) => node.props.className), ["divider mx-4"]);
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
    // The same from a member's own menu, on the group's members' page (2026-12-31).
    const members = read("src/screens/reading/GroupMembersScreen.tsx");
    assert.match(members, /ask\(\{ kind: "block", member, friend: mayBeFriend\(member\.userId\) \}\)/);
    assert.match(members, /body: confirm\.friend \? copy\.friends\.confirm\.blockBody : words\.block\.body/);
    assert.match(members, /if \(asked\.kind === "block"\) personBlocked\(asked\.member\.userId\);/);
    w.f.pairs = w.f.pairs.filter((row) => row.from !== "user_b");
  });
}

// ================================================================== the person's own options
async function optionChecks() {
  await test("options: a new code asks first and is shown at once, and ends the links nobody has accepted; notifications turn off and on by the same row, and turned on they ask a phone that never answered", async (w) => {
    const { list, confirm: asked, invite, notify } = words(w).friends;
    seedPerson(w, "user_a");
    const screen = await openFriends(w);
    assert.deepEqual(await menuOf(screen, list.options), [list.changeName, list.newLink, list.notificationsOff, list.leave]);
    await tapPrimary(screen, invite.share);
    let nodes = await choose(screen, list.options, list.newLink);
    assert.ok(has(nodes, asked.newLinkTitle));
    w.f.hold.home = deferred();
    nodes = await confirm(screen, list.newLink);
    assert.ok(has(nodes, invite.code(NEW_CODES[0])));
    w.f.hold.home.resolve();
    await tapPrimary(screen, invite.share);
    assert.deepEqual(w.f.links.map((link) => link.code), [LINK_CODES[1]], "the link sent before has ended");
    assert.ok(!w.rig.shared.join().includes(PEOPLE.user_a.code) && !w.rig.shared.join().includes(NEW_CODES[0]), "never the person's own code");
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
    assert.ok(has(nodes, start.title) && chipsOf(nodes).includes("Friends, chosen"), "and nobody waits any more");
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

  await test("sign-out: who the friends are, the count, a waiting link and the two flags go; an answer still on its way is laid nowhere, and the next account asks for itself at once", async (w) => {
    const r = repository(w);
    seedPerson(w, "user_a");
    befriend(w, "user_b");
    asks(w, "user_c");
    await r.refreshFriendStatus(true);
    await r.refreshFriends(true);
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
    const { enabled, joined, checkedAt, waiting, pendingCode, askNotifications } = store(w);
    assert.deepEqual([enabled, joined, checkedAt, waiting, pendingCode, askNotifications], [null, false, null, 0, null, false]);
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
    assert.match(read("src/services/account.ts"), /forgetGroupMemory\(\);\n(?:\s+\/\/[^\n]*\n)+\s+forgetPrayerMemory\(\);\n\s+forgetFriendMemory\(\);/);
  });

  await test("a session's start asks the status once, whatever was asked before, and hands the taps their read; both go when it ends", async () => {
    const bridge = read("src/components/SupabaseAuthBridge.tsx");
    const start = bridge.indexOf("const stopPushRegistration = startPushRegistration();");
    assert.ok(start > 0 && bridge.indexOf("void refreshFriendStatus(true);") > start, "after the push registration has begun");
    assert.match(bridge, /setFriendTapRefresh\(\(\) => refreshFriends\(true\)\);/, "and the tap knows when it has answered (prompt 57)");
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
    // Prompt 56: how long friends see a prayer request is told to the person who asks, and is the server's all the same.
    const { days, ...prayer } = friends.prayer;
    assert.equal(days, "Your friends see this for 30 days, or until you remove it.");
    // Prompt 57: and so is how long they see what the person shares.
    const { verseBody, planBody, ...feed } = friends.feed;
    for (const said of [verseBody(false), verseBody(true), planBody]) assert.match(said, /for 30 days,? or until you share three more things\.$/);
    const all = JSON.stringify({ ...friends, prayer, feed }, (_, value) => (typeof value === "function" ? value("x", "y") : value));
    assert.doesNotMatch(all, /\b(150|20|30)\b/, "a limit is the server's");
    assert.doesNotMatch(all, /'|"[^"]*\\"/, "typographic marks");
    const same = groups.rules.line.slice(groups.rules.line.indexOf("you agree"));
    assert.ok(friends.setup.rules.endsWith(same), "the same rules");
    assert.match(friends.report.line("Ana"), /^Reporting Ana also ends your friendship and blocks them\. They won’t be told\.$/);
  });
}

runSuite("friends", [chipChecks, nameChecks, linkChecks, requestChecks, peopleChecks, endChecks, optionChecks, dataChecks, fileChecks]);
