// Draws the app's real screens into a plain tree of what they hold, each component with a frame of its own, on the journal-data world:
// a check reads the words and the labels, and presses the screens' own buttons. Used by the highlights' suite (app.cjs) and the
// search's (../bible-search/app.cjs). What it cannot show is how anything looks: that is the phone's.
const assert = require("node:assert/strict");
const W = require("../journal-data/world.cjs");

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
};

function makeRig() {
  const jsx = (type, props, key) => ({ type, props, key });
  const rig = {
    window: { width: 390, height: 844, fontScale: 1 },
    barHeight: 180,
    reduceMotion: false,
    // The rows of the list that are on or near the screen, and its scrolling.
    rows: { from: 0, to: 12 },
    scrollTo: () => undefined,
    navigated: [],
    // What the screen in front set on itself (a tab's `tabBarStyle`), and what a pushed one changed in its own params.
    options: [],
    params: [],
    scrolls: [],
    said: [],
    // React Native's own clipboard module, or null in a build that has none any more.
    clipboard: { there: true, texts: [] },
    picture: { can: true, made: [], opened: [], making: null, menu: null },
    shared: [],
    entitlements: 0,
  };
  const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((name) => [name, name])) });
  class Value {
    setValue() {}
    interpolate() {
      return this;
    }
  }
  rig.native = {
    ...host("View", "Text", "Pressable", "ScrollView", "TextInput", "ActivityIndicator", "Switch", "RefreshControl"),
    Keyboard: { dismiss: () => undefined },
    StyleSheet: { create: (styles) => styles },
    Platform: { OS: "ios" },
    useWindowDimensions: () => rig.window,
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => rig.reduceMotion,
      addEventListener: () => ({ remove: () => undefined }),
      announceForAccessibility: (message) => void rig.said.push(message),
    },
    Animated: {
      View: "Animated.View",
      Value,
      timing: () => ({ start: (done) => done?.({ finished: true }), stop: () => undefined }),
    },
    Easing: { out: () => null, cubic: null },
    TurboModuleRegistry: {
      get: (name) =>
        name === "Clipboard" && rig.clipboard.there ? { setString: (text) => void rig.clipboard.texts.push(text) } : null,
    },
  };
  rig.fakes = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "react-native-safe-area-context": { SafeAreaProvider: "SafeAreaProvider", SafeAreaView: "SafeAreaView", useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) },
    "expo-image": { Image: "Image" },
    "@/constants/images": { images: {}, playerScenes: Array.from({ length: 20 }, (_, index) => 100 + index) },
    "@/constants/sounds": { sampleDevotional: 1 },
    "@/constants/icons": { penIcon: { android: "edit_note", ios: "square.and.pencil" } },
    "@/services/revenuecat": { __esModule: true, refreshEntitlement: async () => undefined },
    "@/services/externalLinks": {
      __esModule: true,
      canOpenWhatsApp: async () => false,
      openSystemShareFile: (uri) => {
        rig.picture.opened.push(uri);
        return rig.picture.menu?.promise ?? Promise.resolve();
      },
      openSystemShare: async (message) => void rig.shared.push(message),
      shareToApp: async () => undefined,
    },
    "@/services/wordCardShare": {
      __esModule: true,
      canShareWordPicture: () => rig.picture.can,
      makeWordPicture: async (card) => {
        rig.picture.made.push(card);
        await rig.picture.making?.promise;
        return "file:///cache/share/1/card.jpg";
      },
      deleteWordPictures: () => undefined,
    },
    // A sheet draws what it holds while it is open.
    "@/components/BottomSheet": {
      BottomSheet: ({ visible, children, onClose, scrim }) => (visible ? jsx("BottomSheet", { children, onClose, scrim }) : null),
      // The sheet's frame, where a screen draws it itself (an invitation's card): what it holds, then its footer.
      SheetFrame: ({ children, footer, onClose }) => jsx("SheetFrame", { children: [children, footer], onClose }),
    },
    "@/components/Icon": host("Icon"),
    // The clock's colour over a page (the reader's dark theme): drawn as what it asks for.
    "expo-status-bar": host("StatusBar"),
    "@/components/Skeleton": host("Skeleton"),
    "@/components/PrimaryButton": host("PrimaryButton"),
    // The plans' and the day's other parts: what they show is their own suites'.
    "@/components/NoticeBanner": host("NoticeBanner"),
    "@/components/ScreenHeader": host("ScreenHeader"),
    "@/components/reading/FinishCard": host("EarlierJourneysRow", "FinishCard"),
    "@/components/reading/JourneyRow": host("JourneyRow"),
    "@/components/reading/PlanCard": { __esModule: true, PlanCard: "PlanCard", SHELF_CARD_WIDTH: 150 },
    "@/components/reading/PlanShelf": host("PlanShelf"),
    "@/components/reading/ReadingHeroCard": host("ReadingHeroCard"),
    "@/components/reading/ReadingHeroFrame": host("HeroPill", "ReadingHeroFrame", "ReadingHeroLoading"),
    "@/components/reading/ReadingPlayerCard": host("ReadingPlayerCard"),
    "@/components/reading/ProgressBar": host("ProgressBar"),
    "@/components/friends/FriendsView": host("FriendsView"),
    // Today's own cards.
    "@clerk/expo": {
      __esModule: true,
      useAuth: () => ({ userId: "user_a" }),
      useUser: () => ({ user: { firstName: "Ada", primaryEmailAddress: null } }),
    },
    "@/components/AnalyticsConsentCard": host("AnalyticsConsentCard"),
    "@/components/OfflineBanner": host("OfflineBanner"),
    ...Object.fromEntries(
      ["CaptureBar", "EntryCard", "EntrySheets", "ListenAgainCard", "ReadingCard", "TodayHero", "WeekStrip", "WordStack"].map((name) => [
        `@/components/today/${name}`,
        host(name),
      ]),
    ),
    "@/hooks/useReadingGroups": { __esModule: true, useGroupsOpen: () => false, useMyGroups: () => new Map() },
    "@/hooks/useVerseListen": {
      __esModule: true,
      useVerseListen: () => ({ listening: "idle", toggle: () => undefined, notice: { message: "", visible: false } }),
    },
  };
  return rig;
}

