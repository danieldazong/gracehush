// The prompt 56 checks on the phone's side: friends pray for each other. The real screens on the bench of the Friends suite
// (world.cjs): "Ask friends to pray", what friends ask of the person, "I prayed", their own requests, "Mark as answered", the copy in
// their Prayers, and what a heavy moment does and does not do. No check writes anything heavy: the bench's server says what is.
//
//   node --no-warnings supabase/tests/friends/prayer.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO, ONLY, FAILFAST and TIMINGS as in app.cjs.
//
// The three taps are in ../notifications/run.cjs, and the events with the copy's own (entry_saved) in ../analytics/run.cjs.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const W = require("../journal-data/world.cjs");
const {
  allowAi,
  befriend,
  choose,
  comeBack,
  confirm,
  deferred,
  fieldOf,
  has,
  hasPrimary,
  HEAVY,
  inside,
  labelsOf,
  menuOf,
  MINUTE,
  notices,
  only,
  openFriends,
  openScreen,
  OWN,
  primary,
  REFUSED,
  rows,
  runSuite,
  seedPerson,
  setOnline,
  settled,
  sheets,
  stamped,
  tapPrimary,
  test,
  textOf,
  THEIRS,
  type,
  words,
} = require("./world.cjs");

const HOUR = 60 * MINUTE;
const text = (w) => words(w).friends.prayer;
const shared = ["prayer_request_shared", {}];
const prayed = ["prayer_prayed", {}];
const answered = ["prayer_request_answered", {}];

// The person in Friends with two friends, Ben and Cal.
function friendsOfAda(w) {
  seedPerson(w, "user_a");
  befriend(w, "user_b");
  befriend(w, "user_c");
}
const request = (w, by, fields = {}) => {
  const row = {
    id: `9d000000-0000-4000-8000-00000000000${w.f.prayers.length + 1}`,
    by,
    to: ["user_a"],
    words: THEIRS,
    at: stamped(2 * HOUR),
    prayed: [],
    reports: [],
    ...fields,
  };
  w.f.prayers.push(row);
  return row;
};
const own = (w, fields = {}) => request(w, "user_a", { to: ["user_b", "user_c"], words: OWN, ...fields });
const openAsk = (w) => openScreen(w, w.use("@/screens/friends/AskPrayerScreen").AskPrayerScreen);
const entryCalls = (w) => w.server.state.functionCalls.filter((call) => call.name === "process-entry").map((call) => call.body);
const inOutbox = (w) => w.use("@/db/outbox").listPending();
const permission = (nodes) => nodes.find((node) => node.type === "AiPermissionSheet")?.props;
const went = (w) => w.rig.navigated.splice(0);
// What process-entry answers for a prayer of the person's own: saved as it is.
const savedPrayer = (w) => (body, sub) => {
  const { row, response } = W.readyResult(body, sub, 950);
  const saved = W.fixtures[8].expected.entry;
  // With no name the server says "", as its response.ts does: anything else and the app would not take the answer.
  const prayer = { ...saved.prayer, id: row.id, title: "" };
  return {
    row: { ...row, processing_status: "prayer", prayed_at: row.created_at, devotional_script: null, is_active_prayer: true },
    affirmations: [],
    response: { entry: { ...saved, id: row.id, clientEntryId: body.clientEntryId, transcript: body.text, name: null, prayer, createdAt: response.entry.createdAt, updatedAt: response.entry.updatedAt }, affirmations: [] },
  };
};
// The sync engine, as the auth bridge starts it, with what process-entry makes of the copy; and its queue's end, when the copy has been
// sent and answered.
async function withQueue(w, makeEntry) {
  w.server.state.makeEntry = makeEntry;
  await w.startEngine();
}
// What shows before the lists have been read again: the server's next `home` waits until this look is over.
async function atOnce(w, act) {
  w.f.hold.home = deferred();
  const nodes = await act();
  w.f.hold.home.resolve();
  delete w.f.hold.home;
  return nodes;
}
const queueEnds = async (screen) => {
  await W.advance(2_000);
  await W.settle(30);
  return settled(screen);
};

