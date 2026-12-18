import gentlePiano from "@/assets/audio/ambient/gentle-piano.m4a";
import morningBirds from "@/assets/audio/ambient/morning-birds.m4a";
import softRain from "@/assets/audio/ambient/soft-rain.m4a";
import sampleDevotionalFile from "@/assets/audio/sample-devotional.m4a";
import humBright1 from "@/assets/audio/scholar-hums/bright-1.wav";
import humBright2 from "@/assets/audio/scholar-hums/bright-2.wav";
import humBright3 from "@/assets/audio/scholar-hums/bright-3.wav";
import humClear1 from "@/assets/audio/scholar-hums/clear-1.wav";
import humClear2 from "@/assets/audio/scholar-hums/clear-2.wav";
import humClear3 from "@/assets/audio/scholar-hums/clear-3.wav";
import humDeep1 from "@/assets/audio/scholar-hums/deep-1.wav";
import humDeep2 from "@/assets/audio/scholar-hums/deep-2.wav";
import humDeep3 from "@/assets/audio/scholar-hums/deep-3.wav";
import humSoft1 from "@/assets/audio/scholar-hums/soft-1.wav";
import humSoft2 from "@/assets/audio/scholar-hums/soft-2.wav";
import humSoft3 from "@/assets/audio/scholar-hums/soft-3.wav";
import humSteady1 from "@/assets/audio/scholar-hums/steady-1.wav";
import humSteady2 from "@/assets/audio/scholar-hums/steady-2.wav";
import humSteady3 from "@/assets/audio/scholar-hums/steady-3.wav";
import humStoryteller1 from "@/assets/audio/scholar-hums/storyteller-1.wav";
import humStoryteller2 from "@/assets/audio/scholar-hums/storyteller-2.wav";
import humStoryteller3 from "@/assets/audio/scholar-hums/storyteller-3.wav";
import humWarm1 from "@/assets/audio/scholar-hums/warm-1.wav";
import humWarm2 from "@/assets/audio/scholar-hums/warm-2.wav";
import humWarm3 from "@/assets/audio/scholar-hums/warm-3.wav";
import humWise1 from "@/assets/audio/scholar-hums/wise-1.wav";
import humWise2 from "@/assets/audio/scholar-hums/wise-2.wav";
import humWise3 from "@/assets/audio/scholar-hums/wise-3.wav";
import lineBrightHere from "@/assets/audio/scholar-lines/bright-here.wav";
import lineBrightWith from "@/assets/audio/scholar-lines/bright-with.wav";
import lineClearHere from "@/assets/audio/scholar-lines/clear-here.wav";
import lineClearWith from "@/assets/audio/scholar-lines/clear-with.wav";
import lineDeepHere from "@/assets/audio/scholar-lines/deep-here.wav";
import lineDeepWith from "@/assets/audio/scholar-lines/deep-with.wav";
import lineSoftHere from "@/assets/audio/scholar-lines/soft-here.wav";
import lineSoftWith from "@/assets/audio/scholar-lines/soft-with.wav";
import lineSteadyHere from "@/assets/audio/scholar-lines/steady-here.wav";
import lineSteadyWith from "@/assets/audio/scholar-lines/steady-with.wav";
import lineStorytellerHere from "@/assets/audio/scholar-lines/storyteller-here.wav";
import lineStorytellerWith from "@/assets/audio/scholar-lines/storyteller-with.wav";
import lineWarmHere from "@/assets/audio/scholar-lines/warm-here.wav";
import lineWarmWith from "@/assets/audio/scholar-lines/warm-with.wav";
import lineWiseHere from "@/assets/audio/scholar-lines/wise-here.wav";
import lineWiseWith from "@/assets/audio/scholar-lines/wise-with.wav";
import voiceBright from "@/assets/audio/scholar-voices/bright.mp3";
import voiceClear from "@/assets/audio/scholar-voices/clear.mp3";
import voiceDeep from "@/assets/audio/scholar-voices/deep.mp3";
import voiceSoft from "@/assets/audio/scholar-voices/soft.mp3";
import voiceSteady from "@/assets/audio/scholar-voices/steady.mp3";
import voiceStoryteller from "@/assets/audio/scholar-voices/storyteller.mp3";
import voiceWarm from "@/assets/audio/scholar-voices/warm.mp3";
import voiceWise from "@/assets/audio/scholar-voices/wise.mp3";
import type { ScholarVoiceKey } from "@/constants/scholarVoices";
import type { AmbientLoop } from "@/types";

