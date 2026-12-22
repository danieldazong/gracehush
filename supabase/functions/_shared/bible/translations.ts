import type { BibleTranslation } from "../../process-entry/contracts.ts";
import { optionalEnv } from "../env.ts";

// The four public-domain translations GraceHush keeps in its own storage (prompt 43b, the lead engineer's decision of
// 2026-12-21): the Berean Standard Bible (the default, and always in a heavy moment), the King James Version, the World English
// Bible and the American Standard Version of 1901. contracts.ts holds only the type; the values live here.

export const BIBLE_TRANSLATIONS: readonly BibleTranslation[] = ["BSB", "KJV", "WEB", "ASV"];

export function isBibleTranslation(value: unknown): value is BibleTranslation {
  return typeof value === "string" && (BIBLE_TRANSLATIONS as readonly string[]).includes(value);
}

// The names a note for the model uses when it names the translation it read (hydrate.ts). With the BSB they are today's words.
export const TRANSLATION_NAMES: Readonly<Record<BibleTranslation, string>> = {
  BSB: "Berean Standard Bible",
  KJV: "King James Version",
  WEB: "World English Bible",
  ASV: "American Standard Version",
};

// The Bible service's own id for each translation, which build_text.ts and the sweeps check every downloaded chapter against.
// Nothing deployed reads the service (the no-host test in store_test.ts).
export const SERVICE_IDS: Readonly<Record<BibleTranslation, string>> = {
  BSB: "BSB",
  KJV: "eng_kjv",
  WEB: "ENGWEBP",
  ASV: "eng_asv",
};

// The server's switch, BIBLE_TRANSLATIONS_ENABLED: "true" offers the four. Anything else (unset included) reads everything in
// the BSB whatever a setting or a request says, and read-bible offers the BSB alone, so the app shows no picker. Read wherever
// a translation is decided, at each request.
export function translationsOn(): boolean {
  return optionalEnv("BIBLE_TRANSLATIONS_ENABLED") === "true";
}

// The translations the server offers now: the four, or the BSB alone while the switch is off.
export function offeredTranslations(): BibleTranslation[] {
  return translationsOn() ? [...BIBLE_TRANSLATIONS] : ["BSB"];
}

// The translation a person is served: what they asked for (their setting, or a request's) while the switch is on, the BSB while
// it is off, and the BSB for nothing asked (a build before 1.6 sends none). A heavy moment never comes here: it is the BSB.
export function servedTranslation(asked: BibleTranslation | null | undefined): BibleTranslation {
  return translationsOn() && isBibleTranslation(asked) ? asked : "BSB";
}