// ================================================================== asking
async function askChecks() {
  await test("asking: the button is there once the person has a friend; the screen says who sees it, that a copy stays in Prayers, and for how long; “Share” waits for ten characters", async (w) => {
    seedPerson(w, "user_a");
    const alone = await openFriends(w);
    assert.ok(!hasPrimary(alone.draw(), text(w).ask), "nobody to ask yet");
    alone.close();
    befriend(w, "user_b");
    W.clock.now += MINUTE;
    const view = await openFriends(w);
    primary(view.draw(), text(w).ask).onPress();
    assert.deepEqual(went(w).at(-1), ["AskPrayer"]);
    const screen = openAsk(w);
    let nodes = await settled(screen);
    for (const line of [text(w).ask, text(w).field, text(w).who, text(w).all, text(w).choose, text(w).keep, text(w).days]) assert.ok(has(nodes, line), line);
    const chosen = (label) => nodes.find((node) => node.props?.accessibilityRole === "radio" && node.props.accessibilityLabel.startsWith(label)).props.accessibilityState.checked;
    assert.deepEqual([chosen(text(w).all), chosen(text(w).choose)], [true, false]);
    assert.equal(only(nodes, text(w).keep).props.accessibilityState.checked, true, "on to begin with");
    assert.equal(primary(nodes, "Share").disabled, true);
    nodes = await type(screen, " Pray now ");
    assert.equal(primary(nodes, "Share").disabled, true, "eight characters");
    nodes = await type(screen, "Pray for m");
    assert.equal(primary(nodes, "Share").disabled, false);
    assert.equal(fieldOf(nodes).props.maxLength, 500);
    [view, screen].forEach((one) => one.close());
  });

  await test("asking: shared with every friend, trimmed, under an id of its own; it goes back, the request is on the view at once, and one event says so with nothing in it", async (w) => {
    friendsOfAda(w);
    await withQueue(w, savedPrayer(w));
    const view = await openFriends(w);
    const screen = openAsk(w);
    await type(screen, `  ${OWN}  `);
    went(w);
    const nodes = await atOnce(w, async () => {
      await tapPrimary(screen, "Share");
      return view.still();
    });
    const [sent] = w.f.sent("share-request");
    assert.deepEqual(Object.keys(sent).sort(), ["action", "requestId", "words"], "every friend: nobody is named");
    assert.match(sent.requestId, /^[0-9a-f-]{36}$/);
    assert.equal(sent.words, OWN);
    assert.deepEqual(went(w), [["back"]]);
    assert.ok(has(nodes, text(w).mineTitle));
    assert.deepEqual(rows(nodes).filter((row) => row.includes(OWN)), [`Today, 12:00 PM, ${OWN}, Shared with 2 friends, `.replace(/, $/, "")]);
    w.events.push(shared);
    await queueEnds(view);
    [view, screen].forEach((one) => one.close());
  });

  await test("asking: “Choose friends” ticks them one by one, each saying its state; none ticked asks for one and sends nothing; someone who is a friend no more is left out", async (w) => {
    friendsOfAda(w);
    const view = await openFriends(w);
    const screen = openAsk(w);
    await type(screen, OWN);
    await screen.press("Keep it in my Prayers too");
    const choice = () => labelsOf(screen.draw()).find((label) => label.startsWith(text(w).choose));
    let nodes = await screen.press(choice());
    const ticks = () => screen.draw().filter((node) => node.props?.accessibilityRole === "checkbox").map((node) => [node.props.accessibilityLabel, node.props.accessibilityState.checked]);
    assert.deepEqual(ticks(), [["Ben Kindly", false], ["Cal Morrow", false]]);
    nodes = await tapPrimary(screen, "Share");
    assert.deepEqual([notices(nodes), w.f.sent("share-request").length], [["Choose at least one friend."], 0]);
    await screen.press("Ben Kindly");
    await screen.press("Cal Morrow");
    await screen.press("Ben Kindly");
    assert.deepEqual(ticks(), [["Ben Kindly", false], ["Cal Morrow", true]]);
    await screen.press("Ben Kindly");
    // Ben goes meanwhile.
    w.f.pairs = w.f.pairs.filter((pair) => pair.from !== "user_b");
    await w.use("@/data/friendRepository").refreshFriends(true);
    await tapPrimary(screen, "Share");
    assert.deepEqual(w.f.sent("share-request").map((body) => body.friends), [["user_c"]]);
    nodes = await settled(view);
    assert.ok(rows(nodes).some((row) => row.endsWith("Shared with 1 friend")));
    w.events.push(shared);
    [view, screen].forEach((one) => one.close());
  });

  await test("asking: the AI permission comes before any word is sent; “Not now” sends nothing and keeps the words; “Allow” goes on by itself", async (w) => {
    friendsOfAda(w);
    allowAi(w, false);
    const view = await openFriends(w);
    const screen = openAsk(w);
    await type(screen, OWN);
    await screen.press("Keep it in my Prayers too");
    let nodes = await tapPrimary(screen, "Share");
    assert.equal(w.f.sent("share-request").length, 0);
    permission(nodes).onNotNow();
    nodes = await settled(screen);
    assert.deepEqual([permission(nodes), fieldOf(nodes).props.value, w.f.sent("share-request").length], [undefined, OWN, 0]);
    nodes = await tapPrimary(screen, "Share");
    permission(nodes).onAllow();
    await settled(screen);
    assert.equal(w.f.sent("share-request").length, 1);
    w.events.push(shared);
    [view, screen].forEach((one) => one.close());
  });

  await test("asking: what is typed stays for the session when the person leaves, with the friends chosen, and goes once it is shared", async (w) => {
    friendsOfAda(w);
    const view = await openFriends(w);
    let screen = openAsk(w);
    await type(screen, OWN);
    await screen.press("Keep it in my Prayers too");
    await screen.press(labelsOf(screen.draw()).find((label) => label.startsWith(text(w).choose)));
    await screen.press("Cal Morrow");
    screen.close();
    screen = openAsk(w);
    let nodes = await settled(screen);
    assert.equal(fieldOf(nodes).props.value, OWN);
    assert.deepEqual([only(nodes, "Cal Morrow").props.accessibilityState.checked, only(nodes, text(w).keep).props.accessibilityState.checked], [true, false]);
    await tapPrimary(screen, "Share");
    screen.close();
    screen = openAsk(w);
    nodes = await settled(screen);
    assert.deepEqual([fieldOf(nodes).props.value, only(nodes, text(w).keep).props.accessibilityState.checked], ["", true]);
    w.events.push(shared);
    [view, screen].forEach((one) => one.close());
  });

  await test("asking: each reason it cannot be shared has its line, the words stay, and nothing is shared, copied or counted", async (w) => {
    friendsOfAda(w);
    const view = await openFriends(w);
    const screen = openAsk(w);
    const { errors, refused } = text(w);
    const attempt = async (words, line) => {
      await type(screen, words);
      const nodes = await tapPrimary(screen, "Share");
      assert.deepEqual([notices(nodes), fieldOf(nodes).props.value], [[line], words]);
    };
    await attempt(REFUSED, refused);
    await attempt("Read it on example.com", errors.link);
    w.f.prayerLimit = true;
    await attempt(OWN, errors.limit);
    w.f.next.push({ status: 503, body: { error: { code: "AI_UNAVAILABLE", message: "x", requestId: "r" } } });
    await attempt(OWN, errors.failed);
    setOnline(w, false);
    const before = w.f.sent("share-request").length;
    await attempt(OWN, errors.offline);
    assert.equal(w.f.sent("share-request").length, before, "nothing leaves the phone");
    setOnline(w, true);
    // The last friends went: there is nobody left to share with, and the list is read again.
    w.f.pairs = [];
    await attempt(OWN, errors.nobody);
    assert.deepEqual([w.f.prayers, await inOutbox(w), entryCalls(w)], [[], [], []]);
    [view, screen].forEach((one) => one.close());
  });

  await test("a lost answer, then “Share” again: the same words go under the same id and are shared and copied once; changed words are another request", async (w) => {
    friendsOfAda(w);
    await withQueue(w, savedPrayer(w));
    const view = await openFriends(w);
    const screen = openAsk(w);
    await type(screen, OWN);
    w.f.lost = "share-request";
    const nodes = await tapPrimary(screen, "Share");
    assert.deepEqual([notices(nodes), await inOutbox(w)], [[text(w).errors.failed], []]);
    await tapPrimary(screen, "Share");
    const ids = () => w.f.sent("share-request").map((body) => body.requestId);
    assert.equal(ids()[0], ids()[1]);
    assert.equal(w.f.prayers.length, 1);
    await type(screen, OWN);
    w.f.lost = "share-request";
    await tapPrimary(screen, "Share");
    await type(screen, `${OWN}, and for calm`);
    await tapPrimary(screen, "Share");
    assert.equal(new Set(ids()).size, 3, "a new request, and what was changed after it");
    assert.deepEqual(w.f.prayers.map((row) => row.words), [OWN, OWN, `${OWN}, and for calm`]);
    await queueEnds(view);
    assert.equal(entryCalls(w).length, 2, "a copy of each that was answered");
    w.events.push(shared, shared);
    [view, screen].forEach((one) => one.close());
  });
}

