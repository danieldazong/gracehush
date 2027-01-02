// Scholar's tab, its History and the first lines of a conversation (2027-01-01, the lead): the conversations are behind the clock in the
// tab's header and no longer on the tab; a microphone beside it starts the live talk, as the hero's button does; and the line that says
// who Scholar is for opens a conversation instead of closing the tab. The app's real screens, drawn in Node into a plain tree
// (../bible-marks/screens.cjs) over the fake Supabase, pressing their own buttons. run.cjs beside this holds the hooks and the rules
// behind them. A finger's own movement and the look are the phone's to show: here a row is told that it was swiped. Since 2027-01-02 the
// live talk's page too, over the real talk service, with ElevenLabs' package as it behaves (`elevenLabs`).
//
//   node --no-warnings supabase/tests/scholar/screens.cjs          (from the repo root; needs Node 22.5 or newer)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/scholar/screens.cjs
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either).
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { deferred, drawWith, inside, labelsOf, makeRig, only, openScreen, textOf } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((name) => [name, name])) });
const jsx = (type, props, key) => ({ type, props, key });
const HOUR = 3_600_000;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let passed = 0;
const failures = [];

// The gesture library's row: it draws what the app gives it, the red button under the row included, and a check swipes it with `swipe`
// (what the library tells the app when a finger opens it) and reads how often it was asked to close.
function swipeable(w, rig) {
  const react = w.use("react");
  return function Swipeable(props) {
    const [row] = react.useState(() => ({ open: false, closes: 0, methods: null }));
    row.props = props;
    row.methods ??= {
      close: () => {
        row.closes += 1;
        if (row.open) row.props.onSwipeableWillClose?.("right");
        row.open = false;
      },
      openRight: () => {
        row.open = true;
        row.props.onSwipeableWillOpen?.("left");
      },
    };
    react.useEffect(() => {
      props.ref.current = row.methods;
      rig.swipes.add(row);
      return () => void rig.swipes.delete(row);
    }, []);
    const under = { type: "Under", props: { children: props.renderRightActions(null, null, row.methods) } };
    return jsx("Swipeable", { dragOffsetFromLeft: props.dragOffsetFromLeft, overshootRight: props.overshootRight, children: [under, props.children] });
  };
}

// ElevenLabs' package as the talk's page meets it (read in @elevenlabs/react 1.22.0): each provider holds one connection, a start is
// ignored without a word while an earlier one of the same provider is still on its way or open, and what a connection says goes to the
// callbacks its provider was given, also after the provider has gone. rig.providers: each one drawn, oldest first.
function elevenLabs(w, rig) {
  rig.providers = [];
  let drawn = null;
  return {
    __esModule: true,
    ConversationProvider: ({ children, ...callbacks }) => {
      const [provider] = w.use("react").useState(() => {
        const made = { starts: 0, busy: false };
        rig.providers.push(made);
        return made;
      });
      Object.assign(provider, callbacks);
      drawn = provider;
      return children;
    },
    useConversationControls: () => {
      const provider = drawn;
      return {
        startSession: () => {
          if (provider.busy) return;
          provider.busy = true;
          provider.starts += 1;
        },
        endSession: () => undefined,
        sendUserMessage: () => undefined,
      };
    },
    useConversationInput: () => ({ setMuted: () => undefined }),
    useRawConversation: () => null,
  };
}

