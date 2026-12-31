// Builds the website (gracehush.com) from the Markdown in docs/, into site/:
//
//   node docs/site/build.cjs ["November 4, 2026"]      (the optional argument is the effective date, today's date if left out)
//
// - Sources: docs/privacy-policy.md, docs/terms-of-use.md and docs/site/{home,support,health-data,delete-account,scholar-safety,not-found}.md, and the
//   reading groups' join page and the friends' page, whose few lines are JOIN_PAGE and FRIEND_PAGE below.
// - {{COMPANY_NAME}} and {{COMPANY_ADDRESS}} come from docs/site/facts.json, which is git-ignored: the company's details are on the published
//   pages and stay out of the public repository, and out of the site/ folder too, so uploading site/ publishes nothing but the pages.
//   {{SUPPORT_EMAIL}} and the App Store's address (APP_STORE_URL, for the invitation pages' button) come from src/constants/app.ts, so the
//   app and the pages never disagree; the build stops while that address is null. {{SITE}}, {{DATE}} and {{YEAR}} are set here.
// - The Apple Team ID (appleTeamId in facts.json) goes only into the two association files below. The build stops when it is missing or is
//   not 10 capital letters and digits, and when git finds it in any file git tracks or would track (it names the files, never the ID).
// - Output: site/index.html, site/{privacy,health-data,terms,support,delete-account,scholar-safety,join}/index.html, site/404.html, site/logo.png (the app's icon as the phone draws it, in the header)
//   and site/favicon.png (the same picture, in the browser's tab).
//   Every page is plain HTML with its style inline: no script but the few lines of the two invitation pages (INVITE_SCRIPT; the build stops
//   at any other), no cookie, no analytics and no request to another site. For the reading groups' invitation links (prompt 47), which open GraceHush on an iPhone that has it (a universal link):
//   site/_redirects (every /join/{code} shows the join page, and Apple's address of the association file serves its second copy),
//   site/.well-known/apple-app-site-association and the same JSON as site/apple-app-site-association.json (in case an upload leaves out the
//   dot folder), naming the app (the Team ID and app.json's bundle id) and the paths it opens (/join/*), and site/_headers (both copies served
//   as application/json). Upload the site/ folder to Cloudflare Pages, which reads _redirects and _headers.
// - Friends (prompt 55), all of it behind FRIENDS_ON_SITE below: site/friend/index.html, the rule for /friend/{code} and the same path in the
//   association files.
// - It writes nothing while a {{token}}, a TODO or an example.com address is left in a page.
//
// docs/site/facts.json: { "companyName": "...", "companyAddress": "...", "appleTeamId": "..." }
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "site");
const SITE = "https://gracehush.com";
// True since 2026-12-30: Friends is on in production for the people on TestFlight, and a friend's link of theirs met "Page not found".
// Off again if a version reaches the App Store with Friends off: an upload publishes every page.
const FRIENDS_ON_SITE = true;

// Where a reading group's invitation link (https://gracehush.com/join/{code}) lands when GraceHush is not on the phone, when it is older
// than 1.6, or when the iPhone has not yet read that the link belongs to it. Everyone else's link opens the app and passes the page by, so
// the App Store's button comes first (GET_THE_APP: the app for someone new, the update for an old one). Then the way in for someone who has
// the app: a button that opens it with the invitation's code (OPEN_THE_APP), and the way by hand, for an app older than that button. The
// phone calls the app Bible and the store calls it by its full name, so neither page names what to open.
const JOIN_PAGE = `# You’re invited to read the Bible together

Someone invited you to a private reading group on GraceHush.

GET_THE_APP

Once it is on your iPhone, tap your invitation link again. Reading groups need version 1.6 or later.

## If you already have the app

OPEN_THE_APP

If the group doesn’t show in the app, tap **Plans**. Under My plans, tap **Join a group** and type the code from your invitation.
`;

