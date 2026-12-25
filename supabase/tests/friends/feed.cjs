// The prompt 57 checks on the phone's side: what friends share, and the bell. The real screens on the bench of the Friends suite
// (world.cjs): the bar under a chosen verse and the question before it is shared, a finished plan's way to share, the cards of "What friends
// shared" with their hearts, "From your friends", and the part of the view each tap leads to.
//
//   node --no-warnings supabase/tests/friends/feed.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO, ONLY, FAILFAST and TIMINGS as in app.cjs.
//
// The taps on the five notifications are in ../notifications/run.cjs, the bar's row of cells in ../bible-marks/app.cjs, the finish card in
// ../reading-plans/finish.cjs, and what of an event is kept in ../analytics/run.cjs.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const {
  befriend,
  buttons,
  choose,
  comeBack,
  confirm,
  DAY,
  deferred,
  has,
  inside,
  labelsOf,
  menuOf,
  MINUTE,
  notices,
  only,
  openBible,
  openFriends,
  openScreen,
  read,
  REPO,
  repository,
  runSuite,
  seedPerson,
  setOnline,
  settled,
  stamped,
  store,
  test,
  textOf,
  versesOf,
  words,
} = require("./world.cjs");

const HOUR = 60 * MINUTE;
const text = (w) => words(w).friends.feed;
const sharedVerse = ["friend_share_sent", { kind: "verse" }];
const sharedPlan = ["friend_share_sent", { kind: "plan" }];
const hearted = ["friend_reaction_sent", {}];
const place = (book, chapter, first, last = first) => ({ book, chapter, first, last });
const JOHN = place("JHN", 3, 16);

// ------------------------------------------------------------------ the Bible of the checks: a verse's words name its place
const wordsOf = (translation, book, chapter, verse) => `Words of ${translation} ${book} ${chapter} verse ${verse}.`;
const withBible = (w) => {
  w.server.state.bibleBlocks = (chapter, translation = "BSB", book = "JHN") =>
    Array.from({ length: 50 }, (_, index) => index + 1)
      // One verse the Berean Standard Bible leaves out, as the real one does.
      .filter((verse) => !(book === "JHN" && chapter === 5 && verse === 4 && translation === "BSB"))
      .map((number) => ({ type: "verse", number, text: wordsOf(translation, book, chapter, number), poetic: false }));
};
// The chapters asked for, but for the one of the verse of the day, which the tab's other side reads.
const chaptersAsked = (w) =>
  w.server.state.functionCalls
    .filter((call) => call.name === "read-bible")
    .map(({ body }) => `${body.translation} ${body.bookId} ${body.chapter}`)
    .filter((one) => !one.endsWith("LUK 2"));
const chooseTranslation = (w, bibleTranslation) =>
  w.use("@/store/profilePrefsStore").useProfilePrefsStore.getState().saveSnapshot("user_a", {
    createdAt: "2026-10-01T12:00:00.000Z",
    subscriptionTier: "free",
    syncedAt: "2026-10-01T12:00:00.000Z",
    affirmationsEnabled: true,
    ambientSound: "off",
    ambientVolume: 0.5,
    bibleTranslation,
  });

// The person in Friends with two friends, Ben and Cal, who had asked them.
function friendsOfAda(w) {
  withBible(w);
  seedPerson(w, "user_a");
  befriend(w, "user_b", 40 * DAY);
  befriend(w, "user_c", 40 * DAY);
}
const share = (w, by, fields = {}) => {
  const row = { id: `5e00000${w.f.shares.length + 1}-0000-4000-8000-000000000057`, by, at: stamped(2 * HOUR), hearts: [], ...("planId" in fields ? {} : { verse: JOHN }), ...fields };
  w.f.shares.push(row);
  return row;
};
// The phone knows that the person is in Friends (or what \`flags\` say), as it does after the day's first question.
const inFriends = (w, flags = {}) => store(w).setStatus({ enabled: true, joined: true, waiting: 0, ...flags }, W.clock.now);
const went = (w) => w.rig.navigated.splice(0);
// A verse chosen in a chapter, with the bar under it.
async function choseVerse(w, verse = 16) {
  const { BibleChapterScreen } = w.use("@/screens/bible/BibleChapterScreen");
  const screen = openScreen(w, BibleChapterScreen, { route: { params: { bookId: "JHN", chapter: 3 } } });
  await screen.shown((nodes) => versesOf(nodes).length > 0, "the chapter");
  await screen.tap(verse);
  return screen;
}
const barOf = (nodes) => {
  const [frame] = nodes.filter((node) => node.type === "View" && node.at.includes("/SelectionBar") && node.props.onLayout !== undefined);
  return frame === undefined ? null : inside(nodes, frame);
};
const dialogOf = (nodes) => {
  const dialog = nodes.find((node) => node.type === "Modal");
  return dialog === undefined ? null : textOf(inside(nodes, dialog));
};
// What a toast says while it shows.
const toastsOf = (nodes) => nodes.filter((node) => node.at.endsWith("/Toast/View/Animated.View")).map((node) => node.props.accessibilityLabel);
// The cards of "What friends shared", each as all it holds.
const cardsOf = (nodes) =>
  nodes.filter((node) => node.type === "View" && /\/SharedCard\/View$/.test(node.at)).map((card) => inside(nodes, card));
const cardLabel = (card) => labelsOf(card, "Pressable")[0];
// What shows before the view has been read again: the server's next \`home\` waits until this look is over.
async function atOnce(w, act) {
  w.f.hold.home = deferred();
  const nodes = await act();
  w.f.hold.home.resolve();
  delete w.f.hold.home;
  return nodes;
}
const openBell = (w) => openScreen(w, w.use("@/screens/friends/FriendInboxScreen").FriendInboxScreen);
const bellLabel = (nodes) => buttons(nodes).find((label) => label.startsWith("From your friends"));
const linesOf = (nodes) => buttons(nodes).filter((label) => label !== "Back");

