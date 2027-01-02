// The app's theme (2027-01-01, the lead): the whole app light or dark, chosen in Profile and in the Bible's settings. What no phone
// is needed for: that the dark colours are written once in each of their two places and agree, that every pair a word can stand in
// can be read, that the choice is kept and applied from the first screen, and that no screen decides its colours by itself. The
// app's real TypeScript in Node, drawn into a plain tree by bible-marks/screens.cjs. How it looks is the phone's to show.
//
//   node --no-warnings supabase/tests/appearance/run.cjs          (from the repo root; GRACEHUSH_REPO=<a copy> for another folder)
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { drawWith, inside, makeRig, openScreen, textOf } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const read = (file) => fs.readFileSync(path.join(REPO, file), "utf8").replace(/\r\n/g, "\n");
let passed = 0;
const failures = [];

async function test(name, run) {
  W.installClock();
  const rig = makeRig();
  // The phone's own setting, and what the app asked of it.
  rig.phone = { scheme: "light", asked: [], listeners: [] };
  rig.native.Appearance = {
    getColorScheme: () => rig.phone.scheme,
    setColorScheme: (value) => void rig.phone.asked.push(value),
    addChangeListener: (listener) => (rig.phone.listeners.push(listener), { remove: () => undefined }),
  };
  // The classes' own switch (react-native-css), as what it was set to.
  rig.classes = [];
  rig.fakes["react-native-css"] = { __esModule: true, colorScheme: { set: (value) => void rig.classes.push(value) } };
  rig.haptics = [];
  rig.fakes["@/services/haptics"] = { __esModule: true, haptics: { selection: () => void rig.haptics.push("selection") } };
  const w = W.makeLiveWorld({ fakes: rig.fakes });
  w.rig = rig;
  drawWith(w, rig);
  try {
    await run(w);
    passed += 1;
  } catch (error) {
    failures.push(name + "\n    " + String(error && error.stack ? error.stack : error).split("\n").slice(0, 8).join("\n    "));
  } finally {
    w.close();
    W.uninstallClock();
  }
}