// The world draws with the rig: the navigation, the FlatList and the pieces of React the components read.
function drawWith(w, rig) {
  rig.navigation = {
    navigate: (...args) => void rig.navigated.push(args),
    goBack: () => void rig.navigated.push(["back"]),
    setOptions: (options) => void rig.options.push(options),
    setParams: (params) => void rig.params.push(params),
  };
  Object.assign(w.use("@react-navigation/native"), {
    useNavigation: () => rig.navigation,
    useScrollToTop: () => undefined,
    useIsFocused: () => true,
  });
  const react = w.use("react");
  Object.assign(w.use("react-native"), rig.native, {
    // The rows on or near the screen, each under its own key, as a FlatList draws them, between its header and its footer.
    FlatList: ({ data, renderItem, keyExtractor, ListHeaderComponent, ListEmptyComponent, ListFooterComponent, ...props }) => {
      const [{ from, to }, setRows] = react.useState(rig.rows);
      rig.scrollTo = setRows;
      const rows = data.slice(from, to).map((item, index) => ({ ...renderItem({ item, index: from + index }), key: keyExtractor(item) }));
      const part = (element, key) => (element ? { ...element, key } : null);
      const children = [part(ListHeaderComponent, "header"), ...(data.length === 0 ? [part(ListEmptyComponent, "empty")] : rows), part(ListFooterComponent, "footer")];
      return { type: "FlatList", props: { ...props, children } };
    },
  });
  Object.assign(react, {
    Fragment: "Fragment",
    Children: { toArray: (children) => [children].flat(Infinity).filter((child) => child !== null && child !== undefined && typeof child !== "boolean") },
    isValidElement: (value) => typeof value === "object" && value !== null && "props" in value,
  });
}

async function until(check, what, rounds = 250) {
  for (let i = 0; i < rounds; i += 1) {
    if (await check()) return;
    await W.settle(2);
  }
  throw new Error(`never happened: ${what}`);
}