// ================================================================== a heavy moment
async function heavyChecks() {
  await test("a request still being checked: pressed twice it goes once; its screen left, “Ask friends to pray” waits with it, so the same words are never shared a second time", async (w) => {
    friendsOfAda(w);
    await withQueue(w, savedPrayer(w));
    const view = await openFriends(w);
    const screen = openAsk(w);
    await type(screen, OWN);
    w.f.hold["share-request"] = deferred();
    const { onPress } = primary(screen.draw(), "Share");
    onPress();
    onPress();
    assert.equal(primary(await screen.still(), "Share").loading, true);
    assert.equal(w.f.sent("share-request").length, 1, "one tap or two, one request");
    // The person goes back to the friends before the answer.
    screen.close();
    w.rig.navigation.isFocused = () => false;
    assert.equal(primary(await settled(view), text(w).ask).loading, true, "the way back in waits for the answer");
    w.f.hold["share-request"].resolve();
    delete w.f.hold["share-request"];
    const nodes = await queueEnds(view);
    assert.equal(primary(nodes, text(w).ask).loading, false);
    assert.deepEqual([w.f.prayers.length, entryCalls(w).length], [1, 1]);
    assert.equal(fieldOf(await settled(openAsk(w))).props.value, "", "what was shared is not there to be shared again");
    w.events.push(shared);
    view.close();
  });

  await test("a heavy request: the private sheet with its own line and one help line, the words where they were, and nothing else: nothing shared, copied, counted or said", async (w) => {
    friendsOfAda(w);
    const view = await openFriends(w);
    const screen = openAsk(w);
    await type(screen, HEAVY);
    went(w);
    let nodes = await tapPrimary(screen, "Share");
    const [sheet] = sheets(nodes);
    assert.equal(sheets(nodes).length, 1);
    assert.ok(has(inside(nodes, sheet), "What you wrote is safe here. It hasn’t been shared with your friends."));
    assert.deepEqual(nodes.filter((node) => node.type === "HelpLine").map((node) => node.props.kind), ["crisis"]);
    assert.ok(!textOf(inside(nodes, sheet)).join(" ").includes(HEAVY), "never what was written");
    assert.deepEqual([notices(nodes), fieldOf(nodes).props.value, w.f.prayers, await inOutbox(w), went(w)], [[], HEAVY, [], [], []]);
    nodes = await tapPrimary(screen, words(w).groups.heavy.close);
    assert.deepEqual([sheets(nodes).length, fieldOf(nodes).props.value], [0, HEAVY], "“Close” leaves the words");
    await tapPrimary(screen, "Share");
    await tapPrimary(screen, words(w).groups.heavy.keep);
    await W.advance(1_000);
    nodes = await settled(screen);
    assert.deepEqual(went(w), [["NewEntry", { mode: "write", origin: "today", words: HEAVY, returnTo: "back" }]]);
    assert.equal(fieldOf(nodes).props.value, "", "the words went with them");
    assert.ok(!rows(await settled(view)).some((row) => row.includes(HEAVY)));
    [view, screen].forEach((one) => one.close());
  });

  await test("a heavy request whose screen was left before the answer: the private sheet waits on the Friends view, once it is in front; “Close” ends it and the words are still the draft", async (w) => {
    friendsOfAda(w);
    const view = await openFriends(w);
    const screen = openAsk(w);
    await type(screen, HEAVY);
    w.setFocused(false);
    await view.still();
    w.f.hold["share-request"] = deferred();
    w.rig.navigation.isFocused = () => false;
    primary(screen.draw(), "Share").onPress();
    await screen.still();
    screen.close();
    w.f.hold["share-request"].resolve();
    delete w.f.hold["share-request"];
    await W.settle(20);
    assert.equal(sheets(await view.still()).length, 0, "not over another screen");
    w.rig.navigation.isFocused = () => true;
    w.setFocused(true);
    await W.advance(1_000);
    let nodes = await settled(view);
    assert.ok(has(inside(nodes, sheets(nodes)[0]), text(w).heavy));
    assert.ok(![...w.env.storage].flat().some((kept) => String(kept).includes(HEAVY)), "what waits for the view waits in memory alone");
    nodes = await tapPrimary(view, words(w).groups.heavy.close);
    assert.equal(sheets(nodes).length, 0);
    const again = openAsk(w);
    assert.equal(fieldOf(await settled(again)).props.value, HEAVY);
    [view, again].forEach((one) => one.close());
  });

  await test("a refusal, and a copy that was not kept, reach someone who left the screen too, as a line on the Friends view", async (w) => {
    friendsOfAda(w);
    const view = await openFriends(w);
    w.rig.navigation.isFocused = () => false;
    const leaveWith = async (words) => {
      const screen = openAsk(w);
      await type(screen, words);
      went(w);
      await tapPrimary(screen, "Share");
      screen.close();
      assert.deepEqual(went(w), [], "it goes nowhere by itself");
      await W.advance(1_000);
      return settled(view);
    };
    let nodes = await leaveWith(REFUSED);
    assert.deepEqual(notices(nodes), [text(w).refused]);
    nodes.find((node) => node.type === "NoticeBanner").props.onDismiss();
    assert.deepEqual(notices(await settled(view)), []);
    w.use("@/db/outbox").enqueue = async () => {
      throw new Error("the disk is full");
    };
    nodes = await leaveWith(OWN);
    assert.deepEqual(notices(nodes), ["Your request was shared. We couldn’t keep a copy in your Prayers."]);
    w.events.push(shared);
    view.close();
  });

  await test("a heavy line of an answer: its sheet closes, the private one opens with the help line, and the request is as it was; it can then be marked answered without words", async (w) => {
    friendsOfAda(w);
    own(w);
    const view = await openFriends(w);
    await view.press(text(w).markAnswered);
    await type(view, HEAVY);
    await tapPrimary(view, text(w).markAnswered);
    await W.advance(1_000);
    let nodes = await settled(view);
    assert.equal(sheets(nodes).length, 1);
    assert.ok(has(inside(nodes, sheets(nodes)[0]), text(w).heavy));
    assert.deepEqual([nodes.filter((node) => node.type === "HelpLine").length, notices(nodes), w.f.prayers[0].answeredAt], [1, [], undefined]);
    went(w);
    await tapPrimary(view, words(w).groups.heavy.keep);
    await W.advance(1_000);
    assert.deepEqual(went(w), [["NewEntry", { mode: "write", origin: "today", words: HEAVY, returnTo: "back" }]]);
    await view.press(text(w).markAnswered);
    await tapPrimary(view, text(w).markAnswered);
    await W.advance(1_000);
    nodes = await settled(view);
    assert.deepEqual(w.f.sent("answer-request").map((body) => body.line), [HEAVY, undefined]);
    assert.ok(has(nodes, "Answered"));
    w.events.push(answered);
    view.close();
  });
}