// ------------------------------------------------------------------ colours
const hex = (value) => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
const lin = (channel) => (channel / 255 <= 0.03928 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4);
const lum = (value) => { const [r, g, b] = hex(value).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
// One colour over another at a share of itself, as a class with "/70" draws it.
const over = (top, share, under) => `#${hex(top).map((channel, at) => Math.round(channel * share + hex(under)[at] * (1 - share)).toString(16).padStart(2, "0")).join("")}`;

// The names and values a block of global.css sets: { "--color-linen": "#FBF7F2", ... }.
const valuesIn = (block) => Object.fromEntries([...block.matchAll(/^\s*(--[a-z0-9-]+): (#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?);$/gm)].map(([, name, value]) => [name, value.toUpperCase()]));
function sheets() {
  const css = read("global.css");
  const theme = /@theme \{\n([\s\S]*?)\n\}/.exec(css)[1];
  const dark = /@media \(prefers-color-scheme: dark\) \{\n  :root \{\n([\s\S]*?)\n  \}\n\}/.exec(css)[1];
  const island = /\n  \.keep-light \{\n([\s\S]*?)\n  \}/.exec(css)[1];
  return { css, light: valuesIn(theme), dark: valuesIn(dark), island: valuesIn(island) };
}
const EMOTIONS = ["anxious", "weary", "grateful", "grieving", "hopeful"];
// A dark value of global.css and the name the same colour has in theme.ts's dark list.
const TWINS = {
  "--color-linen": "linen", "--color-card": "card", "--color-blush": "blush", "--color-linen-deep": "linenDeep", "--color-petal": "petal",
  "--color-ink": "ink", "--color-mauve": "mauve", "--color-plum": "plumFill", "--color-words-of-jesus": "wordsOfJesus",
  "--text-color-plum": "plum", "--text-color-plum-deep": "plumDeep",
  "--text-color-rosewood": "rosewood", "--text-color-terracotta": "terracotta", "--text-color-crisis": "crisis",
};
// A colour of the two themes at a share of itself has a name of its own: the light value is the colour with that share, the dark one
// is chosen for the dark theme. [name, the light colour it is a share of (a name in theme.ts), the share as two hex digits]
const TINTS = [
  ["ink-90", "ink", "E6"], ["ink-80", "ink", "CC"], ["ink-35", "ink", "59"], ["veil", "ink", "66"],
  ["plum-40", "plum", "66"], ["plum-30", "plum", "4D"], ["plum-15", "plum", "26"], ["plum-10", "plum", "1A"],
  ["blush-60", "blush", "99"], ["linen-80", "linen", "CC"], ["card-70", "card", "B3"],
];
const TINT_NAMES = TINTS.map(([name]) => `--color-${name}`);
const THEMED = "linen-deep|linen|card|blush|petal|ink|mauve|plum";

(async () => {
  await test("the dark colours are written in two places and agree, name for name; the island that stays light has the light value of every colour the dark theme changes", async (w) => {
    const { light, dark, island } = sheets();
    const { colors, darkColors, emotionColors, darkEmotionColors } = w.use("@/constants/theme");
    // A class reads global.css; an icon, a gradient and a style read theme.ts. One colour, two files.
    for (const [name, key] of Object.entries(TWINS)) assert.equal(dark[name], darkColors[key].toUpperCase(), `${name} and darkColors.${key}`);
    for (const emotion of EMOTIONS) {
      assert.deepEqual([dark[`--color-${emotion}-bg`], dark[`--color-${emotion}-fg`]], [darkEmotionColors[emotion].bg.toUpperCase(), darkEmotionColors[emotion].fg.toUpperCase()], emotion);
      assert.deepEqual([light[`--color-${emotion}-bg`], light[`--color-${emotion}-fg`]], [emotionColors[emotion].bg.toUpperCase(), emotionColors[emotion].fg.toUpperCase()], emotion);
    }
    // What dims the app behind a sheet is ink at 40% on the light theme and black at 60% on the dark one, where ink itself is light.
    assert.deepEqual([light["--color-veil"], dark["--color-veil"]], [`${colors.ink.toUpperCase()}66`, "#00000099"]);
    // Each named share is its colour at that share in the light theme, and has a dark value of its own.
    for (const [name, of, share] of TINTS) {
      assert.equal(light[`--color-${name}`], `${colors[of].toUpperCase()}${share}`, name);
      assert.match(dark[`--color-${name}`] ?? "", /^#[0-9A-F]{6}(?:[0-9A-F]{2})?$/, `${name} in the dark theme`);
    }
    assert.deepEqual(Object.keys(dark).sort(), [...Object.keys(TWINS), ...TINT_NAMES, ...EMOTIONS.flatMap((emotion) => [`--color-${emotion}-bg`, `--color-${emotion}-fg`])].sort(), "nothing dark that this check does not know");
    // A fill that keeps its colour in the dark theme has no dark value in global.css, and the same value in both lists.
    for (const [name, key] of [["--color-plum-deep", "plumDeepFill"], ["--color-crisis", "crisisFill"], ["--color-rose", "rose"], ["--color-sage", "sage"], ["--color-glass", "glass"]]) {
      assert.equal(dark[name], undefined, `${name} keeps its colour`);
      assert.deepEqual([light[name], darkColors[key].toUpperCase()], [colors[key].toUpperCase(), colors[key].toUpperCase()], key);
    }
    // In the light theme a colour's words and its fill are one colour.
    for (const [words, fill] of [["--text-color-plum", "--color-plum"], ["--text-color-plum-deep", "--color-plum-deep"], ["--text-color-rosewood", "--color-rosewood"], ["--text-color-terracotta", "--color-terracotta"], ["--text-color-crisis", "--color-crisis"]]) assert.equal(light[words], light[fill], words);
    assert.deepEqual([colors.plumFill, colors.plumDeepFill, colors.crisisFill, colors.white, darkColors.white], [colors.plum, colors.plumDeep, colors.crisis, "#FFFFFF", "#FFFFFF"]);
    // The island: every colour the dark theme changes, back at its light value, and nothing else.
    assert.deepEqual(Object.keys(island).sort(), Object.keys(dark).sort());
    for (const name of Object.keys(island)) assert.equal(island[name], light[name], `keep-light ${name}`);
    // Both lists have every name, so a component can ask either for any colour.
    assert.deepEqual(Object.keys(darkColors).sort(), Object.keys(colors).sort());
    assert.equal(w.use("@/constants/theme").lightColors, colors);
  });

  await test("in the dark theme every pair a word can stand in can be read: words on each surface, white on each fill, a feeling's word on its ground, and a button that stands off the black", async (w) => {
    const { darkColors: d, darkEmotionColors } = w.use("@/constants/theme");
    const surfaces = { page: d.linen, card: d.card, pane: d.blush, chip: d.linenDeep };
    const low = [];
    const need = (what, a, b, least) => { const ratio = contrast(a, b); if (ratio < least) low.push(`${what}: ${ratio.toFixed(2)} under ${least}`); };
    for (const [place, ground] of Object.entries(surfaces)) {
      for (const word of ["ink", "mauve", "plumDeep", "plum", "rosewood", "terracotta", "crisis", "wordsOfJesus"]) need(`${word} on a ${place}`, d[word], ground, 4.5);
      // A quieter line: ink at 80%.
      need(`ink at 80% on a ${place}`, over(d.ink, 0.8, ground), ground, 4.5);
      // Marks that are not words: an icon, a tick.
      for (const mark of ["sage", "rose"]) need(`${mark} on a ${place}`, d[mark], ground, 3);
    }
    for (const fill of ["plumFill", "plumDeepFill", "crisisFill"]) need(`white on ${fill}`, d.white, d[fill], 4.5);
    // A quieter white line on a plum card, which is plum-deep in the dark theme.
    need("white at 70% on a plum card", over(d.white, 0.7, d.plumDeepFill), d.plumDeepFill, 4.5);
    for (const emotion of EMOTIONS) need(`${emotion}`, darkEmotionColors[emotion].fg, darkEmotionColors[emotion].bg, 4.5);
    // The main button, a switch that is on and a bar's fill are seen as shapes on the page and on a card.
    for (const ground of [d.linen, d.card]) need("a plum fill as a shape", d.plumFill, ground, 3);
    need("a red fill as a shape", d.crisisFill, d.linen, 3);
    // Surfaces step up from the page: each one lighter than the one it stands on.
    assert.ok(lum(d.linen) < lum(d.card) && lum(d.card) < lum(d.blush) && lum(d.blush) < lum(d.linenDeep) && lum(d.linenDeep) < lum(d.petal), "page, card, pane, chip, line");
    assert.deepEqual(low, []);
    assert.equal(d.linen, "#000000", "the page is black, as the Bible's was from 2026-12-28");
  });

  await test("the choice: light until a person chooses, one of three, kept on the phone alone and read back; a damaged save is light; what is drawn now is never saved; a sign-out leaves it", async (w) => {
    const { useAppearanceStore: store, APPEARANCES } = w.use("@/store/appearanceStore");
    assert.deepEqual([store.getState().appearance, store.getState().scheme, APPEARANCES], ["light", "light", ["light", "dark", "system"]]);
    store.getState().setAppearance("dark");
    assert.equal(store.getState().appearance, "dark");
    // The choice is not what is drawn: the service turns one into the other (under "system" only the phone knows).
    assert.equal(store.getState().scheme, "light");
    const { merge, partialize, name } = store.persist.getOptions();
    assert.deepEqual([name, partialize(store.getState())], ["gracehush.appearance", { appearance: "dark" }]);
    const kept = (saved) => merge(saved, { ...store.getState(), appearance: "light" }).appearance;
    assert.deepEqual([kept({ appearance: "dark" }), kept({ appearance: "system" }), kept({ appearance: "light" })], ["dark", "system", "light"]);
    assert.deepEqual([kept({ appearance: "sepia" }), kept({ appearance: 1 }), kept(null), kept([]), kept({})], ["light", "light", "light", "light", "light"]);
    assert.equal(merge({ appearance: "dark", scheme: "dark" }, { ...store.getState(), scheme: "light" }).scheme, "light", "what is drawn is worked out again at each start");
    // It is how a phone shows the app, nothing of a person: nothing of it leaves the phone, and a sign-out leaves it.
    for (const file of ["src/services/account.ts", "src/services/analytics.ts", "src/data/journalRepository.ts"]) assert.ok(!read(file).includes("appearanceStore"), file);
  });

  await test("the theme in front: the saved choice is applied the moment it is read and before a screen is drawn; a new choice at once; under Automatic the phone's own setting, and its change; the phone's parts, the classes and the hand-coloured parts all follow the one choice", async (w) => {
    const { useAppearanceStore: store } = w.use("@/store/appearanceStore");
    const { startAppearance } = w.use("@/services/appearance");
    const now = () => [w.rig.phone.asked.at(-1), w.rig.classes.at(-1), store.getState().scheme];
    await W.settle();
    assert.equal(store.persist.hasHydrated(), true);
    startAppearance();
    assert.deepEqual(now(), ["light", "light", "light"], "light, as the app was before there was a choice");
    store.getState().setAppearance("dark");
    assert.deepEqual(now(), ["dark", "dark", "dark"]);
    // The phone turning dark or light changes nothing while the person has chosen.
    w.rig.phone.scheme = "light";
    for (const listener of w.rig.phone.listeners) listener({ colorScheme: "light" });
    assert.deepEqual(now(), ["dark", "dark", "dark"]);
    // Automatic: the choice goes back to the phone, and the app is as the phone is.
    w.rig.phone.scheme = "dark";
    store.getState().setAppearance("system");
    assert.deepEqual(now(), ["unspecified", "dark", "dark"]);
    w.rig.phone.scheme = "light";
    for (const listener of w.rig.phone.listeners) listener({ colorScheme: "light" });
    assert.deepEqual(now(), ["unspecified", "light", "light"], "sunrise");
    for (const listener of w.rig.phone.listeners) listener({ colorScheme: null });
    assert.equal(store.getState().scheme, "light", "a phone that does not say is light");
    store.getState().setAppearance("light");
    assert.deepEqual(now(), ["light", "light", "light"]);
    // Started twice, it still listens once.
    const listening = w.rig.phone.listeners.length;
    startAppearance();
    assert.equal(w.rig.phone.listeners.length, listening);
    // Before the first screen: the app's root starts it as its code loads, and waits for the saved choice before it draws.
    const app = read("App.tsx");
    assert.match(app, /\nstartAppearance\(\);\n/, "as the code loads, not in an effect");
    assert.ok(app.indexOf("\nstartAppearance();") < app.indexOf("function AppShell()"));
    assert.match(app, /const themeHydrated = useStoreHydrated\(useAppearanceStore\);/);
    assert.match(app, /if \(\(!loaded && !error\) \|\| !hydrated \|\| !prefsHydrated \|\| !themeHydrated\) \{\s+return null;/);
    assert.match(app, /<StatusBar style=\{dark \? "light" : "dark"\} animated \/>/, "a light clock over black");
    // The saved choice is applied by the store's own reading, which runs before React hears of it.
    const service = read("src/services/appearance.ts");
    assert.match(service, /useAppearanceStore\.persist\.onFinishHydration\(\(state\) => apply\(state\.appearance\)\);/);
    // Automatic needs a build that lets the phone's own setting through (until 2027-01-01 every build was light alone); the app
    // then sets its own choice over it at each start, so a phone in dark mode never gets a dark keyboard under a light app.
    assert.equal(JSON.parse(read("app.json")).expo.userInterfaceStyle, "automatic");
  });

  await test("a saved dark choice is dark from the first reading, with no light screen before it", async (w) => {
    // The phone holds a choice from an earlier day.
    const storage = w.use("@/store/safeStorage").safeStorage;
    await storage.setItem("gracehush.appearance", JSON.stringify({ state: { appearance: "dark" }, version: 1 }));
    const { useAppearanceStore: store } = w.use("@/store/appearanceStore");
    const { startAppearance } = w.use("@/services/appearance");
    startAppearance();
    await store.persist.rehydrate();
    assert.deepEqual([store.getState().appearance, store.getState().scheme, w.rig.phone.asked.at(-1), w.rig.classes.at(-1)], ["dark", "dark", "dark", "dark"]);
  });

  await test("a component asks for the theme's colours by a hook and gets the list of the theme in front, the same names in both; the feelings and the gradients too", async (w) => {
    const { useAppearanceStore: store } = w.use("@/store/appearanceStore");
    const { useColors, useDark, useEmotionColors, useGradients } = w.use("@/hooks/useColors");
    const theme = w.use("@/constants/theme");
    const Probe = () => ({ type: "View", props: { seen: { dark: useDark(), colors: useColors(), emotions: useEmotionColors(), gradients: useGradients() } } });
    const screen = openScreen(w, Probe, {});
    const seen = async () => (await screen.still())[0].props.seen;
    let now = await seen();
    assert.ok(now.dark === false && now.colors === theme.colors && now.emotions === theme.emotionColors && now.gradients === theme.gradients);
    store.getState().setScheme("dark");
    now = await seen();
    assert.ok(now.dark === true && now.colors === theme.darkColors && now.emotions === theme.darkEmotionColors && now.gradients === theme.darkGradients, "drawn again in the dark list");
    // What melts into the page follows the theme; what melts into a plum card keeps the card's plum, and a shine is white.
    const { gradients, darkGradients, colors, darkColors } = theme;
    assert.deepEqual([gradients.askFade.colors.at(-1), darkGradients.askFade.colors.at(-1)], [`${colors.linen}E6`, `${darkColors.linen}E6`]);
    for (const name of ["scholarHeroFade", "wordFade", "readingHeroFade", "planTagShinePro", "planTagShineFree"]) assert.deepEqual(darkGradients[name], gradients[name], name);
    // The Pro tag is lit from above in the plum of a button, which is a little lighter on black.
    assert.deepEqual(darkGradients.planTagPro.colors, [darkColors.plumFill, darkColors.plumDeepFill]);
    assert.equal(theme.getEmotionColors("grateful", true), theme.darkEmotionColors.grateful);
    assert.deepEqual([theme.getEmotionColors("unheard-of"), theme.getEmotionColors("unheard-of", true)], [theme.emotionColors.weary, theme.darkEmotionColors.weary]);
    screen.close();
  });

  await test("the three small pages: Light, Dark and Automatic, one chosen; a tap keeps the choice at once, with one soft tick, and none for the one already chosen; each page is drawn in its own theme whatever the app is in", async (w) => {
    const { useAppearanceStore: store } = w.use("@/store/appearanceStore");
    const { AppearanceCards } = w.use("@/components/AppearanceCards");
    const screen = openScreen(w, AppearanceCards, {});
    let nodes = await screen.still();
    const group = nodes.find((node) => node.props?.accessibilityRole === "radiogroup");
    assert.equal(group.props.accessibilityLabel, "Appearance");
    const radios = (all) => all.filter((node) => node.props?.accessibilityRole === "radio").map((node) => `${node.props.accessibilityLabel}${node.props.accessibilityState.checked ? " ✓" : ""}`);
    assert.deepEqual(radios(nodes), ["Light ✓", "Dark", "Automatic"]);
    assert.deepEqual(nodes.filter((node) => node.props?.accessibilityRole === "radio").map((node) => node.props.accessibilityHint), [undefined, undefined, "Follows your phone’s setting"]);
    // The pages: light alone, dark alone, and half of each; the light one keeps the light colours inside a dark app.
    const pages = (all) => all.filter((node) => node.props?.accessibilityRole === "radio").map((radio) => inside(all, radio).filter((node) => node.type === "View" && /\bbg-(black|linen)(?![\/\w-])/.test(node.props.className ?? "")).map((node) => (/\bbg-black(?![\/\w-])/.test(node.props.className) ? "black" : /^.*\bkeep-light bg-linen$/.test(node.props.className) ? "light island" : "light")));
    assert.deepEqual(pages(nodes), [["light island"], ["black"], ["light island", "black"]]);
    // One check, on the chosen one.
    const checks = (all) => all.filter((node) => node.props?.accessibilityRole === "radio").map((radio) => inside(all, radio).filter((node) => node.type === "Icon").length);
    assert.deepEqual(checks(nodes), [1, 0, 0]);
    nodes = await screen.press("Dark");
    assert.deepEqual([store.getState().appearance, radios(nodes), checks(nodes), w.rig.haptics], ["dark", ["Light", "Dark ✓", "Automatic"], [0, 1, 0], ["selection"]]);
    nodes = await screen.press("Dark");
    assert.deepEqual(w.rig.haptics, ["selection"], "nothing for the one already chosen");
    nodes = await screen.press("Automatic");
    assert.deepEqual([store.getState().appearance, radios(nodes), w.rig.haptics.length], ["system", ["Light", "Dark", "Automatic ✓"], 2]);
    // A name never wraps or is cut at large text: one line, grown a little at most.
    for (const name of nodes.filter((node) => node.type === "Text" && ["Light", "Dark", "Automatic"].includes(textOf(inside(nodes, node))[0]))) assert.deepEqual([name.props.numberOfLines, name.props.maxFontSizeMultiplier], [1, 1.2]);
    screen.close();
  });

  await test("Profile's Appearance: its sheet has a title, the three pages and one line about Automatic, over a Profile that is not veiled and so is its own preview; Profile's row says the choice and opens it, and it is the one place of the choice: the Bible's settings hold none of it", async (w) => {
    const { AppearanceSheet } = w.use("@/components/profile/AppearanceSheet");
    let closed = 0;
    const screen = openScreen(w, AppearanceSheet, { visible: true, onClose: () => void (closed += 1) });
    const nodes = await screen.still();
    const sheet = nodes.find((node) => node.type === "BottomSheet");
    assert.equal(sheet.props.scrim, false, "no veil: the app behind is the preview");
    assert.deepEqual(textOf(nodes).filter((line) => !["Aa"].includes(line)), ["Appearance", "Light", "Dark", "Automatic", "Automatic follows your phone’s setting."]);
    assert.equal(nodes.find((node) => node.type === "Text" && node.props.accessibilityRole === "header") !== undefined, true);
    sheet.props.onClose();
    assert.equal(closed, 1);
    screen.close();
    const source = read("src/components/profile/AppearanceSheet.tsx");
    assert.match(source, /<BottomSheet visible=\{visible\} scrim=\{false\} closeButton onClose=\{onClose\}>/, "no button of its own, so it has the sheets' X");
    // Profile: the first row of Preferences, with the choice under its name, as the other rows say theirs.
    const profile = read("src/screens/profile/ProfileScreen.tsx");
    const row = /<SettingsGroup title=\{text\.groups\.preferences\}>\s+<SettingsRow\s+icon=\{icons\.appearance\}\s+title=\{copy\.appearance\.title\}\s+subtitle=\{copy\.appearance\.choices\[appearance\]\}\s+trailing=\{chevron\}\s+onPress=\{\(\) => setAppearanceOpen\(true\)\}\s+accessibilityLabel=\{text\.rowLabel\(copy\.appearance\.title, copy\.appearance\.choices\[appearance\]\)\}\s+\/>/;
    assert.match(profile, row);
    assert.match(profile, /<AppearanceSheet visible=\{appearanceOpen\} onClose=\{\(\) => setAppearanceOpen\(false\)\} \/>/);
    const { copy } = w.use("@/constants/copy");
    assert.deepEqual(copy.appearance.choices, { light: "Light", dark: "Dark", system: "Automatic" });
    // The Bible's gear held the same three pages on 2027-01-01 alone (the lead, the next day: Profile does that already), and a theme
    // of its own before.
    const reader = read("src/components/bible/ReaderSettings.tsx");
    assert.ok(!/Appearance|ThemeCard|setTheme|ReaderTheme/.test(reader.replace(/^\s*\/\/.*$/gm, "")) && !/theme/.test(read("src/store/readerStore.ts").replace(/^\s*\/\/.*$/gm, "")), "the page's own theme is gone");
  });

  await test("no screen decides its colours by itself: the choice is read in four places, the phone's own setting in one, the clock is turned at the app's root alone, and a keyboard and a wheel follow the theme", async () => {
    const files = [];
    const walk = (dir) => { for (const name of fs.readdirSync(path.join(REPO, dir))) { const file = `${dir}/${name}`; if (fs.statSync(path.join(REPO, file)).isDirectory()) walk(file); else if (/\.tsx?$/.test(name)) files.push(file); } };
    walk("src");
    files.push("App.tsx");
    const holding = (needle) => files.filter((file) => needle.test(read(file))).sort();
    // Who reads the person's choice: the store itself, the service that applies it, the hook every component asks, the three pages,
    // Profile's row, and the root that waits for the saved choice.
    assert.deepEqual(holding(/\buseAppearanceStore\b/), ["App.tsx", "src/components/AppearanceCards.tsx", "src/hooks/useColors.ts", "src/screens/profile/ProfileScreen.tsx", "src/services/appearance.ts", "src/store/appearanceStore.ts"]);
    // Who asks the phone for its own setting, or tells it ours.
    assert.deepEqual(holding(/\bAppearance as Native\b|\bAppearance\.(?:get|set)ColorScheme|\buseColorScheme\b/), ["src/services/appearance.ts"]);
    assert.deepEqual(holding(/from "react-native-css"/), ["src/services/appearance.ts"]);
    assert.deepEqual(holding(/from "expo-status-bar"/), ["App.tsx"], "the clock's colour is the root's");
    assert.deepEqual(holding(/keyboardAppearance="(?:light|dark)"/), [], "no keyboard is light or dark by itself");
    assert.ok(holding(/keyboardAppearance=\{dark \? "dark" : "light"\}/).length >= 12);
    // A time or a date wheel is the phone's own control: told "light" it keeps dark numbers on the dark sheet (seen on the iPhone, 2027-01-01).
    const wheels = ["src/components/ReminderTimePicker.tsx", "src/components/prayers/MarkAnsweredSheet.tsx", "src/components/reading/StartDatePicker.tsx"];
    assert.deepEqual(holding(/themeVariant="(?:light|dark)"/), [], "no wheel is light or dark by itself");
    assert.deepEqual(holding(/<DateTimePicker\b/), wheels, "the wheels the app has");
    assert.deepEqual(holding(/themeVariant=\{dark \? "dark" : "light"\}/), wheels, "each follows the theme");
    // A colour that has a value in each theme is never faded with a slash (text-ink/80): the styling library cannot mix it and draws
    // nothing (seen on the iPhone, 2027-01-01). Each share in use has a name (text-ink-80), held by the first check.
    const faded = new RegExp(`\\b(?:text|bg|border(?:-[trblxy])?|divide|ring|placeholder|decoration)-(?:${THEMED})/\\d+\\b|\\btext-(?:plum-deep|rosewood|terracotta|crisis)/\\d+\\b`);
    const code = (file) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.deepEqual([...files, "global.css"].filter((file) => faded.test(code(file))), []);
    // The tab bar reads the theme itself; no tab tells it a colour.
    assert.deepEqual(holding(/tabBarStyle:[^\n]*backgroundColor/), []);
    assert.match(read("src/components/GracehushTabBar.tsx"), /\n  const dark = useDark\(\);\n/);
    // A white surface in both themes holds an island of the light theme's colours, or nothing that a theme colours.
    const white = files.flatMap((file) => read(file).split("\n").filter((line) => /\bbg-white(?![/\w-])/.test(line)).map((line) => [file, /\bkeep-light\b/.test(line)]));
    // The two that are no island: Apple's white button, whose words are black, and the one white dot on a plum disc.
    assert.deepEqual(white.filter(([, island]) => !island).map(([file]) => file), ["src/screens/auth/SignInScreen.tsx", "src/screens/journal/ProcessingOverlay.tsx"]);
    // Apple's own button is black on a light ground and white on a dark one, its logo drawn to match (Apple's rule for the button).
    const signIn = read("src/screens/auth/SignInScreen.tsx");
    assert.match(signIn, /const black = dark && !darkTheme;\s+const white = dark && darkTheme;/);
    assert.match(signIn, /white \? `btn-ghost \$\{gap\} border-white bg-white`/);
    assert.match(signIn, /source=\{images\.appleLogo\} contentFit="contain" tintColor=\{darkTheme \? colors\.night : undefined\}/);
    // The five small drawn icons have their colours drawn in, so the dark theme has drawings of its own with lighter lines.
    const drawn = ["icon-open-book", "icon-anxious", "icon-sunrise", "source-church", "icon-check-badge"];
    for (const name of drawn) {
      const light = read(`assets/images/${name}.svg`), dark = read(`assets/images/${name}-dark.svg`);
      assert.ok(light.includes("#5B3A5E") && !dark.includes("#5B3A5E"), `${name}: no dark plum line on black`);
      assert.equal(dark.replace(/#(?:A77BAA|86598B)/g, "#5B3A5E"), light, `${name}: the same drawing`);
    }
    const scholar = read("src/screens/scholar/ScholarScreen.tsx");
    assert.match(scholar, /icon=\{\(dark \? starterIconsDark : starterIcons\)\[starter\]\}/);
    assert.match(scholar, /source=\{dark \? images\.iconCheckBadgeDark : images\.iconCheckBadge\}/);
    assert.match(read("src/screens/onboarding/SourceStep.tsx"), /source=\{dark \? images\.sourceChurchDark : images\.sourceChurch\}/);
    // A verse that gains or loses its colour is drawn as a new view, since the island brings colours of its own.
    assert.match(read("src/components/bible/ChapterBlocks.tsx"), /key=\{background === null \? "plain" : "pane"\}/);
  });

  await test("the theme's own list is the light one's only where a colour must stay: each such file is known", async () => {
    const files = [];
    const walk = (dir) => { for (const name of fs.readdirSync(path.join(REPO, dir))) { const file = `${dir}/${name}`; if (fs.statSync(path.join(REPO, file)).isDirectory()) walk(file); else if (/\.tsx?$/.test(name)) files.push(file); } };
    walk("src");
    const fixed = files.filter((file) => /import \{[^}]*\b(?:colors(?: as \w+)?|lightColors)\b[^}]*\} from "@\/constants\/theme";/.test(read(file))).sort();
    // The three pages' check, a plan's cover, the picture a person shares, the tab bar's white, a verse on a pale highlight, a glyph
    // on a rose disc or a white pill on a plum card, the bar on a plum card, and the theme's own hook.
    assert.deepEqual(fixed, [
      "src/components/AppearanceCards.tsx",
      "src/components/GracehushTabBar.tsx",
      "src/components/MiniPlayerCard.tsx",
      "src/components/bible/ChapterBlocks.tsx",
      "src/components/bible/SelectionBar.tsx",
      "src/components/profile/PlanCard.tsx",
      "src/components/reading/PlanCover.tsx",
      "src/components/reading/ProgressBar.tsx",
      "src/components/reading/ReadingHeroCard.tsx",
      "src/components/today/WordCard.tsx",
      "src/hooks/useColors.ts",
      "src/screens/journal/NowPlayingScreen.tsx",
      "src/services/wordCardImage.ts",
    ]);
  });

  if (failures.length > 0) {
    console.log(`the app's theme: ${passed} of ${passed + failures.length} checks passed`);
    for (const failure of failures) console.log(`  FAIL ${failure}`);
    process.exit(1);
  }
  console.log(`the app's theme: ${passed} of ${passed} checks passed`);
})();