// A screen drawn into the flat list of what it holds. A component keeps its state by its place in the tree, as in React; one that is
// drawn no more is unmounted, and one whose parent gave it new props is drawn again.
function openScreen(w, component, props = {}) {
  const frames = new Map();
  const laidOut = new Set();
  let root = { type: component, props: { navigation: w.rig.navigation, ...props } };
  let seen;
  let out;
  function walk(element, at) {
    if (element === null || element === undefined || typeof element === "boolean") return;
    if (Array.isArray(element)) {
      element.forEach((child, index) => walk(child, `${at}.${child?.key ?? index}`));
      return;
    }
    if (typeof element !== "object") {
      out.push({ type: "text", text: String(element), at: `${at}/text` });
      return;
    }
    const { type, props: given, key } = element;
    const here = `${at}/${typeof type === "function" ? type.name : type}${key === undefined ? "" : `#${key}`}`;
    if (typeof type !== "function") {
      out.push({ type, props: given, at: here });
      if (given.ref && !laidOut.has(`ref ${here}`)) {
        laidOut.add(`ref ${here}`);
        given.ref.current = { scrollTo: (target) => void w.rig.scrolls.push(target) };
      }
      walk(given.children, here);
      return;
    }
    let frame = frames.get(here);
    if (frame === undefined) {
      frame = { props: given };
      frame.handle = w.renderHook(() => type(frame.props));
      frames.set(here, frame);
    } else if (frame.props !== given) {
      frame.props = given;
      frame.handle.rerender();
    }
    seen.add(here);
    walk(frame.handle.result.current, here);
  }
  function draw() {
    seen = new Set();
    out = [];
    walk(root, "");
    for (const [here, frame] of frames) {
      if (seen.has(here)) continue;
      frame.handle.unmount();
      frames.delete(here);
    }
    // What React Native does after a drawing: a view that is new tells its size, once.
    for (const node of out) {
      if (node.props?.onLayout === undefined || laidOut.has(node.at)) continue;
      laidOut.add(node.at);
      node.props.onLayout({ nativeEvent: { layout: { x: 0, y: w.rig.yOf?.(node) ?? 900, width: w.rig.window.width, height: w.rig.barHeight } } });
    }
    return out;
  }
  const screen = {
    draw,
    async shown(check, what) {
      let nodes;
      await until(() => check((nodes = draw())), what);
      // Once more: a drawing can have told a size, or made a state move on.
      await W.settle(3);
      nodes = draw();
      await W.settle(3);
      return draw();
    },
    async still() {
      for (let i = 0; i < 4; i += 1) {
        draw();
        await W.settle(4);
      }
      return draw();
    },
    async press(label, pageY = 300) {
      const { props: button } = only(draw(), label);
      assert.notEqual(button.disabled, true, `"${label}" is not ready`);
      button.onPress({ nativeEvent: { pageY } });
      return screen.still();
    },
    async tap(number, pageY = 300, among = () => true) {
      const [found] = versesOf(draw()).filter((node) => node.number === number && among(node));
      assert.ok(found, `verse ${number} is on the page`);
      found.props.onPress({ nativeEvent: { pageY } });
      return screen.still();
    },
    set: (next) => {
      root = { type: component, props: { ...root.props, ...next } };
    },
    close: () => frames.forEach((frame) => frame.handle.unmount()),
  };
  return screen;
}

// The Today screen, drawn once its verse of the day is there.
async function openToday(w) {
  const today = openScreen(w, w.use("@/screens/journal/JournalFeedScreen").JournalFeedScreen);
  await today.shown((nodes) => labelsOf(nodes, "Pressable").includes("Share the verse of the day"), "the verse of the day");
  return today;
}

const textOf = (nodes) => nodes.filter((node) => node.type === "text").map((node) => node.text);
const labelsOf = (nodes, type) => nodes.filter((node) => type === undefined || node.type === type).map((node) => node.props?.accessibilityLabel).filter(Boolean);
function only(nodes, label) {
  const found = nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityLabel === label);
  assert.equal(found.length, 1, `${found.length} buttons say "${label}" (there are: ${labelsOf(nodes, "Pressable").filter((l) => !l.startsWith("Verse ")).join(" | ")})`);
  return found[0];
}
const inside = (nodes, node) => nodes.filter((other) => other.at.startsWith(`${node.at}/`) || other.at.startsWith(`${node.at}.`));
// The verses a chapter draws, each with its number.
const versesOf = (nodes) =>
  nodes
    .filter((node) => node.type === "Pressable" && /^Verse \d+[.,]/.test(node.props.accessibilityLabel ?? ""))
    .map((node) => ({ ...node, number: Number(/^Verse (\d+)/.exec(node.props.accessibilityLabel)[1]) }));

module.exports = { deferred, drawWith, inside, labelsOf, makeRig, only, openScreen, openToday, textOf, until, versesOf };