// ================================================================== the copy in Prayers
async function copyChecks() {
  await test("the copy: once the server has shared it, the same words go through the outbox as a prayer of the person's own, and never before, never when the switch is off", async (w) => {
    friendsOfAda(w);
    await withQueue(w, savedPrayer(w));
    const view = await openFriends(w);
    let screen = openAsk(w);
    await type(screen, OWN);
    w.f.hold["share-request"] = deferred();
    primary(screen.draw(), "Share").onPress();
    await screen.still();
    assert.deepEqual([primary(screen.draw(), "Share").loading, await inOutbox(w), entryCalls(w)], [true, [], []], "nothing before the server has said yes");
    assert.equal(fieldOf(screen.draw()).props.editable, false);
    w.f.hold["share-request"].resolve();
    delete w.f.hold["share-request"];
    await queueEnds(screen);
    const [copy, ...more] = entryCalls(w);
    assert.equal(more.length, 0);
    assert.deepEqual([copy.kind, copy.origin, copy.text, copy.name ?? null, copy.inputType], ["prayer", "prayers", OWN, null, "text"]);
    assert.notEqual(copy.clientEntryId, w.f.sent("share-request")[0].requestId, "the two are not linked");
    assert.deepEqual([await inOutbox(w), w.f.sent("remove-request").length], [[], 0], "saved, and the request stays with the friends");
    screen.close();
    screen = openAsk(w);
    await type(screen, `${OWN} again`);
    await screen.press("Keep it in my Prayers too");
    await tapPrimary(screen, "Share");
    await queueEnds(screen);
    assert.equal(entryCalls(w).length, 1, "the switch off: no copy");
    w.events.push(shared, shared);
    [view, screen].forEach((one) => one.close());
  });

  await test("the copy the phone could not save: the request is shared all the same, and a line says so", async (w) => {
    friendsOfAda(w);
    const view = await openFriends(w);
    w.use("@/db/outbox").enqueue = async () => {
      throw new Error("the disk is full");
    };
    const screen = openAsk(w);
    await type(screen, OWN);
    went(w);
    const nodes = await tapPrimary(screen, "Share");
    assert.deepEqual([notices(nodes), fieldOf(nodes).props.value, went(w)], [[text(w).notKept], "", []]);
    assert.equal(w.f.prayers.length, 1);
    w.events.push(shared);
    [view, screen].forEach((one) => one.close());
  });

  await test("a copy whose own screening finds heavy what the first called clear: the request is taken back from the friends at once, and nothing is said", async (w) => {
    friendsOfAda(w);
    await withQueue(w, W.crisisResult);
    const view = await openFriends(w);
    const screen = openAsk(w);
    await type(screen, OWN);
    await tapPrimary(screen, "Share");
    const nodes = await queueEnds(view);
    assert.equal(entryCalls(w).length, 1);
    assert.deepEqual(w.f.sent("remove-request").map((body) => body.requestId), [w.f.sent("share-request")[0].requestId]);
    assert.deepEqual([w.f.prayers, notices(nodes), sheets(nodes)], [[], [], []]);
    assert.ok(!has(nodes, text(w).mineTitle));
    w.events.push(shared);
    [view, screen].forEach((one) => one.close());
  });

  await test("taking it back is tried again when it fails, three times at most, and never for another account", async (w) => {
    friendsOfAda(w);
    await withQueue(w, W.crisisResult);
    const view = await openFriends(w);
    const answer = w.f.answer;
    let refused = 0;
    w.f.answer = (me, body) => {
      if (body.action !== "remove-request" || refused >= 2) return answer(me, body);
      refused += 1;
      return { status: 500, body: { error: { code: "INTERNAL", message: "x", requestId: "r" } } };
    };
    const screen = openAsk(w);
    await type(screen, OWN);
    await tapPrimary(screen, "Share");
    await queueEnds(view);
    assert.deepEqual([w.f.sent("remove-request").length, w.f.prayers.length], [1, 1]);
    await W.advance(6_000);
    assert.equal(w.f.sent("remove-request").length, 2);
    await W.advance(31_000);
    await settled(view);
    assert.deepEqual([w.f.sent("remove-request").length, w.f.prayers.length], [3, 0]);
    // Another account signs in between two tries: it never asks for what was the first one's.
    refused = 0;
    w.server.state.makeEntry = (body, sub) => W.crisisResult(body, sub, 902);
    await type(screen, `${OWN} again`);
    await tapPrimary(screen, "Share");
    await queueEnds(view);
    assert.equal(w.f.sent("remove-request").length, 4);
    [view, screen].forEach((one) => one.close());
    const { getSupabaseUserId, setSupabaseSession } = w.use("@/services/supabaseClient");
    setSupabaseSession({ userId: "user_b", getToken: async () => "tokB" });
    assert.equal(getSupabaseUserId(), "user_b");
    await W.advance(40_000);
    assert.equal(w.f.sent("remove-request").length, 4);
    w.events.push(shared, shared);
  });
}

