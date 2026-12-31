// The sheet every other sheet is built on (src/components/BottomSheet.tsx), drawn by itself: how it is left (the X, the veil, a pull down)
// and the room at its foot. The app's real TypeScript in Node, drawn into a plain tree by bible-marks/screens.cjs, whose suites use a
// stand-in for it. A finger's own movement is the phone's to show: here the sheet is told where the scroll stands.
//
//   node --no-warnings supabase/tests/sheets/app.cjs          (from the repo root; GRACEHUSH_REPO=<a copy> for another folder)
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { drawWith, inside, makeRig, openScreen, textOf } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
let passed = 0;
const failures = [];

// An animated value that can be asked what it would be at a place of the scroll.
class Value {
  interpolate({ inputRange, outputRange }) {
    return (at) => {
      const from = at < inputRange[1] ? 0 : 1;
      const slope = (outputRange[from + 1] - outputRange[from]) / (inputRange[from + 1] - inputRange[from]);
      return outputRange[from] + (at - inputRange[from]) * slope;
    };
  }
}

async function test(name, run) {
  W.installClock();
  const rig = makeRig();
  delete rig.fakes["@/components/BottomSheet"];
  rig.keyboard = false;
  Object.assign(rig.native, {
    KeyboardAvoidingView: "KeyboardAvoidingView",
    Modal: "Modal",
    Keyboard: { dismiss: () => undefined, isVisible: () => rig.keyboard },
    Animated: { View: "Animated.View", ScrollView: "Animated.ScrollView", Value, event: (map, options) => ({ map, options }) },
  });
  const w = W.makeLiveWorld({ fakes: rig.fakes });
  w.rig = rig;
  drawWith(w, rig);
  try {
    let closed = 0;
    const row = { type: "Text", props: { children: "A row" } };
    const open = async (props = {}, part = "BottomSheet") => {
      const frame = part === "SheetFrame" ? { top: 47, bottom: 34 } : { visible: true };
      const screen = openScreen(w, w.use("@/components/BottomSheet")[part], { ...frame, onClose: () => void (closed += 1), children: row, ...props });
      return screen.still();
    };
    await run({ open, rig, closed: () => closed });
    passed += 1;
  } catch (error) {
    failures.push(name + "\n    " + String(error && error.stack ? error.stack : error).split("\n").slice(0, 8).join("\n    "));
  } finally {
    w.close();
    W.uninstallClock();
  }
}

const styleOf = (node) => Object.assign({}, ...[node.props.style].flat(Infinity).filter((part) => part && typeof part === "object"));
const contentOf = (node) => Object.assign({}, ...[node.props.contentContainerStyle].flat(Infinity).filter(Boolean));
const scrollOf = (nodes) => nodes.find((node) => node.type === "Animated.ScrollView");
// (+ 0: a zero that was turned round is still zero.)
const movesBy = (node, at) => styleOf(node).transform[0].translateY(at) + 0;
const closers = (nodes) => nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Close");
const letGo = (nodes, y, speed) => scrollOf(nodes).props.onScrollEndDrag({ nativeEvent: { contentOffset: { x: 0, y }, ...(speed === undefined ? {} : { velocity: { x: 0, y: speed } }) } });

(async () => {
  await test("a pull down moves the whole sheet with the finger, and nothing slides inside it; an ordinary scroll moves neither", async ({ open }) => {
    const nodes = await open();
    const [sheet, held] = nodes.filter((node) => node.type === "Animated.View" && styleOf(node).transform);
    assert.deepEqual([-120, -30, 0, 40, 600].map((at) => [movesBy(sheet, at), movesBy(held, at)]), [[120, -120], [30, -30], [0, 0], [0, 0], [0, 0]]);
    assert.ok(textOf(inside(nodes, held)).includes("A row"), "what it holds is what stays in place");
    const { map, options } = scrollOf(nodes).props.onScroll;
    assert.ok(map[0].nativeEvent.contentOffset.y instanceof Value && options.useNativeDriver === true, "followed off the JavaScript thread");
  });

  await test("let go far enough past its top, or after a quick flick, it closes; a short or slow pull and an ordinary scroll do not", async ({ open, closed }) => {
    const nodes = await open();
    for (const [y, speed] of [[-56, 0], [-40, -0.5], [-12, -3], [-5, -4], [0, 0], [300, -2], [300, 3], [-20, 2], [-30, undefined]]) letGo(nodes, y, speed);
    assert.equal(closed(), 0);
    letGo(nodes, -57, 0);
    letGo(nodes, -90, undefined);
    letGo(nodes, -20, -1.4);
    assert.equal(closed(), 3);
  });

  await test("with the keyboard up a pull closes nothing, so nothing that is being typed goes by it", async ({ open, closed, rig }) => {
    const nodes = await open();
    rig.keyboard = true;
    letGo(nodes, -200, -3);
    assert.equal(closed(), 0);
    rig.keyboard = false;
    letGo(nodes, -200, -3);
    assert.equal(closed(), 1);
  });

  await test("the X stands where it is asked for, says Close and closes; the veil still closes, and a screen reader then meets one Close", async ({ open, closed }) => {
    const plain = closers(await open());
    assert.deepEqual(plain.map((node) => node.props.accessible), [true], "without an X the veil is the Close a screen reader finds");
    const [veil, cross, ...more] = closers(await open({ closeButton: true }));
    assert.deepEqual([veil.props.accessible, cross.props.accessible, cross.props.accessibilityRole, more.length], [false, undefined, "button", 0]);
    cross.props.onPress();
    veil.props.onPress();
    assert.equal(closed(), 2);
  });

  await test("a finger on the strip with the handle pulls the sheet too: the strip and the handle let it through to the scroll", async ({ open }) => {
    const nodes = await open({ closeButton: true });
    const strip = nodes.find((node) => node.type === "View" && styleOf(node).position === "absolute" && styleOf(node).left === 0);
    assert.equal(strip.props.pointerEvents, "box-none");
    const content = contentOf(scrollOf(nodes));
    assert.deepEqual([styleOf(strip).height, content.paddingTop, content.paddingHorizontal], [50, 50, 24], "what scrolls begins under the strip");
  });

  await test("the room at the foot scrolls with the rest; under a footer it is the footer's", async ({ open }) => {
    assert.equal(contentOf(scrollOf(await open())).paddingBottom, 24 + 34);
    const nodes = await open({ footer: { type: "Text", props: { children: "The footer" } } }, "SheetFrame");
    assert.equal(contentOf(scrollOf(nodes)).paddingBottom, undefined);
    const footer = nodes.find((node) => node.type === "View" && styleOf(node).paddingBottom === 24 + 34);
    assert.deepEqual(textOf(inside(nodes, footer)), ["The footer"]);
    assert.equal(styleOf(footer).paddingHorizontal, 24);
  });

  await test("every menu has the X: the shared menu and Scholar's two", async () => {
    const read = (file) => fs.readFileSync(path.join(REPO, file), "utf8");
    for (const file of ["src/components/prayers/PrayerMenuSheet.tsx", "src/screens/scholar/ConversationScreen.tsx", "src/screens/scholar/ScholarHistoryScreen.tsx"]) assert.equal(read(file).match(/<BottomSheet [^\n]* closeButton>/g)?.length, 1, file);
  });

  console.log("sheets: " + passed + " of " + (passed + failures.length) + " checks passed");
  if (failures.length > 0) {
    console.log(failures.map((failure) => "  FAIL " + failure).join("\n"));
    process.exitCode = 1;
  }
})();