// Where a friend's link (https://gracehush.com/friend/{code}) lands, in the same way: its message carries the code too.
const FRIEND_PAGE = `# A friend invited you to GraceHush

They would like to pray and read the Bible with you.

GET_THE_APP

Once it is on your iPhone, tap your friend’s link again. Adding friends needs version 1.6 or later.

## If you already have the app

OPEN_THE_APP

If your friend’s name doesn’t show in the app, tap **Plans**, then **Friends**. The first time, tap **Get started** and choose the name friends will see. Then tap **Have a code?** and type the code from your friend’s message.
`;

// The one script of the website, on the two invitation pages alone: the code is only in the page's address, so it reads it there, shows it and
// puts it into the button. It sends nothing and keeps nothing. With no code, or with no script, the button still opens the app.
const INVITE_SCRIPT = `var found=/^\\/(join|friend)\\/([A-HJKMNP-Z2-9]{8})\\/?$/i.exec(location.pathname);if(found){var code=found[2].toUpperCase(),open=document.getElementById("open");open.setAttribute("href",open.getAttribute("href")+found[1].toLowerCase()+"/"+code);document.getElementById("code").textContent=code;document.getElementById("shown").hidden=false}`;

const PAGES = [
  { src: "docs/site/home.md", out: "index.html", title: "GraceHush", description: "A private audio prayer journal: speak or write what you are carrying and get a Bible passage, a short spoken devotional and three gentle affirmations.", home: true },
  { src: "docs/privacy-policy.md", out: "privacy/index.html", title: "Privacy Policy", description: "What information GraceHush handles, why, who helps us, how long we keep it, and your choices." },
  // A policy of its own behind a link of its own, at the foot of every page and in the app's Profile (HEALTH_DATA_POLICY_URL).
  { src: "docs/site/health-data.md", out: "health-data/index.html", title: "Consumer Health Data Privacy Policy", description: "How GraceHush handles consumer health data, for people in Washington and in other states with a similar law." },
  { src: "docs/terms-of-use.md", out: "terms/index.html", title: "Terms of Use", description: "The terms for using GraceHush." },
  { src: "docs/site/support.md", out: "support/index.html", title: "Support", description: "Help with GraceHush: deleting your account, exporting your journal, subscriptions and more." },
  { src: "docs/site/delete-account.md", out: "delete-account/index.html", title: "Delete your account", description: "How to delete your GraceHush account, in the app or by email." },
  { src: "docs/site/scholar-safety.md", out: "scholar-safety/index.html", title: "Scholar and hard moments", description: "What Scholar, GraceHush’s AI Bible companion, does when a message shows you may be in danger, and what it does not do." },
  { source: JOIN_PAGE, name: "JOIN_PAGE (docs/site/build.cjs)", out: "join/index.html", title: "Join a reading group", description: "You’re invited to a private Bible reading group on GraceHush.", hidden: true, codeLabel: "Invitation code:" },
  ...(FRIENDS_ON_SITE ? [{ source: FRIEND_PAGE, name: "FRIEND_PAGE (docs/site/build.cjs)", out: "friend/index.html", title: "A friend invited you", description: "A friend would like to pray and read the Bible with you on GraceHush.", hidden: true, codeLabel: "Your friend’s code:" }] : []),
  { src: "docs/site/not-found.md", out: "404.html", title: "Page not found", description: "This page does not exist.", hidden: true },
];

// The links at the foot of every page, each in one piece: a line breaks between two of them, never inside a name.
const FOOT = [["/support/", "Support"], ["/privacy/", "Privacy Policy"], ["/health-data/", "Consumer Health Data Privacy Policy"], ["/terms/", "Terms of Use"]]
  .map(([href, name]) => `<a href="${href}" style="display:inline-block">${name}</a>`)
  .join("");

function fail(message) {
  console.error(`build-site: ${message}`);
  process.exit(1);
}

// The company's details.
const factsPath = path.join(__dirname, "facts.json");
if (!fs.existsSync(factsPath)) {
  fail(`${path.relative(ROOT, factsPath)} is missing. Create it with {"companyName": "...", "companyAddress": "...", "appleTeamId": "..."} (the file is git-ignored).`);
}
const facts = JSON.parse(fs.readFileSync(factsPath, "utf8"));
for (const key of ["companyName", "companyAddress", "appleTeamId"]) {
  if (typeof facts[key] !== "string" || facts[key].trim() === "") fail(`${key} is missing from docs/site/facts.json`);
}
// Never printed: a message names the key, not the value.
const teamId = facts.appleTeamId.trim();
if (!/^[A-Z0-9]{10}$/.test(teamId)) fail("appleTeamId in docs/site/facts.json is not a 10-character Apple Team ID (capital letters and digits)");

