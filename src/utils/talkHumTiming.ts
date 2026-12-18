// When Scholar's wordless "mm" comes in a live talk (2026-11-26): in a pause of the person's, after they have spoken a while in
// that turn, read from their microphone's level as the voice orb hears it (components/scholar/voiceLevels.ts, a report about every
// 40 ms). Pure, so the Node checks run it. Whether a hum may come at all is the talk service's to say (scholarTalk.ts humGate:
// the server's switch, the person's turn, the server's all-clear and no hard moment), and the service mutes the microphone around
// each hum, so Scholar never hears it.

// The orb's level (0 to 1, utils/orbLevel.ts) at or above which the person is speaking. Tuned on the phone (2026-11-26): a quiet
// room reads up to about 0.3 and a voice 0.4 to 1, so at 0.15 a pause was never seen.
export const HUM_SPEAKING_LEVEL = 0.4;
// The person's speech in this turn before a hum may come.
export const HUM_MIN_SPEECH_MS = 6_000;
// The pause that brings it (1.2 s until 2026-11-27: the owner heard the “mm” as late).
export const HUM_PAUSE_MS = 800;
// The least time from one hum to the next.
export const HUM_GAP_MS = 10_000;
// The speech that must come between two hums, so a pause has one hum at most.
export const HUM_SPEECH_BETWEEN_MS = 400;
// How long the microphone is off around a hum: the longest take is 0.76 s, the take starts HUM_LEAD_MS after the mute, and the
// rest is margin.
export const HUM_MUTE_MS = 900;
export const HUM_LEAD_MS = 40;
// The same around a spoken line (2026-11-27): the longest is 1.15 s.
export const LINE_MUTE_MS = 1_400;
// A report after a longer gap counts this much at most (the meter was quiet: a busy moment, or the track came back).
const MAX_STEP_MS = 200;

export type HumGate = {
  // The server's switch, the person's turn, the server's all-clear for every turn they have finished, and no hard moment.
  allowed: boolean;
  // Scholar is listening: not speaking, not reading a passage and not starting an answer.
  listening: boolean;
  // The microphone is on: not muted, not on hold and not already off for a hum.
  micOpen: boolean;
  // Changes whenever a turn of the person's or an answer of Scholar's ends: the speech counted so far starts again.
  turn: number;
};

export type HumTiming = {
  // One report of the person's microphone: true when a hum should come now.
  report: (at: number, level: number, gate: HumGate) => boolean;
};

export function createHumTiming(): HumTiming {
  let turn: number | null = null;
  let lastAt: number | null = null;
  // The person's speech in this turn, and since the last hum, in ms.
  let speech = 0;
  let sinceHum = Number.POSITIVE_INFINITY;
  // When the pause began, or null while they speak.
  let pauseFrom: number | null = null;
  let lastHum = Number.NEGATIVE_INFINITY;
  return {
    report(at, level, gate) {
      const step = lastAt === null ? 0 : Math.min(Math.max(at - lastAt, 0), MAX_STEP_MS);
      lastAt = at;
      if (gate.turn !== turn) {
        turn = gate.turn;
        speech = 0;
        pauseFrom = null;
      }
      if (!gate.allowed || !gate.listening || !gate.micOpen) {
        pauseFrom = null;
        return false;
      }
      if (Number.isFinite(level) && level >= HUM_SPEAKING_LEVEL) {
        speech += step;
        sinceHum += step;
        pauseFrom = null;
        return false;
      }
      pauseFrom ??= at;
      if (speech < HUM_MIN_SPEECH_MS || at - pauseFrom < HUM_PAUSE_MS) return false;
      if (at - lastHum < HUM_GAP_MS || sinceHum < HUM_SPEECH_BETWEEN_MS) return false;
      lastHum = at;
      sinceHum = 0;
      return true;
    },
  };
}