// ================================================================== sharing a verse
async function verseChecks() {
  await test("the bar's sixth cell: “Friends” after Share, said in full to a screen reader; there only while Friends is open and the person is in it", async (w) => {
    friendsOfAda(w);
    inFriends(w);
    const screen = await choseVerse(w);
    const bar = barOf(screen.draw());
    const actions = labelsOf(bar, "Pressable").slice(-6);
    assert.deepEqual([actions[3], actions[4], actions[5]], ["Share", "Share with friends", "Copy"]);
    assert.ok(textOf(bar).includes("Friends"), "one word over its icon");
    for (const flags of [{ joined: false }, { enabled: false, joined: true }]) {
      inFriends(w, flags);
      const without = labelsOf(barOf(await screen.still()), "Pressable");
      assert.ok(!without.includes("Share with friends"), JSON.stringify(flags));
      assert.ok(without.includes("Copy"));
    }
  });

  await test("the question before a verse goes: headed by its reference, with what friends will see and for how long; “Not now” sends nothing and keeps the selection", async (w) => {
    friendsOfAda(w);
    inFriends(w);
    const screen = await choseVerse(w);
    let nodes = await screen.press("Share with friends");
    assert.deepEqual(dialogOf(nodes), ["John 3:16", "Your friends will see this verse for 30 days, or until you share three more things.", "Share with friends", "Not now"]);
    await screen.press("Not now");
    nodes = await screen.still();
    assert.equal(dialogOf(nodes), null);
    assert.ok(barOf(nodes) !== null, "the verse is still chosen");
    assert.deepEqual([w.f.sent("share"), toastsOf(nodes)], [[], []]);
    await screen.tap(17);
    nodes = await screen.press("Share with friends");
    assert.deepEqual(dialogOf(nodes).slice(0, 2), ["John 3:16–17", "Your friends will see these verses for 30 days, or until you share three more things."]);
  });

  await test("a yes sends the place and nothing else, once, spinning in its button; the selection ends, a line says so, one event with its kind alone, and the view is read again", async (w) => {
    friendsOfAda(w);
    inFriends(w);
    const screen = await choseVerse(w);
    await screen.tap(17);
    await screen.press("Share with friends");
    w.f.hold.share = deferred();
    const yes = () => inside(screen.draw(), screen.draw().find((node) => node.type === "Modal")).find((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Share with friends");
    yes().props.onPress();
    yes().props.onPress();
    let nodes = await screen.still();
    assert.equal(yes().props.accessibilityState.busy, true);
    assert.deepEqual([barOf(nodes) !== null, toastsOf(nodes), w.analyticsCalls], [true, [], []], "nothing is said before the server has it");
    const reads = w.f.sent("home").length;
    w.f.hold.share.resolve();
    nodes = await settled(screen);
    assert.deepEqual(w.f.sent("share"), [{ action: "share", verse: { book: "JHN", chapter: 3, first: 16, last: 17 } }]);
    assert.deepEqual([dialogOf(nodes), barOf(nodes), toastsOf(nodes)], [null, null, ["Shared with your friends."]]);
    assert.equal(w.f.sent("home").length, reads + 1);
    assert.ok(!JSON.stringify(w.f.asked).includes("Words of"), "no word of the Bible is sent");
    w.events = [sharedVerse];
    await W.advance(3_000);
    assert.deepEqual(toastsOf(await screen.still()), [], "the line leaves by itself");
  });

  await test("what could not be shared says why and keeps the selection: no connection, no friend yet, a failure, and Friends closed meanwhile", async (w) => {
    friendsOfAda(w);
    inFriends(w);
    const screen = await choseVerse(w);
    const tryIt = async () => {
      await screen.press("Share with friends");
      const nodes = await confirm(screen, "Share with friends");
      const said = toastsOf(nodes);
      assert.deepEqual([dialogOf(nodes), barOf(nodes) !== null], [null, true], said.join());
      await W.advance(3_000);
      await screen.still();
      return said;
    };
    setOnline(w, false);
    assert.deepEqual(await tryIt(), ["Connect to the internet to share with your friends."]);
    assert.deepEqual(w.f.sent("share"), []);
    setOnline(w, true);
    w.f.next.push({ status: 500, body: { error: { code: "INTERNAL", message: "A fixed message", requestId: "req-1" } } });
    assert.deepEqual(await tryIt(), ["We couldn’t share this just now. Try again."]);
    w.f.pairs = [];
    const reads = w.f.sent("home").length;
    assert.deepEqual(await tryIt(), ["Add a friend first, in Friends on the Bible tab."]);
    assert.equal(w.f.sent("home").length, reads + 1, "the view is read again");
    w.f.enabled = false;
    assert.deepEqual(await tryIt(), ["Friends isn’t open yet."]);
    assert.ok(!labelsOf(barOf(screen.draw()), "Pressable").includes("Share with friends"), "and its cell is gone");
  });
}

// ================================================================== sharing a finished plan
// A plan the person has finished.
const JOURNEY = "0b000000-0000-4000-8000-000000000001";
const journey = (w, planId) =>
  w.server.state.readingJourneys.push({
    id: JOURNEY,
    user_id: "user_a",
    plan_id: planId,
    starts_on: "2026-06-01",
    created_at: at("2026-06-01"),
    finished_at: at("2026-12-20"),
    group_id: null,
    year_one: null,
  });
// The Bible home with its finish in the hero's place, because it is the plan opened last (what the phone saved has been read by then).
async function openFinish(w) {
  const home = await openBible(w);
  w.use("@/store/readingStore").useReadingStore.getState().setLead(JOURNEY);
  await home.shown((shown) => finishCard(shown) !== undefined, "the finish");
  return home;
}
const at = (day) => `${day}T09:00:00.000Z`;
const finishCard = (nodes) => nodes.find((node) => node.type === "FinishCard")?.props;

async function planChecks() {
  await test("a plan's finish on the Bible home and on its own page: the question is headed by the plan's name, and its id alone is sent", async (w) => {
    friendsOfAda(w);
    journey(w, "short-13");
    const home = await openFinish(w);
    let nodes = home.draw();
    finishCard(nodes).onShare();
    nodes = await home.still();
    assert.deepEqual(dialogOf(nodes), ["Work and calling", "Your friends will see that you finished this plan, for 30 days or until you share three more things.", "Share with friends", "Not now"]);
    nodes = await confirm(home, "Share with friends");
    assert.deepEqual([dialogOf(nodes), toastsOf(nodes)], [null, ["Shared with your friends."]]);
    const { ReadingPlanScreen } = w.use("@/screens/reading/ReadingPlanScreen");
    const plan = openScreen(w, ReadingPlanScreen, { route: { params: { journeyId: JOURNEY } } });
    nodes = await plan.shown((shown) => finishCard(shown) !== undefined, "the finish on the plan's page");
    finishCard(nodes).onShare();
    await plan.still();
    await plan.press("Not now");
    assert.equal(w.f.sent("share").length, 1, "“Not now” sends nothing");
    finishCard(plan.draw()).onShare();
    await plan.still();
    assert.deepEqual(toastsOf(await confirm(plan, "Share with friends")), ["Shared with your friends."]);
    assert.deepEqual(w.f.sent("share"), [{ action: "share", planId: "short-13" }, { action: "share", planId: "short-13" }]);
    w.events = [sharedPlan, sharedPlan];
  });

  await test("no way to share the finish of a plan on what a person carries, nor for someone who is not in Friends", async (w) => {
    friendsOfAda(w);
    journey(w, "short-01");
    const home = await openFinish(w);
    let nodes = home.draw();
    assert.equal(finishCard(nodes).onShare, undefined);
    const { ReadingPlanScreen } = w.use("@/screens/reading/ReadingPlanScreen");
    const plan = openScreen(w, ReadingPlanScreen, { route: { params: { journeyId: JOURNEY } } });
    nodes = await plan.shown((shown) => finishCard(shown) !== undefined, "the finish on the plan's page");
    assert.equal(finishCard(nodes).onShare, undefined);
    const { mayShareFinish, READING_PLANS, SHORT_PLANS } = w.use("@/constants/readingPlans");
    const kept = SHORT_PLANS.filter((one) => !mayShareFinish(one));
    assert.deepEqual(kept.map((one) => one.id), [...SHORT_PLANS.filter((one) => one.group === "feelings").map((one) => one.id), "short-28"]);
    assert.equal(kept.length, 11);
    assert.ok(READING_PLANS.every(mayShareFinish));
  });

  await test("someone who is not in Friends has no button on a finish, on either screen", async (w) => {
    withBible(w);
    journey(w, "short-13");
    const home = await openFinish(w);
    assert.equal(finishCard(home.draw()).onShare, undefined);
    const { ReadingPlanScreen } = w.use("@/screens/reading/ReadingPlanScreen");
    const plan = openScreen(w, ReadingPlanScreen, { route: { params: { journeyId: JOURNEY } } });
    assert.equal(finishCard(await plan.shown((shown) => finishCard(shown) !== undefined, "the finish on the plan's page")).onShare, undefined);
    seedPerson(w, "user_a");
    inFriends(w);
    for (const screen of [home, plan]) assert.notEqual(finishCard(await screen.still()).onShare, undefined);
    inFriends(w, { enabled: false });
    for (const screen of [home, plan]) assert.equal(finishCard(await screen.still()).onShare, undefined, "Friends is closed");
  });

  await test(
    "the finish card: “Share with friends” stands last, after the ways on, the three-plans line or the group's; without a way to share there is none",
    async (w) => {
      friendsOfAda(w);
      const { FinishCard } = w.use("@/components/reading/FinishCard");
      const { planById } = w.use("@/constants/readingPlans");
      const view = { plan: planById("short-13"), name: "Work and calling", journey: { groupId: null, startsOn: "2026-06-01" }, finishedOn: null };
      let shared = 0;
      const draw = (props) => openScreen(w, FinishCard, { view, variant: "plan", again: true, another: true, onAgain: () => undefined, onAnother: () => undefined, ...props }).draw();
      const said = (nodes) => nodes.filter((node) => ["Pressable", "HeroPill"].includes(node.type)).map((node) => node.props.accessibilityLabel ?? node.props.label);
      const all = draw({ onShare: () => (shared += 1) });
      assert.deepEqual(said(all), ["Read it again", "Choose another plan", "Share with friends"]);
      only(all, "Share with friends").props.onPress();
      assert.equal(shared, 1);
      assert.deepEqual(said(draw({})), ["Read it again", "Choose another plan"]);
      const full = draw({ again: false, another: false, onShare: () => undefined });
      assert.deepEqual(said(full), ["Share with friends"]);
      assert.ok(textOf(full).includes(words(w).reading.home.threePlans));
      w.use("@/store/groupStore").useGroupStore.getState().setStatus(true, W.clock.now, false);
      const group = draw({ view: { ...view, journey: { ...view.journey, groupId: "g" } }, onOpenGroup: () => undefined, onShare: () => undefined });
      assert.deepEqual(said(group), [words(w).reading.finish.openGroup, "Share with friends"]);
    },
    { real: ["@/components/reading/FinishCard"] },
  );

  await test("source: Today's card and the verse of the day offer no way to share with friends, and one question alone asks before anything goes", async () => {
    const all = fs.readdirSync(path.join(REPO, "src"), { recursive: true }).map((file) => String(file).replaceAll("\\", "/")).filter((file) => /\.tsx?$/.test(file));
    const code = (file) => read(`src/${file}`).replace(/^\s*\/\/.*$/gm, "");
    const using = (pattern) => all.filter((file) => pattern.test(code(file))).sort();
    assert.deepEqual(using(/<ShareWithFriendsDialog/), ["components/bible/SelectionBar.tsx", "screens/bible/BibleScreen.tsx", "screens/reading/ReadingPlanScreen.tsx"]);
    assert.deepEqual(using(/shareWithFriends\(/), ["components/friends/ShareWithFriendsDialog.tsx", "data/friendFeedRepository.ts"]);
    assert.doesNotMatch(code("components/today/ReadingCard.tsx"), /onShare|friend/i);
    for (const file of ["components/bible/VerseSheet.tsx", "components/bible/VerseOfDayCard.tsx"]) assert.doesNotMatch(code(file), /friend/i, file);
    assert.deepEqual(using(/track\("friend_share_sent"|track\("friend_reaction_sent"/), ["data/friendFeedRepository.ts"]);
  });
}

// ================================================================== what friends shared
async function cardChecks() {
  await test("what friends shared stands between the person's requests and their friends, the newest first, their own as “You”, each read as one; nothing while there is none", async (w) => {
    friendsOfAda(w);
    const empty = await openFriends(w);
    assert.ok(!has(empty.draw(), text(w).title));
    empty.close();
    share(w, "user_b", { verse: place("JHN", 3, 16, 17), at: stamped(3 * HOUR) });
    share(w, "user_a", { verse: place("PSA", 23, 1), at: stamped(2 * HOUR) });
    share(w, "user_c", { planId: "traditional-order", at: stamped(HOUR) });
    w.f.prayers.push({ id: "9d000000-0000-4000-8000-000000000001", by: "user_a", to: ["user_b"], words: "Please pray for my interview on Friday", at: stamped(HOUR), prayed: [], reports: [] });
    await repository(w).refreshFriends(true);
    const screen = await openFriends(w);
    const nodes = screen.draw();
    const titles = textOf(nodes).filter((line) => ["Your requests", "What friends shared", "Your friends"].includes(line));
    assert.deepEqual(titles, ["Your requests", "What friends shared", "Your friends"]);
    assert.deepEqual(cardsOf(nodes).map(cardLabel), [
      "Cal Morrow finished a reading plan. Today, 11:00 AM. Traditional order · 1 year",
      `You shared a verse. Today, 10:00 AM. ${wordsOf("BSB", "PSA", 23, 1)} Psalm 23:1 Berean Standard Bible`,
      `Ben Kindly shared some verses. Today, 9:00 AM. ${wordsOf("BSB", "JHN", 3, 16)} ${wordsOf("BSB", "JHN", 3, 17)} John 3:16–17 Berean Standard Bible`,
    ]);
    const [plan] = cardsOf(nodes);
    assert.deepEqual(textOf(plan).slice(0, 4), ["Cal Morrow", "Today, 11:00 AM", "Finished a reading plan", "Traditional order · 1 year"]);
  });

  await test("a tap opens the chapter at its verses, or the plan; a plan's name is the app's own, and one this app does not know is left out", async (w) => {
    friendsOfAda(w);
    share(w, "user_b", { verse: place("PHP", 4, 6, 7), at: stamped(HOUR) });
    share(w, "user_b", { planId: "short-13", at: stamped(2 * HOUR) });
    share(w, "user_c", { planId: "short-99", at: stamped(3 * HOUR) });
    const screen = await openFriends(w);
    went(w);
    const [verse, plan, ...rest] = cardsOf(screen.draw());
    assert.deepEqual(rest, []);
    assert.ok(cardLabel(plan).endsWith(" Work and calling"));
    const [open, openPlan] = [verse, plan].map((card) => card.find((node) => node.type === "Pressable").props);
    assert.deepEqual([open.accessibilityHint, openPlan.accessibilityHint], ["Opens the chapter", "Opens the plan"]);
    open.onPress();
    openPlan.onPress();
    assert.deepEqual(went(w), [
      ["BibleChapter", { reference: "Philippians 4:6–7" }],
      ["ReadingPlanPreview", { planId: "short-13" }],
    ]);
  });

  await test("a verse's words are read in the person's translation, a chapter asked for once however many cards stand in it, and again in the translation they choose", async (w) => {
    friendsOfAda(w);
    share(w, "user_b", { at: stamped(HOUR) });
    share(w, "user_c", { verse: place("JHN", 3, 1), at: stamped(2 * HOUR) });
    share(w, "user_c", { verse: place("ROM", 8, 28), at: stamped(3 * HOUR) });
    const screen = await openFriends(w);
    assert.deepEqual(chaptersAsked(w).sort(), ["BSB JHN 3", "BSB ROM 8"]);
    chooseTranslation(w, "KJV");
    w.use("@/store/bibleStore").useBibleStore.getState().setOffered(["BSB", "KJV", "WEB", "ASV"]);
    const nodes = await comeBack(w, screen);
    assert.ok(cardLabel(cardsOf(nodes)[0]).endsWith(`${wordsOf("KJV", "JHN", 3, 16)} John 3:16 King James Version`), cardLabel(cardsOf(nodes)[0]));
    assert.deepEqual(chaptersAsked(w).slice(2).sort(), ["KJV JHN 3", "KJV ROM 8"]);
  });

  await test("offline a chapter that is on the phone still gives its words, and any other card shows its reference alone; a verse the translation leaves out says so", async (w) => {
    friendsOfAda(w);
    await w.use("@/data/bibleRepository").readChapter("JHN", 3);
    share(w, "user_b", { at: stamped(HOUR) });
    share(w, "user_b", { verse: place("ROM", 8, 28), at: stamped(2 * HOUR) });
    share(w, "user_c", { verse: place("JHN", 5, 4), at: stamped(3 * HOUR) });
    const screen = await openFriends(w);
    let nodes = screen.draw();
    assert.ok(cardLabel(cardsOf(nodes)[2]).endsWith("Not in the Berean Standard Bible. John 5:4"), cardLabel(cardsOf(nodes)[2]));
    screen.close();
    await w.use("@/db/database").getDb().runAsync("DELETE FROM bible_chapters WHERE book_id = 'ROM'");
    setOnline(w, false);
    const { BibleScreen } = w.use("@/screens/bible/BibleScreen");
    const offline = openScreen(w, BibleScreen);
    nodes = await settled(offline);
    const [john, romans] = cardsOf(nodes).map(cardLabel);
    assert.ok(john.includes(wordsOf("BSB", "JHN", 3, 16)), john);
    assert.equal(romans, "Ben Kindly shared a verse. Today, 10:00 AM. Romans 8:28");
  });

  await test("a place the server marks shows its reference alone, asks for no words, and opens its chapter like any other", async (w) => {
    friendsOfAda(w);
    share(w, "user_b", { verse: place("1KI", 19, 4), alone: true });
    const screen = await openFriends(w);
    const [card] = cardsOf(screen.draw());
    assert.equal(cardLabel(card), "Ben Kindly shared a verse. Today, 10:00 AM. 1 Kings 19:4");
    assert.deepEqual(textOf(card), ["Ben Kindly", "Today, 10:00 AM", "Shared a verse", "1 Kings 19:4"], "nothing says why");
    assert.deepEqual(chaptersAsked(w), []);
    went(w);
    card.find((node) => node.type === "Pressable").props.onPress();
    assert.deepEqual(went(w), [["BibleChapter", { reference: "1 Kings 19:4" }]]);
  });

  await test("five cards, then “Show all”", async (w) => {
    friendsOfAda(w);
    for (let n = 1; n <= 6; n += 1) share(w, n % 2 ? "user_b" : "user_c", { verse: place("PSA", n, 1), at: stamped(n * HOUR) });
    const screen = await openFriends(w);
    assert.equal(cardsOf(screen.draw()).length, 5);
    assert.ok(!chaptersAsked(w).includes("BSB PSA 6"), "a card that is not drawn asks for no words");
    assert.equal(cardsOf(await screen.press("Show all")).length, 6);
  });

  await test("a friend who is gone takes their card along at once, and Friends closed meanwhile takes them all", async (w) => {
    friendsOfAda(w);
    share(w, "user_b");
    share(w, "user_c", { at: stamped(HOUR) });
    const screen = await openFriends(w);
    const nodes = await atOnce(w, async () => {
      await repository(w).removeFriend("user_b");
      return screen.still();
    });
    assert.deepEqual(cardsOf(nodes).map((card) => textOf(card)[0]), ["Cal Morrow"]);
    w.f.enabled = false;
    await repository(w).refreshFriends(true);
    assert.deepEqual(cardsOf(await settled(screen)), []);
  });
}

// ================================================================== hearts, removing and reporting
const heartOf = (card) => card.find((node) => node.type === "Pressable" && /heart/.test(node.props.accessibilityLabel))?.props;

async function heartChecks() {
  await test("a heart fills at once, before the server has answered; one event for one given and none for one taken back; its label says whose share it is and whether it is given", async (w) => {
    friendsOfAda(w);
    const row = share(w, "user_b");
    const screen = await openFriends(w);
    let heart = heartOf(cardsOf(screen.draw())[0]);
    assert.deepEqual([heart.accessibilityLabel, heart.accessibilityState], ["Put a heart on what Ben Kindly shared", { selected: false }]);
    w.f.hold.heart = deferred();
    heart.onPress();
    let nodes = await screen.still();
    heart = heartOf(cardsOf(nodes)[0]);
    assert.deepEqual([heart.accessibilityLabel, heart.accessibilityState], ["Take back your heart from what Ben Kindly shared", { selected: true }]);
    assert.deepEqual(w.analyticsCalls, [], "not before the server has it");
    heart.onPress();
    await screen.still();
    w.f.hold.heart.resolve();
    delete w.f.hold.heart;
    nodes = await settled(screen);
    assert.deepEqual(w.f.sent("heart"), [{ action: "heart", shareId: row.id, on: true }], "a second tap on its way is let go of");
    assert.deepEqual(w.analyticsCalls, [hearted]);
    heartOf(cardsOf(nodes)[0]).onPress();
    nodes = await settled(screen);
    assert.equal(heartOf(cardsOf(nodes)[0]).accessibilityState.selected, false);
    assert.deepEqual([w.f.sent("heart").at(-1).on, row.hearts], [false, []]);
    w.events = [hearted];
  });

  await test("a heart that could not be sent is taken back with a line: offline, a failure, and one on a share that is gone, which leaves with the view read again", async (w) => {
    friendsOfAda(w);
    share(w, "user_b");
    const screen = await openFriends(w);
    const tap = async () => {
      heartOf(cardsOf(screen.draw())[0]).onPress();
      return settled(screen);
    };
    setOnline(w, false);
    let nodes = await tap();
    assert.deepEqual([notices(nodes), heartOf(cardsOf(nodes)[0]).accessibilityState.selected], [["We couldn’t send your heart. Try again."], false]);
    assert.deepEqual(w.f.sent("heart"), []);
    setOnline(w, true);
    await screen.still();
    w.f.next.push({ status: 500, body: { error: { code: "INTERNAL", message: "A fixed message", requestId: "req-1" } } });
    nodes = await tap();
    assert.deepEqual([notices(nodes), heartOf(cardsOf(nodes)[0]).accessibilityState.selected], [["We couldn’t send your heart. Try again."], false]);
    w.f.shares = [];
    nodes = await tap();
    assert.deepEqual([notices(nodes), cardsOf(nodes)], [["We couldn’t send your heart. Try again."], []]);
  });

  await test("a read begun before a heart never undoes it", async (w) => {
    friendsOfAda(w);
    share(w, "user_b");
    const screen = await openFriends(w);
    const old = w.f.answer("user_a", { action: "home" });
    const slow = deferred();
    w.f.next.push(old);
    w.f.hold.home = slow;
    void repository(w).refreshFriends(true);
    await W.settle(5);
    delete w.f.hold.home;
    heartOf(cardsOf(screen.draw())[0]).onPress();
    await settled(screen);
    slow.resolve();
    assert.equal(heartOf(cardsOf(await settled(screen))[0]).accessibilityState.selected, true);
    w.events = [hearted];
  });

  await test("one's own says who put a heart on it, the latest first, five names and then how many more, and has no heart of its own; a friend's says nothing of anyone else, and nobody sees a number", async (w) => {
    friendsOfAda(w);
    const mine = share(w, "user_a", { hearts: [{ by: "user_b", at: stamped(2 * HOUR) }, { by: "user_c", at: stamped(HOUR) }] });
    share(w, "user_b", { at: stamped(HOUR), hearts: [{ by: "user_c", at: stamped(HOUR) }, { by: "user_a", at: stamped(HOUR) }] });
    const screen = await openFriends(w);
    let [theirs, own] = cardsOf(screen.draw());
    assert.ok(textOf(own).includes("Cal Morrow and Ben Kindly put a heart on this."));
    assert.equal(labelsOf(own, "Pressable").filter((label) => /heart/.test(label)).length, 0, "no heart on one's own");
    assert.ok(!textOf(theirs).join(" ").includes("Cal"), "a friend's never says who else did");
    assert.ok(!textOf(theirs).some((line) => /^\d+$/.test(line)), "nor how many");
    assert.equal(heartOf(theirs).accessibilityState.selected, true);
    const { hearts } = text(w);
    assert.equal(hearts(["Anna"], 0), "Anna put a heart on this.");
    assert.equal(hearts(["A", "B", "C", "D", "E"], 4), "A, B, C, D, E and 4 more put a heart on this.");
    // Seven friends more, each with a heart: five are named.
    for (let n = 1; n <= 7; n += 1) {
      w.f.profiles[`user_n${n}`] = { name: `N${n}`, picture: null, code: "", on: true, seen: stamped(0) };
      w.f.pairs.push({ from: `user_n${n}`, to: "user_a", since: stamped(40 * DAY) });
      mine.hearts.push({ by: `user_n${n}`, at: stamped((7 - n) * MINUTE) });
    }
    await repository(w).refreshFriends(true);
    [theirs, own] = cardsOf(await settled(screen));
    assert.ok(textOf(own).includes("N7, N6, N5, N4, N3 and 4 more put a heart on this."), textOf(own).join(" | "));
  });

  await test("“Remove” on one's own asks first and says what it does; it is gone at once for everyone, and nothing is counted", async (w) => {
    friendsOfAda(w);
    const row = share(w, "user_a");
    const screen = await openFriends(w);
    assert.deepEqual(await menuOf(screen, "Options for what you shared"), ["Remove"]);
    await choose(screen, "Options for what you shared", "Remove");
    assert.deepEqual(dialogOf(screen.draw()), ["Remove this?", "Your friends won’t see it anymore.", "Remove", "Cancel"]);
    assert.deepEqual(w.f.sent("remove-share"), []);
    const nodes = await atOnce(w, () => confirm(screen, "Remove"));
    assert.deepEqual([cardsOf(nodes), has(nodes, text(w).title)], [[], false]);
    assert.deepEqual([w.f.sent("remove-share"), w.f.shares], [[{ action: "remove-share", shareId: row.id }], []]);
  });

  await test("“Report” on a friend's card is about the friend: the friends' three reasons and their line, and it ends the friendship; a share is never reported by itself", async (w) => {
    friendsOfAda(w);
    share(w, "user_b");
    const screen = await openFriends(w);
    const [card] = cardsOf(screen.draw());
    const menu = card.filter((node) => node.type === "Pressable").find((node) => node.props.accessibilityLabel === "Options for Ben Kindly");
    menu.props.onPress();
    await screen.still();
    await screen.press("Report");
    await W.advance(1_000);
    let nodes = await screen.still();
    const sheet = inside(nodes, nodes.find((node) => node.type === "BottomSheet"));
    assert.ok(textOf(sheet).includes("Reporting Ben Kindly also ends your friendship and blocks them. They won’t be told."), textOf(sheet).join(" | "));
    const { reason } = words(w).groups.a11y;
    const { reasons } = words(w).groups.report;
    assert.deepEqual(labelsOf(sheet, "Pressable"), ["unkind", "inappropriate", "spam"].map((key) => reason(reasons[key])));
    nodes = await atOnce(w, () => screen.press(reason(reasons.unkind)));
    assert.deepEqual([w.f.reports, cardsOf(nodes)], [[{ by: "user_a", about: "user_b", reason: "unkind" }], []]);
    assert.equal(w.f.pairs.length, 1, "the friendship is over");
  });
}

// ================================================================== the bell
async function bellChecks() {
  await test("the bell stands beside the options, with no dot while nothing is new; a heart brings a dot and “something new”; it opens “From your friends”", async (w) => {
    friendsOfAda(w);
    const row = share(w, "user_a");
    const screen = await openFriends(w);
    const labels = buttons(screen.draw());
    assert.equal(labels.indexOf("Friends options") - labels.indexOf("From your friends"), 1);
    row.hearts.push({ by: "user_b", at: stamped(-MINUTE) });
    await repository(w).refreshFriends(true);
    let nodes = await settled(screen);
    assert.equal(bellLabel(nodes), "From your friends, something new");
    const bell = nodes.find((node) => node.type === "Pressable" && node.props.accessibilityLabel === "From your friends, something new");
    assert.ok(inside(nodes, bell).some((node) => node.type === "View" && /bg-rosewood/.test(node.props.className ?? "")), "the dot");
    went(w);
    await screen.press("From your friends, something new");
    assert.deepEqual(went(w), [["FriendInbox"]]);
  });

  await test("“From your friends”: one line for each friend and kind in the notifications' own words, the newest first, with its time; the new ones say so; with none, what will show here", async (w) => {
    friendsOfAda(w);
    const empty = openBell(w);
    assert.deepEqual(textOf(await settled(empty)), ["From your friends", text(w).bell.empty]);
    empty.close();
    seedPerson(w, "user_d");
    w.f.profiles.user_a.seen = stamped(3 * HOUR + MINUTE);
    w.f.requests.push({ from: "user_d", to: "user_a", at: stamped(HOUR) });
    share(w, "user_a", { hearts: [{ by: "user_b", at: stamped(2 * HOUR) }] });
    const asked = { by: "user_c", to: ["user_a"], words: "Please pray for the exams this week", reports: [] };
    w.f.prayers.push({ id: "9d000000-0000-4000-8000-000000000001", ...asked, at: stamped(3 * HOUR), prayed: [] });
    w.f.prayers.push({ id: "9d000000-0000-4000-8000-000000000002", ...asked, at: stamped(9 * HOUR), prayed: [{ by: "user_a", day: "2026-12-24", at: stamped(8 * HOUR) }], answeredAt: stamped(4 * HOUR) });
    w.f.prayers.push({ id: "9d000000-0000-4000-8000-000000000003", ...asked, by: "user_a", to: ["user_b"], words: "Please pray for my interview on Friday", at: stamped(9 * HOUR), prayed: [{ by: "user_b", day: "2026-12-24", at: stamped(5 * HOUR) }] });
    w.f.pairs.find((row) => row.from === "user_b").from = "user_a";
    w.f.pairs.find((row) => row.from === "user_a").to = "user_b";
    await repository(w).refreshFriends(true);
    const screen = openBell(w);
    const nodes = await settled(screen);
    assert.deepEqual(linesOf(nodes), [
      "Dee Song would like to be friends. Today, 11:00 AM. New.",
      "Ben Kindly put a heart on what you shared. Today, 10:00 AM. New.",
      "Cal Morrow asked you to pray. Today, 9:00 AM. New.",
      "Cal Morrow’s prayer was answered. Today, 8:00 AM.",
      "Ben Kindly prayed for you. Today, 7:00 AM.",
      `Ben Kindly is now your friend. ${words(w).friends.list.since("November 2026").replace("Friends since November 2026", "")}`.trim(),
    ].map((line, index) => (index === 5 ? linesOf(nodes)[5] : line)));
    assert.ok(linesOf(nodes)[5].startsWith("Ben Kindly is now your friend. "), linesOf(nodes)[5]);
    const server = read("supabase/functions/_shared/push/words.ts");
    const said = (name) => new RegExp(`export function ${name}\\(name: string\\): string \\{\\n  return \`([^\`]+)\`;`).exec(server)[1].replace("${name}", "Anna");
    const { lines } = text(w).bell;
    assert.deepEqual(
      [lines.request("Anna"), lines.friend("Anna"), lines.asked("Anna"), lines.prayed("Anna"), lines.answered("Anna")],
      ["friendRequestWords", "friendAcceptedWords", "prayerAskedWords", "prayedWords", "prayerAnsweredWords"].map(said),
    );
  });

  await test("opening the bell marks every line it shows as seen, up to the newest and no further: the dots stay until the person leaves, the bell's own goes at once, and one that comes meanwhile is still new", async (w) => {
    friendsOfAda(w);
    w.f.profiles.user_a.seen = stamped(3 * HOUR);
    const row = share(w, "user_a", { hearts: [{ by: "user_b", at: stamped(HOUR) }] });
    await repository(w).refreshFriends(true);
    const newest = repository(w).readFriends().home.inbox.items[0].at;
    const screen = openBell(w);
    let nodes = await settled(screen);
    assert.deepEqual(w.f.sent("see-inbox"), [{ action: "see-inbox", at: newest }]);
    assert.ok(linesOf(nodes)[0].endsWith(" New."), "the dot stays while the screen is open");
    row.hearts.push({ by: "user_c", at: stamped(-MINUTE) });
    await repository(w).refreshFriends(true);
    nodes = await settled(screen);
    assert.deepEqual(linesOf(nodes).map((line) => line.split(" put ")[0]), ["Cal Morrow", "Ben Kindly"]);
    assert.equal(w.f.sent("see-inbox").length, 1, "what comes while it is open is not marked");
    screen.close();
    const view = await openFriends(w);
    assert.equal(bellLabel(view.draw()), "From your friends, something new");
    const again = openBell(w);
    assert.deepEqual(linesOf(await settled(again)).map((line) => line.endsWith(" New.")), [true, false]);
    again.close();
    assert.equal(bellLabel(await settled(view)), "From your friends");
  });

  await test("the bell opens at once from what the view has read, offline too, where nothing is sent; with nothing new it sends nothing either", async (w) => {
    friendsOfAda(w);
    const row = share(w, "user_a", { hearts: [{ by: "user_b", at: stamped(HOUR) }] });
    await repository(w).refreshFriends(true);
    const quiet = openBell(w);
    assert.equal(linesOf(await settled(quiet)).length, 1);
    quiet.close();
    assert.deepEqual(w.f.sent("see-inbox"), [], "nothing is new");
    row.hearts.push({ by: "user_c", at: stamped(-MINUTE) });
    await repository(w).refreshFriends(true);
    const view = await openFriends(w);
    assert.equal(bellLabel(view.draw()), "From your friends, something new");
    setOnline(w, false);
    const screen = openBell(w);
    assert.equal(linesOf(screen.draw()).length, 2, "at once");
    await settled(screen);
    assert.deepEqual(w.f.sent("see-inbox"), []);
    screen.close();
    assert.equal(bellLabel(await settled(view)), "From your friends", "its dot went with the opening, before any answer");
    setOnline(w, true);
    await repository(w).refreshFriends(true);
    assert.equal(bellLabel(await settled(view)), "From your friends, something new", "the server was not told");
  });

  await test("a line of someone the view does not list, or of a kind this app does not know, is left out, and neither gives a dot nor is marked", async (w) => {
    friendsOfAda(w);
    const home = w.f.answer("user_a", { action: "home" }).body;
    home.inbox = { seenAt: stamped(DAY), items: [{ kind: "request", userId: "user_x", at: stamped(-MINUTE) }, { kind: "sung", userId: "user_b", at: stamped(-MINUTE) }] };
    w.f.next.push({ status: 200, body: { enabled: true, joined: true, waiting: 0 } }, { status: 200, body: home });
    const screen = await openFriends(w);
    assert.equal(bellLabel(screen.draw()), "From your friends");
    const bell = openBell(w);
    assert.deepEqual(linesOf(await settled(bell)), []);
    assert.deepEqual(w.f.sent("see-inbox"), []);
  });
}

// ================================================================== where a tap leads
const SECTIONS = { requests: 100, asked: 300, mine: 700, shared: 1100, friends: 1500 };
// Where each part stands, told by its title: the people waiting have none.
const placesIn = (w) => {
  const titleOf = (children) => [children].flat(9).map((child) => (typeof child === "string" ? child : child?.props === undefined ? "" : titleOf(child.props.children))).join("");
  w.rig.yOf = (node) => {
    const said = titleOf(node.props.children);
    if (said.startsWith("Asked of you")) return SECTIONS.asked;
    if (said.startsWith("Your requests")) return SECTIONS.mine;
    if (said.startsWith("What friends shared")) return SECTIONS.shared;
    if (said.startsWith("Your friends")) return SECTIONS.friends;
    return SECTIONS.requests;
  };
};
function everything(w) {
  friendsOfAda(w);
  seedPerson(w, "user_d");
  w.f.requests.push({ from: "user_d", to: "user_a", at: stamped(HOUR) });
  share(w, "user_a", { hearts: [{ by: "user_b", at: stamped(2 * HOUR) }] });
  w.f.prayers.push({ id: "9d000000-0000-4000-8000-000000000001", by: "user_c", to: ["user_a"], words: "Please pray for the exams this week", at: stamped(3 * HOUR), prayed: [], reports: [] });
  w.f.prayers.push({ id: "9d000000-0000-4000-8000-000000000003", by: "user_a", to: ["user_b"], words: "Please pray for my interview on Friday", at: stamped(9 * HOUR), prayed: [{ by: "user_b", day: "2026-12-24", at: stamped(5 * HOUR) }], reports: [] });
}
const scrolled = (w) => w.rig.scrolls.splice(0);

async function partChecks() {
  await test("a line of the bell goes back to the view, to the part that holds it, for each kind", async (w) => {
    placesIn(w);
    everything(w);
    const view = await openFriends(w);
    scrolled(w);
    const { BELL_PARTS } = w.use("@/data/friendFeedRepository");
    assert.deepEqual(BELL_PARTS, { request: "requests", friend: "friends", asked: "asked", answered: "asked", prayed: "mine", hearted: "shared" });
    const bell = openBell(w);
    for (const [line, part] of [
      ["Dee Song would like", "requests"],
      ["Ben Kindly put a heart", "shared"],
      ["Cal Morrow asked you", "asked"],
      ["Ben Kindly prayed", "mine"],
    ]) {
      went(w);
      const label = linesOf(await settled(bell)).find((one) => one.startsWith(line));
      await bell.press(label);
      assert.deepEqual(went(w), [["back"]], line);
      assert.equal(store(w).part, part);
      await view.still();
      await W.advance(200);
      await view.still();
      assert.deepEqual(scrolled(w), [{ y: SECTIONS[part] - 12, animated: true }], line);
      assert.equal(store(w).part, null, "and is forgotten");
    }
  });

  await test("the view scrolls once everything has its place: not before the friends have been read, once for a card that pushed the part down, and at once under Reduce Motion", async (w) => {
    placesIn(w);
    everything(w);
    w.rig.reduceMotion = true;
    w.f.hold.home = deferred();
    const view = await openFriends(w);
    store(w).setPart("friends");
    await view.still();
    await W.advance(1_000);
    await view.still();
    assert.deepEqual([scrolled(w), store(w).part], [[], "friends"], "nothing is drawn yet");
    w.f.hold.home.resolve();
    delete w.f.hold.home;
    await settled(view);
    await W.advance(100);
    assert.deepEqual(scrolled(w), [], "it waits until nothing moves");
    await W.advance(100);
    await view.still();
    assert.deepEqual(scrolled(w), [{ y: SECTIONS.friends - 12, animated: false }]);
    await W.advance(1_000);
    await view.still();
    assert.deepEqual(scrolled(w), [], "once");
  });

  await test("a part that is no longer there leaves the view where it is and is forgotten; and so is one the person never came to see", async (w) => {
    placesIn(w);
    friendsOfAda(w);
    const view = await openFriends(w);
    scrolled(w);
    for (const part of ["requests", "asked", "mine", "shared"]) {
      store(w).setPart(part);
      await view.still();
      await W.advance(200);
      await view.still();
      assert.deepEqual([scrolled(w), store(w).part], [[], null], part);
    }
    store(w).setPart("friends");
    await view.press("For you");
    assert.equal(store(w).part, null, "the view is gone, and what it was to show with it");
  });

  await test("sign-out: what friends shared, the bell and the part go, and nothing of them was on the phone's disk", async (w) => {
    everything(w);
    share(w, "user_b", { at: stamped(HOUR) });
    const view = await openFriends(w);
    assert.equal(cardsOf(view.draw()).length, 2);
    store(w).setPart("shared");
    repository(w).forgetFriendMemory();
    assert.deepEqual([repository(w).readFriends().home, store(w).part, store(w).joined], [null, null, false]);
  });
}

// ================================================================== the words
async function wordChecks() {
  await test("an answer that is not of the shape is not taken: a share that is both or neither, hearts that are a number, a bell with no lines; and every time is kept as the app keeps the server's", async (w) => {
    friendsOfAda(w);
    share(w, "user_a", { hearts: [{ by: "user_b", at: stamped(HOUR) }] });
    // A copy of its own each time: what a change does to it stays out of the server's model.
    const right = () => JSON.parse(JSON.stringify(w.f.answer("user_a", { action: "home" }).body));
    const refused = async (change) => {
      const body = right();
      change(body);
      w.f.next.push({ status: 200, body });
      await repository(w).refreshFriends(true);
      return repository(w).readFriends().problem !== null;
    };
    for (const change of [
      (body) => (body.shares[0].planId = "short-13"),
      (body) => (body.shares[0].verse = null),
      (body) => (body.shares[0].verse.chapter = "3"),
      (body) => (body.shares[0].hearts = 2),
      (body) => delete body.shares[0].referenceOnly,
      (body) => delete body.shares,
      (body) => delete body.inbox.items,
      (body) => (body.inbox.items[0].at = 5),
    ]) {
      assert.ok(await refused(change), change.toString());
    }
    assert.ok(!(await refused(() => undefined)), "as the server sends it");
    const { shares, inbox } = repository(w).readFriends().home;
    for (const time of [shares[0].sharedAt, inbox.items[0].at, inbox.seenAt]) assert.match(time, /T\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  await test("the words are the prompt's own, with the app's marks, and nowhere say how many friends did something", async (w) => {
    const feed = text(w);
    assert.deepEqual(
      [feed.cell, feed.share, feed.verseBody(false), feed.planBody, feed.notNow, feed.shared],
      [
        "Friends",
        "Share with friends",
        "Your friends will see this verse for 30 days, or until you share three more things.",
        "Your friends will see that you finished this plan, for 30 days or until you share three more things.",
        "Not now",
        "Shared with your friends.",
      ],
    );
    assert.deepEqual(
      [feed.title, feed.you, feed.verse(false), feed.plan, feed.remove, feed.removeTitle, feed.removeBody],
      ["What friends shared", "You", "Shared a verse", "Finished a reading plan", "Remove", "Remove this?", "Your friends won’t see it anymore."],
    );
    assert.deepEqual(
      [feed.bell.title, feed.bell.lines.hearted("Anna"), feed.bell.empty],
      ["From your friends", "Anna put a heart on what you shared.", "When a friend asks you to pray, prays for you or puts a heart on what you shared, it shows here."],
    );
    assert.deepEqual(Object.values(feed.errors), [
      "Connect to the internet to share with your friends.",
      "We couldn’t share this just now. Try again.",
      "Add a friend first, in Friends on the Bible tab.",
      "We couldn’t send your heart. Try again.",
    ]);
    const all = JSON.stringify(feed, (_, value) => (typeof value === "function" ? value("x", "y", "z") : value));
    assert.doesNotMatch(all, /'|"[^"]*\\"/, "typographic marks");
    // The three and the thirty days are the server's, told to the person as they are there.
    const sql = read("supabase/migrations/20261225180000_friend_shares.sql");
    assert.match(sql, /order by n\.created_at desc, n\.id limit 3\);/);
    assert.match(sql, /s\.created_at <= now\(\) - interval '30 days'/);
  });

  await test("source: one gateway, no log, no haptic, nothing kept, and the bell is not a tracked screen", async (w) => {
    const code = (file) => read(`src/${file}`).replace(/^\s*\/\/.*$/gm, "");
    for (const file of ["data/friendFeedRepository.ts", "components/friends/SharedCard.tsx", "components/friends/FriendShares.tsx", "components/friends/ShareWithFriendsDialog.tsx", "screens/friends/FriendInboxScreen.tsx"]) {
      assert.doesNotMatch(code(file), /console\.|haptics|AsyncStorage|expo-sqlite|\bfetch\(/, file);
    }
    assert.equal(w.use("@/services/analyticsPolicy").screenToTrack("FriendInbox"), null);
  });
}

runSuite("what friends share", [verseChecks, planChecks, cardChecks, heartChecks, bellChecks, partChecks, wordChecks]);