// ================================================================== asked of you
async function askedChecks() {
  await test("asked of you: the friend, when and their words, read as one; “I prayed” sends this phone's own day and becomes “You prayed today”; one event with nothing in it", async (w) => {
    friendsOfAda(w);
    request(w, "user_b");
    const view = await openFriends(w);
    let nodes = view.draw();
    assert.ok(has(nodes, "Asked of you"));
    assert.ok(rows(nodes).includes(`Ben Kindly, Today, 10:00 AM, ${THEIRS}`));
    assert.ok(textOf(nodes).includes("I prayed"));
    nodes = await atOnce(w, () => view.press("I prayed for Ben Kindly"));
    assert.deepEqual(w.f.sent("pray").map(({ requestId, today }) => [requestId, today]), [[w.f.prayers[0].id, "2026-12-24"]]);
    assert.ok(rows(nodes).includes("You prayed for Ben Kindly today") && has(nodes, "You prayed today"));
    assert.ok(!labelsOf(nodes, "Pressable").includes("I prayed for Ben Kindly"));
    w.events.push(prayed);
    view.close();
  });

  await test("“I prayed” is there again on the phone's next day, across midnight and in another time zone, and not when the phone goes back to an earlier day", async (w) => {
    friendsOfAda(w);
    request(w, "user_b");
    const view = await openFriends(w);
    const can = () => labelsOf(view.draw(), "Pressable").includes("I prayed for Ben Kindly");
    await view.press("I prayed for Ben Kindly");
    W.clock.now += 11 * HOUR + 59 * MINUTE;
    await comeBack(w, view);
    assert.equal(can(), false, "a minute before midnight");
    W.clock.now += 2 * MINUTE;
    await comeBack(w, view);
    assert.equal(can(), true, "the next day");
    try {
      // The same moment is still the 24th in New York, and already the 25th in Auckland.
      process.env.TZ = "America/New_York";
      W.clock.now += 2 * MINUTE;
      await comeBack(w, view);
      assert.equal(can(), false, "the 24th there");
      process.env.TZ = "Pacific/Auckland";
      W.clock.now += 2 * MINUTE;
      await comeBack(w, view);
      await view.press("I prayed for Ben Kindly");
      assert.deepEqual(w.f.sent("pray").map((body) => body.today), ["2026-12-24", "2026-12-25"]);
      process.env.TZ = "America/New_York";
      W.clock.now += 2 * MINUTE;
      await comeBack(w, view);
      assert.equal(can(), false, "prayed on a later day than this one");
    } finally {
      process.env.TZ = "UTC";
    }
    w.events.push(prayed, prayed);
    view.close();
  });

  await test("a friend's card says nothing of anyone else: not who was asked, not who prayed, not how many; and an answered one has the answer and no button", async (w) => {
    friendsOfAda(w);
    request(w, "user_b", { to: ["user_a", "user_c"], prayed: [{ by: "user_c", day: "2026-12-23", at: stamped(HOUR) }] });
    request(w, "user_c", { answeredAt: stamped(MINUTE), line: "It went well" });
    const view = await openFriends(w);
    const nodes = view.draw();
    const cards = rows(nodes).filter((row) => row.includes(THEIRS));
    assert.deepEqual(cards, [`Cal Morrow, Today, 10:00 AM, Answered, ${THEIRS}, It went well`, `Ben Kindly, Today, 10:00 AM, ${THEIRS}`]);
    assert.ok(!textOf(nodes).some((line) => /prayed for you|Shared with/.test(line)));
    assert.deepEqual(labelsOf(nodes, "Pressable").filter((label) => label.startsWith("I prayed")), ["I prayed for Ben Kindly"]);
    view.close();
  });

  await test("a request that is gone, ended or answered meanwhile says so and leaves with the list read again; offline nothing is sent and the card stays", async (w) => {
    friendsOfAda(w);
    const row = request(w, "user_b");
    const view = await openFriends(w);
    setOnline(w, false);
    let nodes = await view.press("I prayed for Ben Kindly");
    assert.deepEqual([notices(nodes), w.f.sent("pray").length], [[words(w).groups.post.actionOffline], 0]);
    setOnline(w, true);
    await settled(view);
    w.f.prayers = [];
    nodes = await view.press("I prayed for Ben Kindly");
    assert.deepEqual(notices(nodes), ["This request isn’t there anymore."]);
    assert.ok(!has(nodes, "Asked of you") && !rows(nodes).some((line) => line.includes(row.words)));
    view.close();
  });

  await test("a report from the card's menu: the four reasons; a worry shows the help line and leaves the card where it is; another takes it away at once, and nothing says what came of it", async (w) => {
    friendsOfAda(w);
    request(w, "user_b");
    const view = await openFriends(w);
    const { memberMenu, reason } = words(w).groups.a11y;
    const { reasons, thanksWorried } = words(w).groups.report;
    // The friend's row has a menu under the same name; the card's comes first.
    const openCard = async () => {
      const [menu] = view.draw().filter((node) => node.type === "Pressable" && node.props.accessibilityLabel === memberMenu("Ben Kindly"));
      menu.props.onPress();
      const nodes = await view.still();
      return labelsOf(inside(nodes, sheets(nodes)[0]), "Pressable");
    };
    assert.deepEqual(await openCard(), ["Report"]);
    await view.press("Report");
    await W.advance(1_000);
    let nodes = await view.still();
    assert.deepEqual(labelsOf(inside(nodes, sheets(nodes)[0]), "Pressable"), Object.keys(reasons).map((key) => reason(reasons[key])));
    nodes = await atOnce(w, () => view.press(reason(reasons.worried)));
    assert.equal(nodes.filter((node) => node.type === "HelpLine").length, 1);
    assert.ok(textOf(nodes).some((line) => line === thanksWorried("support@nouvrix.com")));
    assert.ok(rows(nodes).some((row) => row.includes(THEIRS)), "a worry hides nothing, not for a moment");
    nodes = await tapPrimary(view, words(w).groups.report.done);
    assert.ok(rows(nodes).some((row) => row.includes(THEIRS)));
    await openCard();
    await view.press("Report");
    await W.advance(1_000);
    await view.still();
    nodes = await atOnce(w, () => view.press(reason(reasons.unkind)));
    assert.ok(!rows(nodes).some((row) => row.includes(THEIRS)), "at once");
    assert.deepEqual(w.f.sent("report-request").map((body) => body.reason), ["worried", "unkind"]);
    assert.equal(w.f.pairs.length, 2, "the friendship stays");
    view.close();
  });
}

