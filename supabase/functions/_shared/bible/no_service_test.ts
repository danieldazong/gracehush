import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import { installWorld } from "../../process-entry/testing/fakes.ts";

// Prompt 43b: nothing reads the Bible service at run time. Its host may be named only by the build script's help line
// (_shared/bible/build_text.ts, run by hand on a developer's machine and never deployed); any other file under supabase/functions or src
// that names it fails here. The host is read from that help line, so this file names it nowhere.

const root = new URL("../../../../", import.meta.url);
const BUILD = new URL("./build_text.ts", import.meta.url);

function serviceHost(): string {
  const match = /https:\/\/([a-z0-9.-]+)\/api\//.exec(Deno.readTextFileSync(BUILD));
  assert(match !== null, "the build script's help line names the download");
  return match[1];
}

// Every text file of the code under a folder (an .env file is never read).
function* codeFiles(dir: URL): Generator<URL> {
  for (const entry of Deno.readDirSync(dir)) {
    if (entry.isDirectory) yield* codeFiles(new URL(`${entry.name}/`, dir));
    else if (entry.isFile && /\.(ts|tsx|js|cjs|mjs|json|md|sql)$/.test(entry.name)) yield new URL(entry.name, dir);
  }
}

Deno.test("no function and no app file names the Bible service's host, except the build script's help line", () => {
  const host = serviceHost();
  assert(host.includes("."), "a host name");
  const naming: string[] = [];
  for (const folder of ["supabase/functions/", "src/"]) {
    for (const file of codeFiles(new URL(folder, root))) {
      if (file.href === BUILD.href) continue;
      if (Deno.readTextFileSync(file).includes(host)) naming.push(file.href.slice(root.href.length));
    }
  }
  assertEquals(naming, []);
});

Deno.test("the test world refuses the Bible service: a function that reads it fails", async () => {
  const world = installWorld();
  try {
    let refused = "";
    try {
      await fetch(`https://${serviceHost()}/api/BSB/JHN/3.simple.json`);
    } catch (error) {
      refused = String(error);
    }
    assert(refused.includes("the test world has no route"), refused.slice(0, 80));
  } finally {
    world.restore();
  }
});