const appSource = fs.readFileSync(path.join(ROOT, "src/constants/app.ts"), "utf8");
const email = /export const SUPPORT_EMAIL = "([^"]+)"/.exec(appSource)?.[1];
if (!email) fail("SUPPORT_EMAIL was not found in src/constants/app.ts");
const appStore = /export const APP_STORE_URL\b\s*(?::[^=]*)?=\s*(null|"([^"]*)")\s*;/.exec(appSource);
if (!appStore) fail("APP_STORE_URL was not found in src/constants/app.ts");
if (appStore[1] === "null") fail("APP_STORE_URL in src/constants/app.ts is still null: the join page links to the App Store page (prompt 47, A2)");
const appStoreUrl = appStore[2];
if (!/^https:\/\/apps\.apple\.com\/[^\s"<>()]+$/.test(appStoreUrl)) fail("APP_STORE_URL in src/constants/app.ts is not an https://apps.apple.com/ address");

const expo = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8").replace(/^\uFEFF/, ""))?.expo;
const bundleId = expo?.ios?.bundleIdentifier;
if (typeof bundleId !== "string" || !/^[A-Za-z0-9.-]+$/.test(bundleId)) fail("expo.ios.bundleIdentifier was not found in app.json");
if (typeof expo.scheme !== "string" || !/^[a-z][a-z0-9.-]*$/.test(expo.scheme)) fail("expo.scheme was not found in app.json");

// The Team ID lives in facts.json and site/ alone, both git-ignored. It must never reach the public repository: the build stops when git
// finds it in a file it tracks, or in an untracked file it does not ignore (one that could be committed next).
const leak = spawnSync("git", ["grep", "-l", "-F", "--untracked", "-e", teamId, "--", "."], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
if (leak.status === 0) fail(`the Apple Team ID from facts.json is in a file git tracks or would track. Take it out of: ${leak.stdout.trim().split("\n").join(", ")}`);
if (leak.status !== 1) fail("git could not look for the Apple Team ID in the repository (run the build inside the repository, with git installed)");

const date = process.argv[2] ?? new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
const year = /\d{4}/.exec(date)?.[0] ?? String(new Date().getFullYear());
const tokens = {
  COMPANY_NAME: facts.companyName.trim(),
  COMPANY_ADDRESS: facts.companyAddress.trim(),
  SUPPORT_EMAIL: email,
  SITE,
  DATE: date,
  YEAR: year,
};

function fill(text, where) {
  const filled = text.replace(/\{\{([A-Z_]+)\}\}/g, (whole, key) => {
    if (!(key in tokens)) fail(`${where}: unknown token ${whole}`);
    return tokens[key];
  });
  if (/TODO/.test(filled)) fail(`${where}: a TODO is left in the text`);
  if (/example\.com/.test(filled)) fail(`${where}: an example.com address is left in the text`);
  return filled;
}

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const slug = (text) => text.toLowerCase().replace(/&amp;/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function inline(text) {
  return escape(text)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => `<a href="${url}">${label}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function table(rows) {
  const cells = (row) => row.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
  const [head, , ...body] = rows;
  const labels = cells(head);
  const attribute = (text) => escape(text).replace(/"/g, "&quot;");
  const th = labels.map((cell) => `<th role="columnheader">${inline(cell)}</th>`).join("");
  const tr = body
    .map((row) => `<tr role="row">${cells(row).map((cell, i) => `<td role="cell" data-label="${attribute(labels[i] ?? "")}">${inline(cell)}</td>`).join("")}</tr>`)
    .join("");
  // The roles keep it a table for screen readers when the phone layout (see STYLE) draws each row as a card.
  return `<div class="table"><table role="table"><thead role="rowgroup"><tr role="row">${th}</tr></thead><tbody role="rowgroup">${tr}</tbody></table></div>`;
}

// The Markdown these pages use: headings, paragraphs, bullet lists, tables, rules, **bold** and [links](...). Nothing else.
function markdown(source) {
  const lines = source.replace(/<!--[\s\S]*?-->/g, "").replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let paragraph = [];
  let list = null;
  const flushParagraph = () => {
    if (paragraph.length > 0) html.push(`<p>${inline(paragraph.join(" "))}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list !== null) html.push(`<ul>${list.map((item) => `<li>${inline(item)}</li>`).join("")}</ul>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*$/.test(line)) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = /^(#{1,3}) (.+)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      html.push(`<h${level} id="${slug(escape(heading[2]))}">${inline(heading[2])}</h${level}>`);
      continue;
    }
    if (line === "---") {
      flushParagraph();
      flushList();
      html.push("<hr>");
      continue;
    }
    if (line.startsWith("- ")) {
      flushParagraph();
      list = list ?? [];
      list.push(line.slice(2));
      continue;
    }
    if (line.startsWith("|")) {
      flushParagraph();
      flushList();
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        rows.push(lines[i]);
        i += 1;
      }
      i -= 1;
      html.push(table(rows));
      continue;
    }
    flushList();
    paragraph.push(line.trim());
  }
  flushParagraph();
  flushList();
  return html.join("\n");
}

const STYLE = `:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#FBF7F2;color:#2E2A33;font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}header,main,footer{max-width:720px;margin:0 auto;padding-left:20px;padding-right:20px}header{padding-top:24px;padding-bottom:8px}.brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none;color:#3E2741;font:600 22px/1 Georgia,"Times New Roman",serif;letter-spacing:-.02em}.brand img{width:34px;height:34px}.wm span{color:#96555D}main{padding-top:16px;padding-bottom:40px}h1,h2,h3{font-family:Georgia,"Times New Roman",serif;color:#3E2741;line-height:1.25;font-weight:600}h1{font-size:1.9rem;margin:.6em 0 .4em}.home h1{font-size:2.3rem}h2{font-size:1.3rem;margin:1.8em 0 .5em}h3{font-size:1.08rem;margin:1.4em 0 .4em}p,li{margin:.6em 0}ul{padding-left:1.3em}a{color:#5B3A5E;text-underline-offset:2px}hr{border:0;border-top:1px solid #EADFDB;margin:2em 0}.table{overflow-x:auto;margin:1em 0}table{border-collapse:collapse;width:100%;font-size:.94rem;min-width:520px}th,td{border:1px solid #EADFDB;padding:8px 10px;text-align:left;vertical-align:top;background:#fff}th{background:#F5ECE8;color:#3E2741}footer{border-top:1px solid #EADFDB;padding-top:20px;padding-bottom:40px;font-size:.9rem;color:#6E636D}footer nav{margin-bottom:10px}footer nav a{margin-right:16px}footer p{margin:.3em 0}@media (max-width:640px){.table{overflow:visible}table{min-width:0}thead{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}table,tbody,tr,td{display:block;width:100%}tr{background:#fff;border:1px solid #EADFDB;border-radius:12px;margin:0 0 12px;padding:4px 14px}td{border:0;padding:8px 0}td+td{border-top:1px solid #F1EDE8}td::before{content:attr(data-label);display:block;font-size:.8rem;font-weight:600;color:#6E636D;margin-bottom:2px}}`;

function page({ title, description, home, hidden }, body) {
  const heading = home ? "GraceHush" : `${title} · GraceHush`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#FBF7F2">
<title>${escape(heading)}</title>
<meta name="description" content="${escape(description)}">${hidden ? '\n<meta name="robots" content="noindex">' : ""}
<link rel="icon" href="/favicon.png">
<style>${STYLE}</style>
</head>
<body>
<header><a class="brand" href="/"><img src="/logo.png" alt="" width="34" height="34"><span class="wm">Grace<span>Hush</span></span></a></header>
<main${home ? ' class="home"' : ""}>
${body}
</main>
<footer>
<nav>${FOOT}</nav>
<p>© ${tokens.YEAR} ${escape(tokens.COMPANY_NAME)}. GraceHush is not a crisis, medical or counseling service.</p>
</footer>
</body>
</html>
`;
}

// What an invitation page has at GET_THE_APP: its one filled button, as wide as a phone's text.
const GET_THE_APP = `<p style="margin:1.4em 0 .8em"><a href="${appStoreUrl}" style="display:block;max-width:360px;background:#5B3A5E;color:#fff;font-size:1.06rem;font-weight:600;text-align:center;text-wrap:balance;text-decoration:none;border-radius:999px;padding:15px 12px">Get GraceHush on the App Store</a></p>`;

// What it has at OPEN_THE_APP, a quiet button. The app's own scheme opens it on every iPhone that has it, also on one that has not yet read
// that the link belongs to the app; the app reads the code from it as from the link (src/utils/groupCode.ts). Without the app Safari only
// says that the address is invalid, so it is never the first button.
const openTheApp = (codeLabel) => `<p style="margin:.9em 0 1em"><a id="open" href="${expo.scheme}://" style="display:inline-block;background:#fff;border:1px solid #5B3A5E;color:#5B3A5E;font-size:.94rem;font-weight:600;text-decoration:none;border-radius:999px;padding:9px 22px">Open the app</a></p>
<p id="shown" hidden>${codeLabel} <strong id="code"></strong></p>
<script>${INVITE_SCRIPT}</script>`;

// Everything is checked before anything is written.
const built = PAGES.map((entry) => {
  const source = entry.src ? fs.readFileSync(path.join(ROOT, entry.src), "utf8") : entry.source;
  let body = markdown(fill(source, entry.src ?? entry.name));
  if (entry.codeLabel) body = body.replace("<p>GET_THE_APP</p>", () => GET_THE_APP).replace("<p>OPEN_THE_APP</p>", () => openTheApp(entry.codeLabel));
  return { entry, html: page(entry, body) };
});
for (const { entry, html } of built) {
  const own = entry.codeLabel ? `<script>${INVITE_SCRIPT}</script>` : null;
  if (own !== null && html.split(own).length !== 2) fail(`${entry.out}: the button that opens the app is missing`);
  if (own !== null && !html.split(own)[0].includes(GET_THE_APP)) fail(`${entry.out}: the App Store's button is missing, or does not come first`);
  if (/<script|(GET|OPEN)_THE_APP/i.test(own === null ? html : html.replace(own, () => ""))) fail(`${entry.out}: a script that is not the invitation pages' own, or a button left out`);
}

// The invitation links (prompt 47). Apple reads the association file at /.well-known/apple-app-site-association (its own copy, from its
// CDN), and GraceHush opens every https://gracehush.com/join/... link on an iPhone that has it; any other browser gets the join page.
// The join rule serves /join/ in place: Pages sends /join/index.html on to /join/, so a rule aimed at it answered 404 (2026-12-19).
// A friend's link (prompt 55) is the same with /friend/.
const components = [{ "/": "/join/*" }, ...(FRIENDS_ON_SITE ? [{ "/": "/friend/*" }] : [])];
const association = JSON.stringify({ applinks: { details: [{ appIDs: [`${teamId}.${bundleId}`], components }] } });
const files = [
  ["_redirects", `/join/* /join/ 200\n${FRIENDS_ON_SITE ? "/friend/* /friend/ 200\n" : ""}/.well-known/apple-app-site-association /apple-app-site-association.json 200\n`],
  ["_headers", "/.well-known/apple-app-site-association\n  Content-Type: application/json\n/apple-app-site-association.json\n  Content-Type: application/json\n"],
  [".well-known/apple-app-site-association", association],
  ["apple-app-site-association.json", association],
];

for (const { entry, html } of built) {
  const file = path.join(OUT, entry.out);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}
for (const [name, text] of files) {
  const file = path.join(OUT, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
// The header's picture takes a new name with each new drawing: a browser keeps a picture for four hours, and would draw the old one in the new one's place.
for (const [picture, name] of [["logo-mark.png", "logo.png"], ["favicon.png", "favicon.png"]]) fs.copyFileSync(path.join(ROOT, "assets/images", picture), path.join(OUT, name));
console.log(`built ${built.length} pages and the invitation links' ${files.length} files into site/ (effective date: ${date})`);