// ================================================================== your requests
async function mineChecks() {
  await test("your requests: with how many friends it is shared and who prayed, the latest first, five names and then how many more; one friends no longer see says so", async (w) => {
    friendsOfAda(w);
    const { prayedFor } = text(w);
    assert.equal(prayedFor(["Ana"], 0), "Ana prayed for you.");
    assert.equal(prayedFor(["Ana", "Ben"], 0), "Ana and Ben prayed for you.");
    assert.equal(prayedFor(["Ana", "Ben", "Cal"], 0), "Ana, Ben and Cal prayed for you.");
    const crowd = Array.from({ length: 9 }, (_, n) => `user_m${n + 1}`);
    crowd.forEach((id, n) => {
      w.f.profiles[id] = { name: `Friend ${n + 1}`, picture: null, code: `MANYYYY${n + 2 > 9 ? "A" : n + 2}`, on: true };
      w.f.pairs.push({ from: id, to: "user_a", since: stamped(0) });
    });
    own(w, { to: crowd, prayed: crowd.map((by) => ({ by, day: "2026-12-24", at: stamped(0) })) });
    own(w, { shown: false, at: stamped(40 * 24 * HOUR), prayed: [{ by: "user_b", day: "2026-12-01", at: stamped(0) }] });
    const view = await openFriends(w);
    const said = rows(view.draw()).filter((row) => row.includes(OWN));
    assert.deepEqual(said, [
      `Today, 10:00 AM, ${OWN}, Shared with 9 friends, Friend 9, Friend 8, Friend 7, Friend 6, Friend 5 and 4 more prayed for you.`,
      `Nov 14, 12:00 PM, ${OWN}, No longer shown to your friends., Ben Kindly prayed for you.`,
    ]);
    // A friend who is gone is counted and named no more; with none left, nobody sees it.
    w.f.pairs = [];
    W.clock.now += MINUTE;
    const nodes = await comeBack(w, view);
    assert.ok(rows(nodes).every((row) => !row.includes(OWN) || row.endsWith("No longer shown to your friends.")));
    assert.ok(!hasPrimary(nodes, text(w).ask));
    view.close();
  });

  await test("“Mark as answered”: a sheet with a line that may be left out; without one nothing asks for the AI permission; the card then says “Answered” with the line and offers nothing more", async (w) => {
    friendsOfAda(w);
    own(w);
    allowAi(w, false);
    const view = await openFriends(w);
    await view.press(text(w).markAnswered);
    let nodes = view.draw();
    assert.ok(has(nodes, "Share how it was answered (optional)"));
    assert.deepEqual([fieldOf(nodes).props.maxLength, primary(nodes, text(w).markAnswered).disabled], [200, false]);
    await tapPrimary(view, text(w).markAnswered);
    await W.advance(1_000);
    nodes = await settled(view);
    assert.deepEqual([w.f.sent("answer-request").map((body) => Object.keys(body).sort()), sheets(nodes).length], [[["action", "requestId"]], 0]);
    assert.ok(rows(nodes).some((row) => row === `Today, 10:00 AM, Answered, ${OWN}, Shared with 2 friends`));
    assert.ok(!labelsOf(nodes, "Pressable").includes(text(w).markAnswered));
    w.events.push(answered);
    view.close();
  });

  await test("an answer's line: the AI permission is asked over the sheet before it is sent, “Not now” keeps the words there, and “Allow” goes on by itself; a refused one says why and stays", async (w) => {
    friendsOfAda(w);
    own(w);
    allowAi(w, false);
    const view = await openFriends(w);
    await view.press(text(w).markAnswered);
    await type(view, " I got the job. ");
    let nodes = await tapPrimary(view, text(w).markAnswered);
    assert.deepEqual([w.f.sent("answer-request").length, sheets(nodes).map((sheet) => sheet.type)], [0, ["BottomSheet", "Modal", "AiPermissionSheet"]]);
    permission(nodes).onNotNow();
    nodes = await settled(view);
    assert.deepEqual([fieldOf(nodes).props.value, w.f.sent("answer-request").length], [" I got the job. ", 0]);
    await type(view, REFUSED);
    nodes = await tapPrimary(view, text(w).markAnswered);
    permission(nodes).onAllow();
    nodes = await settled(view);
    assert.ok(has(nodes, text(w).refused));
    assert.equal(fieldOf(nodes).props.value, REFUSED);
    await type(view, " I got the job. ");
    await tapPrimary(view, text(w).markAnswered);
    await W.advance(1_000);
    nodes = await settled(view);
    assert.ok(rows(nodes).some((row) => row === `Today, 10:00 AM, Answered, ${OWN}, I got the job., Shared with 2 friends`));
    assert.deepEqual(w.f.sent("answer-request").map((body) => body.line), [REFUSED, "I got the job."]);
    w.events.push(answered);
    view.close();
  });

  await test("“Remove” asks first and says what it does; removed, the request is gone at once for everyone, and nothing is counted", async (w) => {
    friendsOfAda(w);
    own(w);
    const view = await openFriends(w);
    const { menu } = text(w).a11y;
    assert.deepEqual(await menuOf(view, menu), ["Remove"]);
    let nodes = await choose(view, menu, "Remove");
    assert.ok(has(nodes, "Remove this request?") && has(nodes, "Your friends won’t see it anymore."));
    nodes = await atOnce(w, () => confirm(view, "Remove"));
    assert.deepEqual([w.f.prayers, w.f.sent("remove-request").length], [[], 1]);
    assert.ok(!has(nodes, text(w).mineTitle));
    view.close();
  });

  await test("each list shows five cards, then “Show all”; a friend's request comes before the button and the person's own after it, then the friends", async (w) => {
    friendsOfAda(w);
    for (let n = 0; n < 6; n += 1) request(w, "user_b", { at: stamped((n + 1) * HOUR), words: `${THEIRS}, ${n + 1}` });
    for (let n = 0; n < 7; n += 1) own(w, { at: stamped((n + 1) * HOUR), words: `${OWN}, ${n + 1}` });
    const view = await openFriends(w);
    const cards = (what) => rows(view.draw()).filter((row) => row.includes(what)).length;
    assert.deepEqual([cards(THEIRS), cards(OWN)], [5, 5]);
    const more = view.draw().filter((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Show all");
    assert.equal(more.length, 2);
    more[1].props.onPress();
    await view.still();
    assert.deepEqual([cards(THEIRS), cards(OWN)], [5, 7]);
    const said = textOf(view.draw());
    const order = ["Asked of you", "Your requests", "Your friends", "Invite a friend"].map((title) => said.indexOf(title));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.ok(!order.includes(-1));
    view.close();
  });
}

// ================================================================== memory, taps, words
async function restChecks() {
  await test("one answer at a time, and a read begun before a change never undoes it", async (w) => {
    friendsOfAda(w);
    request(w, "user_b");
    own(w);
    const view = await openFriends(w);
    w.f.hold.pray = deferred();
    only(view.draw(), "I prayed for Ben Kindly").props.onPress();
    let nodes = await view.still();
    for (const label of ["I prayed for Ben Kindly", text(w).markAnswered]) assert.equal(only(nodes, label).props.disabled, true, label);
    // A read of the whole view set out before the server had the prayer.
    const old = w.f.answer("user_a", { action: "home" });
    w.f.next.push(old);
    w.f.hold.home = deferred();
    void w.use("@/data/friendRepository").refreshFriends(true);
    w.f.hold.pray.resolve();
    delete w.f.hold.pray;
    await view.still();
    w.f.hold.home.resolve();
    delete w.f.hold.home;
    nodes = await settled(view);
    assert.ok(has(nodes, "You prayed today"));
    w.events.push(prayed);
    view.close();
  });

  await test("sign-out: the words being typed, what friends asked, the answer that waits and the copies waited for all go", async (w) => {
    friendsOfAda(w);
    request(w, "user_b");
    const { readDraft, keepDraft, forgetPrayerMemory, shareRequest } = w.use("@/data/friendPrayerRepository");
    const { readFriends, forgetFriendMemory } = w.use("@/data/friendRepository");
    const { useFriendStore } = w.use("@/store/friendStore");
    const view = await openFriends(w);
    await withQueue(w, W.crisisResult);
    keepDraft({ words: OWN, friends: null, keep: true });
    assert.equal((await shareRequest()).kind, "ok");
    keepDraft({ words: OWN, friends: ["user_b"], keep: false });
    useFriendStore.getState().setLeftShare({ kind: "heavy", helpKind: "crisis", words: HEAVY });
    view.close();
    forgetPrayerMemory();
    forgetFriendMemory();
    assert.deepEqual([readDraft(), readFriends().home, useFriendStore.getState().leftShare], [{ words: "", friends: null, keep: true }, null, null]);
    await W.advance(2_000);
    await W.settle(30);
    assert.equal(w.f.sent("remove-request").length, 0, "nobody waits for that copy any more");
    w.events.push(shared);
  });

  await test("the words are the prompt's own, with the app's marks, and the limits in them are the ones the person is told", async (w) => {
    const said = text(w);
    assert.equal(said.sharedWith(1), "Shared with 1 friend");
    assert.equal(said.sharedWith(3), "Shared with 3 friends");
    const all = JSON.stringify(said, (_, value) => (typeof value === "function" ? value(["x"], 1) : value));
    assert.doesNotMatch(all, /'/, "typographic marks");
    assert.equal(words(w).friends.notify, "Get a note when someone would like to be your friend, asks you to pray, or prays for you.", "the question before the phone's own says what a yes is for");
    assert.match(said.refused, /^This can’t be shared with your friends\. Please leave out anything unkind, contact details, and anything told in confidence\.$/);
    const { MIN_TEXT_LENGTH, PRAYER_REQUEST_MAX_LENGTH, PRAYER_ANSWER_MAX_LENGTH } = w.use("@/constants/app");
    const sql = require("node:fs").readFileSync(require("node:path").join(process.env.GRACEHUSH_REPO ?? process.cwd(), "supabase/migrations/20261225120000_prayer_requests.sql"), "utf8");
    assert.ok(sql.includes(`char_length(words) between ${MIN_TEXT_LENGTH} and ${PRAYER_REQUEST_MAX_LENGTH}`));
    assert.ok(sql.includes(`char_length(answer_line) between 1 and ${PRAYER_ANSWER_MAX_LENGTH}`));
  });
}

runSuite("prayer requests", [askChecks, heavyChecks, copyChecks, askedChecks, mineChecks, restChecks]);