// The ambient loops bundled with the app (step 27), one for each sound the chips offer. Each is a seamless loop made from a
// recording whose source and license are in assets/audio/ambient/LICENSES.md. The Record makes typecheck fail when a sound
// has no file. Only services/ambientPlayer.ts plays them.
export const sounds: Record<AmbientLoop, number> = {
  "soft-rain": softRain,
  "gentle-piano": gentlePiano,
  "morning-birds": morningBirds,
};

// The Welcome step's sample (2026-11-01, round 8, remade twice the same day): the first 20.5 seconds of a short devotional
// written for the Welcome in the voice the prompt asks for, read by the app's own text-to-speech voice (Aoede at 0.88), with
// the Gentle Piano loop mixed under it on the PC at the app's full ambient level; the voice and the piano fade out together
// through the last three seconds, in the middle of a sentence, so more of the devotional plainly remains (AAC 96 kbps,
// stereo, 44.1 kHz, 252 KB). The words and the recipe are in AGENTS.md's "Round 8 follow-up" entries. Only
// services/samplePlayer.ts plays it.
export const sampleDevotional: number = sampleDevotionalFile;

// Scholar's voice previews (step 39): each of the eight live-talk voices saying a talk's opening line. Since 2026-11-27 it is
// the line with the voice's own name ("Hi, I’m Hannah, GraceHush’s AI Bible companion. What’s on your heart today?", and so for
// each voice; until then every preview gave the name Scholar), made with ElevenLabs' speech API in the talks' own model and
// settings, its ID3 tag removed (MPEG-1 Layer III, 128 kbps, 44.1 kHz, mono, 5.4 to 6.0 s, 86 to 96 KB). Two takes of each were
// made, and the one kept is the first that a transcription gave back word for word. Only services/samplePlayer.ts plays them,
// from the voice rows.
export const scholarVoicePreviews: Record<ScholarVoiceKey, number> = {
  warm: voiceWarm,
  bright: voiceBright,
  clear: voiceClear,
  soft: voiceSoft,
  storyteller: voiceStoryteller,
  deep: voiceDeep,
  steady: voiceSteady,
  wise: voiceWise,
};

// Scholar's wordless "mm" in a live talk (2026-11-26): three takes in each of the eight voices, made with ElevenLabs' speech API
// in the talks' own model and settings (eleven_v4_turbo; "Mm.", "Mmm." and "Mm…", takes a to c of the listening page, until the
// owner's picks replace them), trimmed to the sound and levelled to -18 dBFS RMS with peaks at or under -1 dBFS (WAV, 24 kHz,
// 16-bit, mono, 0.52 to 0.76 s). They were -27 dBFS until the phone test of 2026-11-26: its microphone measured a take 12 dB under
// Scholar's voice, and the call's ducking left it unheard. Only services/talkHum.ts plays them.
export const scholarHums: Record<ScholarVoiceKey, readonly [number, number, number]> = {
  warm: [humWarm1, humWarm2, humWarm3],
  bright: [humBright1, humBright2, humBright3],
  clear: [humClear1, humClear2, humClear3],
  soft: [humSoft1, humSoft2, humSoft3],
  storyteller: [humStoryteller1, humStoryteller2, humStoryteller3],
  deep: [humDeep1, humDeep2, humDeep3],
  steady: [humSteady1, humSteady2, humSteady3],
  wise: [humWise1, humWise2, humWise3],
};

// Scholar's spoken presence lines in a live talk (2026-11-27, the owner's request: a second pause should not get another "mm"
// but a few warm words): two for each voice, “I’m here.” and “I’m here with you.”, in that order. Each only says Scholar is
// there: nothing that agrees, approves, encourages or answers, because it is said before the person's words are screened
// (Crisis Safety Rules, "The hum in a live talk"). Made with ElevenLabs' speech API in the talks' own model and settings, trimmed
// to the sound and turned down 4 dB from the level they were made at, so a line is a little softer than the same voice's answers
// (WAV, 24 kHz, 16-bit, mono, 0.59 to 1.15 s; the owner's picks on the listening page replace them). Only services/talkHum.ts
// plays them.
export const scholarLines: Record<ScholarVoiceKey, readonly [number, number]> = {
  warm: [lineWarmHere, lineWarmWith],
  bright: [lineBrightHere, lineBrightWith],
  clear: [lineClearHere, lineClearWith],
  soft: [lineSoftHere, lineSoftWith],
  storyteller: [lineStorytellerHere, lineStorytellerWith],
  deep: [lineDeepHere, lineDeepWith],
  steady: [lineSteadyHere, lineSteadyWith],
  wise: [lineWiseHere, lineWiseWith],
};