async function test(name, run, { voice = true, tier = "pro", seed, counted = false } = {}) {
  if (process.env.ONLY !== undefined && !process.env.ONLY.split("|").some((part) => name.includes(part))) return;
  W.installClock();
  W.installVirtualDate();
  // Sunday 25 October 2026, noon.
  W.clock.now = W.BASE;
  const rig = makeRig();
  rig.swipes = new Set();
  delete rig.fakes["@/components/ScreenHeader"];
  Object.assign(rig.native, {
    ...host("KeyboardAvoidingView"),
    Linking: { openSettings: async () => undefined },
    Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
    NativeModules: voice ? { WebRTCModule: {}, LivekitReactNativeModule: {} } : {},
  });
  const gesture = { __esModule: true };
  const eleven = { __esModule: true };
  const fakes = {
    ...rig.fakes,
    "@/constants/images": { images: {}, scholarScenes: [1, 2] },
    "expo-linear-gradient": host("LinearGradient"),
    "react-native-gesture-handler": host("GestureHandlerRootView"),
    "react-native-gesture-handler/ReanimatedSwipeable": gesture,
    ...Object.fromEntries(
      [
        "ConfirmDialog", "GlassSurface", "HelpLine", "ShareSheet", "UserAvatar",
        "scholar/ConversationNotice", "scholar/ScholarAnswer", "scholar/SuggestionChips", "scholar/TalkSheet", "scholar/TypingIndicator",
        "scholar/UserMessage", "scholar/VoiceAvatar", "scholar/VoicePermissionStep", "scholar/VoiceRows",
      ].map((file) => [`@/components/${file}`, host(file.split("/").at(-1))]),
    ),
    "@/services/recorder": { __esModule: true, getMicPermission: async () => "granted", requestMicPermission: async () => "granted" },
    "@/services/scholarTalk": { __esModule: true, getTalkState: () => IDLE, resetTalk: () => undefined, subscribeTalk: () => () => undefined },
    "./ConversationComposer": host("ConversationComposer"),
    "../journal/AiPermissionSheet": host("AiPermissionSheet"),
    // The live talk's page: its connection, its sound and its moving parts.
    "@elevenlabs/react-native": eleven,
    "@/services/voiceSession": { __esModule: true, installVoiceSession: () => undefined },
    "@/components/scholar/VoiceOrb": host("VoiceOrb"),
    "@/components/scholar/TalkCaptions": host("TalkCaptions"),
    "@/components/scholar/voiceLevels": { __esModule: true, subscribeMicLevel: () => () => undefined },
  };
  // The talk's own checks run over the real service.
  if (counted) delete fakes["@/services/scholarTalk"];
  const w = W.makeLiveWorld({ fakes });
  w.rig = rig;
  drawWith(w, rig);
  gesture.default = swipeable(w, rig);
  Object.assign(eleven, elevenLabs(w, rig));
  const opened = [];
  try {
    await w.signIn();
    w.server.state.serverPlans.user_a = tier;
    const entitlement = w.use("@/store/entitlementStore").useEntitlementStore.getState();
    entitlement.start("user_a", "test_store");
    entitlement.setEntitlement("user_a", tier, null);
    (seed ?? (() => undefined))(w);
    const open = (file, component, props) => {
      const screen = openScreen(w, w.use(file)[component], props);
      opened.push(screen);
      return screen;
    };
    await run({
      w,
      rig,
      copy: w.use("@/constants/copy").copy,
      tab: () => open("@/screens/scholar/ScholarScreen", "ScholarScreen"),
      history: () => open("@/screens/scholar/ScholarHistoryScreen", "ScholarHistoryScreen"),
      conversation: (params) => open("@/screens/scholar/ConversationScreen", "ConversationScreen", { route: { params } }),
      talk: () =>
        open("@/screens/scholar/ScholarTalkScreen", "ScholarTalkScreen", {
          route: { params: { conversationId: id(1) } },
          navigation: { ...rig.navigation, addListener: () => () => undefined },
        }),
    });
    await W.settle(2);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the database refuses");
    assert.deepEqual([w.hapticsCalls, counted ? [] : w.analyticsCalls], [[], []], "nothing here buzzes or is counted");
    for (const line of w.logs) assert.ok(!/user_a|tokA|Finding|heavy|0000-4000/.test(line), `the development log holds ${line.slice(0, 80)}`);
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 8).join("\n    ")}`);
  } finally {
    for (const screen of opened) screen.close();
    w.close();
    W.uninstallVirtualDate();
    W.uninstallClock();
  }
}
const IDLE = { phase: "idle", last: null };

// Conversations as the server holds them, each so long ago.
const AGO = [["Finding Rest In Weariness", 1], ["Finding Peace In The Unknown", 2], ["Finding Courage", 24], ["Finding Your Way", 24 * 4], [null, 24 * 30], ["Finding Home", 24 * 31]];
function put(w, rows = AGO) {
  rows.forEach(([title, hours], n) => {
    const at = W.stamp(W.clock.now - hours * HOUR);
    w.server.state.scholarConversations.push({ id: id(n + 1), user_id: "user_a", entry_id: null, title, is_heavy: title === null, last_message_at: at, created_at: at });
  });
}
const reads = (w, table) => w.server.state.requests.filter((request) => request.path === `/rest/v1/${table}`).length;
const claimed = (w) => {
  const at = W.stamp(W.clock.now);
  w.server.state.scholarFreeUse.push({ user_id: "user_a", conversation_id: id(99), messages: 2, created_at: at, updated_at: at });
};
const rowsOf = (nodes) => nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityHint === "Opens the conversation");
const styleOf = (node) => Object.assign({}, ...[typeof node.props.style === "function" ? node.props.style({ pressed: false }) : node.props.style].flat(Infinity).filter(Boolean));
const listOf = (nodes) => nodes.find((node) => node.type === "FlatList");
const dialogOf = (nodes) => nodes.find((node) => node.type === "ConfirmDialog").props;
// The history, drawn once its rows are there.
const listed = (screen, count) => screen.shown((nodes) => rowsOf(nodes).length === count, `${count} conversations`);
const swipeOf = (rig, title) => [...rig.swipes].find((row) => JSON.stringify(row.props.children.props.accessibilityLabel).includes(title));
const redOf = (nodes, title) => {
  const row = nodes.find((node) => node.type === "Swipeable" && inside(nodes, node).some((other) => other.type === "text" && other.text === title));
  return inside(nodes, row).find((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Delete");
};

// An account that may talk: both permissions given, and its conversation (a heavy one with a help line, when asked).
const mayTalk = (heavy = false) => (w) => {
  const at = new Date(W.clock.now).toISOString();
  const prefs = w.use("@/store/profilePrefsStore").useProfilePrefsStore.getState();
  prefs.setAiPermission("user_a", at);
  prefs.setVoicePermission("user_a", at);
  const made = W.stamp(W.clock.now - HOUR);
  w.server.state.scholarConversations.push({ id: id(1), user_id: "user_a", entry_id: null, title: null, is_heavy: heavy, last_message_at: made, created_at: made });
};
const buttonsOf = (nodes) => nodes.filter((node) => node.type === "PrimaryButton").map((node) => node.props.label);
const pressButton = (nodes, label) => nodes.find((node) => node.type === "PrimaryButton" && node.props.label === label).props.onPress();

(async () => {
  // ================================================================ the live talk's page (2027-01-02)
  await test("talk page: a talk ElevenLabs leaves before Scholar is heard could not start; Try again begins another with a connection of its own", async ({ w, rig, talk, copy }) => {
    const words = copy.scholar.talk;
    const page = talk();
    const state = () => w.use("@/services/scholarTalk").getTalkState().phase;
    await page.shown(() => rig.providers[0]?.starts === 1, "the first connection");
    assert.ok(textOf(page.draw()).includes(words.status.connecting));
    const [first] = rig.providers;
    first.onConnect();
    first.onDisconnect();
    const nodes = await page.shown((all) => textOf(all).includes(words.failed.start), "it could not start");
    assert.ok(!textOf(nodes).includes(words.ended.dropped), "nothing was interrupted");
    assert.deepEqual(buttonsOf(nodes), ["Try again", "Close"]);
    assert.ok(rig.said.includes(words.failed.start) && !rig.said.includes(words.ended.dropped), `a screen reader hears it: ${rig.said.join(" | ")}`);

    // The first provider may still hold its connection, and would ignore a second start.
    pressButton(nodes, "Try again");
    await page.shown(() => rig.providers.at(-1).starts === 1 && state() === "connecting", "the second try connects");
    assert.deepEqual(rig.providers.map((provider) => provider.starts), [1, 1]);
    // What the first connection still says is not about this talk.
    first.onDisconnect();
    first.onError();
    await W.settle(3);
    assert.equal(state(), "connecting");

    const second = rig.providers[1];
    second.onConnect();
    second.onModeChange({ mode: "speaking" });
    const live = await page.still();
    assert.deepEqual(buttonsOf(live), []);
    assert.ok(labelsOf(live, "Pressable").includes("End talk"));
    second.onDisconnect();
    const over = await page.shown((all) => textOf(all).includes(words.ended.dropped), "interrupted, once Scholar was heard");
    assert.deepEqual(buttonsOf(over), ["Back to conversation"]);
  }, { seed: mayTalk(), counted: true });

  await test("talk page: a connection that never comes keeps saying it connects, then that it could not start; Close goes back", async ({ rig, talk, copy }) => {
    const words = copy.scholar.talk;
    const page = talk();
    await page.shown(() => rig.providers[0]?.starts === 1, "the connection asked for");
    await W.advance(19_000);
    assert.ok(textOf(page.draw()).includes(words.status.connecting));
    await W.advance(1_500);
    const nodes = await page.shown((all) => textOf(all).includes(words.failed.start), "it could not start");
    assert.ok(!rig.said.includes(words.status.ending) && !rig.said.includes(words.ended.dropped), rig.said.join(" | "));
    pressButton(nodes, "Close");
    assert.deepEqual(rig.navigated, [["back"]]);
  }, { seed: mayTalk(), counted: true });

  await test("talk page: in a heavy conversation it stays as the readers approved it, with its help line and no Try again", async ({ rig, talk, copy }) => {
    const words = copy.scholar.talk;
    const page = talk();
    await page.shown(() => rig.providers[0]?.starts === 1, "the connection");
    rig.providers[0].onConnect();
    rig.providers[0].onDisconnect();
    const nodes = await page.shown((all) => textOf(all).includes(words.ended.dropped), "as before");
    assert.deepEqual(buttonsOf(nodes), ["Back to conversation"]);
    assert.equal(nodes.filter((node) => node.type === "HelpLine").length, 1);
  }, { seed: mayTalk(true), counted: true });

  // ================================================================ the tab
  await test("the tab shows no conversation and asks the server for none; it ends with the AI reminder alone", async ({ w, tab, copy }) => {
    const nodes = await tab().still();
    const words = textOf(nodes);
    for (const gone of [...AGO.map(([title]) => title), "Recent conversations", "See all", copy.scholar.adultsLine]) assert.ok(!words.includes(gone), String(gone));
    assert.equal(reads(w, "scholar_conversations"), 0);
    assert.ok(words.includes("Start with a question") && words.includes(copy.scholar.hero.title), "the rest of the tab stays");
    assert.ok(!words.includes("Hard days, held."), "the old headline is gone");
    assert.equal(words.filter((line) => line === copy.scholar.aiLine).length, 1);
    assert.deepEqual(nodes.filter((node) => node.type === "ScrollView" && node.props.refreshControl !== undefined), [], "nothing to pull for");
  }, { seed: put });

  await test("the header has the clock, then the microphone, then the picture; the clock opens History, once", async ({ tab, rig }) => {
    const screen = tab();
    const labels = labelsOf(await screen.still(), "Pressable");
    assert.deepEqual(labels.slice(0, 2), ["History", "Talk with Scholar"]);
    assert.match(labels[2], /profile/i, "the picture is last");
    await screen.press("History");
    await screen.press("History");
    await screen.press("Talk with Scholar");
    assert.deepEqual(rig.navigated, [["ScholarHistory"]], "a second tap before the screen is covered does nothing");
  });

  await test("the microphone and the hero's button start the same talk; the ask bar's microphone speaks a message", async ({ tab, rig }) => {
    for (const label of ["Talk with Scholar", "Talk it through", "Speak to Scholar"]) {
      const screen = tab();
      await screen.still();
      await screen.press(label);
      screen.close();
    }
    assert.deepEqual(rig.navigated, [["Conversation", { compose: "talk" }], ["Conversation", { compose: "talk" }], ["Conversation", { compose: "speak" }]]);
  });

  await test("a free account whose free conversation waits opens the talk from both, with no word of Pro", async ({ tab, rig }) => {
    const screen = tab();
    const nodes = await screen.shown((all) => labelsOf(all).includes("Talk it through"), "the free conversation read");
    assert.ok(!labelsOf(nodes, "Pressable").some((label) => /\bPro$/.test(label)), labelsOf(nodes, "Pressable").join(" | "));
    await screen.press("Talk with Scholar");
    assert.deepEqual(rig.navigated, [["Conversation", { compose: "talk" }]]);
  }, { tier: "free" });

  await test("once it is used both show the plans, and a screen reader hears Pro first", async ({ tab, rig }) => {
    for (const label of ["Talk with Scholar, Pro", "Talk it through, Pro"]) {
      const screen = tab();
      const nodes = await screen.shown((all) => labelsOf(all).includes(label), label);
      assert.equal(only(nodes, label).props.accessibilityHint, "Part of GraceHush Pro.");
      await screen.press(label);
      screen.close();
    }
    assert.deepEqual(rig.navigated, [["Paywall", { source: "scholar", reason: "talk" }], ["Paywall", { source: "scholar", reason: "talk" }]]);
  }, { tier: "free", seed: claimed });

  await test("a build that cannot hold a talk has the clock and no microphone beside it", async ({ tab }) => {
    const labels = labelsOf(await tab().still(), "Pressable");
    assert.equal(labels[0], "History");
    assert.ok(!labels.some((label) => /^Talk/.test(label)), labels.join(" | "));
  }, { voice: false });

  await test("beside the header's buttons the name gives way, on one line; the other tabs' header is as it was", async ({ w, tab, rig }) => {
    const nameOf = (nodes) => nodes.find((node) => node.type === "Text" && node.props.adjustsFontSizeToFit);
    const nodes = await tab().still();
    const name = nameOf(nodes);
    assert.deepEqual([name.props.numberOfLines, name.props.accessibilityLabel, /\bshrink\b/.test(name.props.className)], [1, "GraceHush, Scholar", true]);
    assert.ok(nodes.some((node) => node.props?.className === "shrink" && inside(nodes, node).includes(name)), "the lockup's own box gives way with it");
    const plain = openScreen(w, w.use("@/components/ScreenHeader").ScreenHeader, { title: "Plans" });
    const buttons = labelsOf(await plain.still(), "Pressable");
    assert.equal(buttons.length, 1, buttons.join(" | "));
    plain.close();
    assert.deepEqual(rig.navigated, []);
  });

  // ================================================================ the history
  await test("History: every conversation in its group's card, with the time as short as the heading allows and the whole day for a screen reader", async ({ w, history }) => {
    const nodes = await listed(history(), 6);
    assert.deepEqual(
      nodes.filter((node) => node.type === "Text" && node.props.accessibilityRole === "header").map((node) => textOf(inside(nodes, node))[0]),
      ["History", "Today", "Yesterday", "Previous 7 days", "September 2026"],
    );
    assert.deepEqual(rowsOf(nodes).map((row) => textOf(inside(nodes, row))), [
      ["Finding Rest In Weariness", "11:00 AM"],
      ["Finding Peace In The Unknown", "10:00 AM"],
      ["Finding Courage", "12:00 PM"],
      ["Finding Your Way", "Wednesday"],
      ["A conversation with Scholar", "Sep 25"],
      ["Finding Home", "Sep 24"],
    ]);
    assert.deepEqual(rowsOf(nodes).map((row) => row.props.accessibilityLabel).slice(1, 4), [
      "Finding Peace In The Unknown, Today, 10:00 AM",
      "Finding Courage, Yesterday, 12:00 PM",
      "Finding Your Way, Oct 21, 12:00 PM",
    ]);
    // The card's corners: round at the top of a group's first row and at the foot of its last, and a hairline between two rows.
    const cards = nodes.filter((node) => node.type === "View" && /\bborder-l\b/.test(node.props.className ?? ""));
    assert.deepEqual(
      cards.map((card) => [/rounded-t-card border-t/.test(card.props.className), /rounded-b-card border-b/.test(card.props.className), inside(nodes, card).some((node) => /\bdivider\b/.test(node.props?.className ?? ""))]),
      [[true, false, true], [false, true, false], [true, true, false], [true, true, false], [true, false, true], [false, true, false]],
    );
    // The clip is a view of its own inside the card's edge, with the same corners: on one view iOS draws the row over the edge there.
    for (const card of cards) {
      const clip = inside(nodes, card).find((node) => /\boverflow-hidden\b/.test(node.props?.className ?? ""));
      const corners = (node) => (node.props.className.match(/rounded-[tb]-card/g) ?? []).join(" ");
      assert.ok(!/overflow-hidden/.test(card.props.className) && corners(clip) === corners(card), `${card.props.className} | ${clip?.props.className}`);
    }
    assert.equal(reads(w, "scholar_conversations"), 1, "one page, once");
  }, { seed: put });

  await test("History: a tap opens the conversation, once; the chevron goes back", async ({ rig, history }) => {
    const screen = history();
    const [first, second] = rowsOf(await listed(screen, 6));
    first.props.onPress();
    second.props.onPress();
    assert.deepEqual(rig.navigated, [["Conversation", { conversationId: id(1) }]]);
    await screen.press("Back");
    assert.deepEqual(rig.navigated.at(-1), ["back"]);
  }, { seed: put });

  await test("History: a swipe shows Delete, which asks first; kept, nothing is sent and the row closes; deleted, it is gone here and on the server", async ({ w, rig, history, copy }) => {
    const screen = history();
    await listed(screen, 6);
    const row = swipeOf(rig, "Courage");
    row.methods.openRight();
    redOf(await screen.still(), "Finding Courage").props.onPress();
    let dialog = dialogOf(await screen.still());
    assert.deepEqual([dialog.visible, dialog.title, dialog.tone], [true, copy.scholar.delete.title, "destructive"]);
    dialog.onCancel();
    assert.equal(dialogOf(await screen.still()).visible, false);
    assert.deepEqual([row.open, w.server.state.scholarConversations.length], [false, 6]);
    row.methods.openRight();
    redOf(await screen.still(), "Finding Courage").props.onPress();
    dialogOf(await screen.still()).onConfirm();
    const nodes = await listed(screen, 5);
    assert.ok(!textOf(nodes).includes("Finding Courage") && !textOf(nodes).includes("Yesterday"), "its heading goes with it");
    assert.ok(!w.server.state.scholarConversations.some((one) => one.title === "Finding Courage"));
    assert.equal(dialogOf(nodes).visible, false);
    assert.deepEqual(rig.said, ["Conversation deleted"]);
  }, { seed: put });

  await test("History: one row stands open at a time; a scroll closes it, and so does a conversation that opens", async ({ rig, history }) => {
    const screen = history();
    let nodes = await listed(screen, 6);
    const [rest, peace] = [swipeOf(rig, "Rest"), swipeOf(rig, "Peace")];
    rest.methods.openRight();
    await screen.still();
    assert.equal(rest.open, true);
    peace.methods.openRight();
    nodes = await screen.still();
    assert.deepEqual([rest.open, peace.open], [false, true]);
    listOf(nodes).props.onScrollBeginDrag();
    await screen.still();
    assert.equal(peace.open, false);
    const closes = peace.closes;
    listOf(nodes).props.onScrollBeginDrag();
    assert.equal(peace.closes, closes, "a closed row is left alone");
    rest.methods.openRight();
    rowsOf(await screen.still())[3].props.onPress();
    assert.equal(rest.open, false);
  }, { seed: put });

  await test("History: a closed row leaves a finger that moves right to the way back; an open one takes it to close", async ({ rig, history }) => {
    const screen = history();
    const offsets = (nodes) => nodes.filter((node) => node.type === "Swipeable").map((node) => node.props.dragOffsetFromLeft);
    const nodes = await listed(screen, 6);
    assert.ok(offsets(nodes).every((offset) => offset > rig.window.width), offsets(nodes).join(" "));
    assert.ok(nodes.filter((node) => node.type === "Swipeable").every((node) => node.props.overshootRight === false), "the row stops at the button");
    const row = swipeOf(rig, "Peace");
    row.methods.openRight();
    assert.deepEqual(offsets(await screen.still()).map((offset) => offset <= 10), [false, true, false, false, false, false]);
    row.methods.close();
    assert.ok(offsets(await screen.still()).every((offset) => offset > rig.window.width));
  }, { seed: put });

  await test("History: a screen reader meets no hidden Delete button, and deletes from the row's own action; a long press offers it in a sheet", async ({ rig, history }) => {
    const screen = history();
    let nodes = await listed(screen, 6);
    for (const red of nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Delete")) {
      const over = nodes.filter((node) => red.at.startsWith(`${node.at}/`)).some((node) => node.props.accessibilityElementsHidden === true && node.props.importantForAccessibility === "no-hide-descendants");
      assert.ok(over, "the button under a row is not in the tree a screen reader walks");
    }
    const row = rowsOf(nodes)[0].props;
    assert.deepEqual(row.accessibilityActions, [{ name: "delete", label: "Delete conversation" }]);
    row.onAccessibilityAction();
    assert.equal(dialogOf(await screen.still()).visible, true);
    dialogOf(await screen.still()).onCancel();
    row.onLongPress();
    nodes = await screen.still();
    const sheet = nodes.find((node) => node.type === "BottomSheet");
    assert.ok(textOf(inside(nodes, sheet)).includes("Finding Rest In Weariness"));
    await screen.press("Delete conversation…");
    assert.equal(dialogOf(await screen.still()).visible, false, "not before the sheet has gone");
    await W.advance(1_000);
    assert.equal(dialogOf(await screen.still()).visible, true);
    assert.deepEqual(rig.navigated, []);
  }, { seed: put });

  await test("History: with no conversation there is nothing to search, and a button begins one", async ({ rig, history }) => {
    const screen = history();
    const nodes = await screen.shown((all) => textOf(all).includes("No conversations yet"), "the empty history");
    assert.ok(!nodes.some((node) => node.type === "TextInput"));
    const button = nodes.find((node) => node.type === "PrimaryButton").props;
    assert.equal(button.label, "Start a conversation");
    button.onPress();
    button.onPress();
    assert.deepEqual(rig.navigated, [["Conversation", { compose: "type" }]]);
  });

  await test("History: a search with no match says what was searched for and keeps its field; cleared, the list is back", async ({ history }) => {
    const screen = history();
    let nodes = await listed(screen, 6);
    nodes.find((node) => node.type === "TextInput").props.onChangeText("zebra");
    await screen.still();
    await W.advance(400);
    nodes = await screen.shown((all) => textOf(all).includes("No conversations match “zebra”."), "no match");
    assert.ok(nodes.some((node) => node.type === "TextInput") && !nodes.some((node) => node.type === "PrimaryButton"));
    await screen.press("Clear search");
    await W.advance(400);
    await listed(screen, 6);
  }, { seed: put });

  await test("History: the list runs to the screen's edge, its last card over the home indicator, and the keyboard never covers a result", async ({ history }) => {
    const nodes = await listed(history(), 6);
    assert.deepEqual(nodes.find((node) => node.type === "SafeAreaView").props.edges, ["top"]);
    const list = listOf(nodes).props;
    assert.equal(Object.assign({}, ...[list.contentContainerStyle].flat(Infinity)).paddingBottom, 34 + 24);
    assert.equal(list.automaticallyAdjustKeyboardInsets, true);
    assert.equal(styleOf(rowsOf(nodes)[0]).backgroundColor, "#FFFFFF", "a row covers the red button under it");
    assert.ok(nodes.some((node) => node.type === "GestureHandlerRootView"), "the swipe needs its root");
  }, { seed: put });

  await test("History: while it loads, cards in the list's own shape; with no connection, its words and Try again", async ({ w, history }) => {
    w.server.state.offline = true;
    const screen = history();
    assert.ok(screen.draw().some((node) => node.type === "Skeleton"));
    const nodes = await screen.shown((all) => textOf(all).includes("We couldn’t load your conversations."), "the error");
    w.server.state.offline = false;
    nodes.find((node) => node.type === "PrimaryButton").props.onPress();
    await listed(screen, 6);
  }, { seed: put });

  // ================================================================ a conversation's first lines
  const notes = (nodes, copy) => textOf(nodes).filter((line) => line === copy.scholar.aiLine || line === copy.scholar.adultsLine);

  await test("a new conversation opens with the AI reminder and who Scholar is for; three hours later only the reminder comes again", async ({ w, conversation, copy }) => {
    const [ai, adults] = [copy.scholar.aiLine, copy.scholar.adultsLine];
    assert.equal(adults, "Scholar is for adults. AI companions may not be suitable for some minors.");
    assert.deepEqual(notes(await conversation({}).still(), copy), [ai, adults]);
    const message = (n, ago) => ({ id: id(200 + n), conversation_id: id(1), user_id: "user_a", role: "user", reply_to: null, input_type: "text", status: "ready", error_code: null, is_heavy: false, claimed_at: null, created_at: W.stamp(W.clock.now - ago), content: { blocks: [{ type: "text", text: `WORDS ${n}` }] } });
    w.server.state.scholarMessages.push(message(1, 5 * HOUR), message(2, HOUR));
    const nodes = await conversation({ conversationId: id(1) }).shown((all) => all.filter((node) => node.type === "UserMessage").length === 2, "the two messages");
    assert.deepEqual(notes(nodes, copy), [ai, adults, ai]);
  }, { seed: put });

  await test("a heavy conversation's first lines are as they were: the AI reminder alone", async ({ conversation, copy }) => {
    const nodes = await conversation({ conversationId: id(5) }).shown((all) => notes(all, copy).length > 0, "the conversation");
    assert.deepEqual(notes(nodes, copy), [copy.scholar.aiLine]);
  }, { seed: put });

  await test("opened from a reflection, the line waits until that reflection is read, and never shows when it was a heavy moment", async ({ w, conversation, copy }) => {
    const entries = w.use("@/data/journalRepository");
    const real = entries.getEntry;
    for (const heavy of [false, true]) {
      const row = W.serverRow(heavy ? 2 : 1, heavy ? { is_crisis: true, help_line: "abuse" } : {});
      w.server.state.entries.push(row);
      const read = deferred();
      entries.getEntry = async (entryId) => (await read.promise, real(entryId));
      const screen = conversation({ entryId: row.id });
      assert.deepEqual(notes(await screen.shown((all) => notes(all, copy).length > 0, "the first lines"), copy), [copy.scholar.aiLine], "the reflection is not read yet");
      read.resolve();
      const nodes = await screen.shown((all) => textOf(all).includes("From your reflection"), "the reflection");
      assert.deepEqual(notes(nodes, copy), heavy ? [copy.scholar.aiLine] : [copy.scholar.aiLine, copy.scholar.adultsLine]);
      screen.close();
    }
  });

  // ================================================================ the gesture library
  await test("the gesture library is in History's file alone, which the navigator loads when the route first opens", async () => {
    const uses = [];
    const walk = (folder) => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const file = path.join(folder, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (/\.tsx?$/.test(entry.name) && /from "react-native-gesture-handler/.test(fs.readFileSync(file, "utf8"))) uses.push(entry.name);
      }
    };
    walk(path.join(REPO, "src"));
    assert.deepEqual(uses, ["ScholarHistoryScreen.tsx"]);
    const navigator = fs.readFileSync(path.join(REPO, "src/navigation/RootNavigator.tsx"), "utf8");
    assert.match(navigator, /<Stack\.Screen name="ScholarHistory" getComponent=\{loadHistoryScreen\} \/>/);
    assert.ok(!/^import .*ScholarHistoryScreen/m.test(navigator));
  });

  console.log(`scholar screens: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) {
    console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
    process.exitCode = 1;
  }
})();
