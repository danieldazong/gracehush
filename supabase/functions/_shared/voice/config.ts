import type { ScholarTalkHum } from "../../process-entry/contracts.ts";
import { optionalEnv } from "../env.ts";
import { AppError } from "../errors.ts";
import { readVoiceAgents, type VoiceKey } from "./voices.ts";

// The secrets and the switch of a live talk (step 39). Each is read when a request needs it, and a missing or malformed one is a
// 500 logged as bad_config:<NAME>: never a talk on a half-configured project. Nothing here is ever logged or sent to the phone.

// SCHOLAR_VOICE_ENABLED is read on every request: anything but "true" is off, and then no talk starts and no voice secret is read.
export const voiceEnabled = (): boolean => optionalEnv("SCHOLAR_VOICE_ENABLED") === "true";

// SCHOLAR_LISTEN_VOICE_ENABLED (2026-11-19) is read on every Listen request: "true" reads an answer aloud in the voice the person
// chose, through ElevenLabs; anything else keeps the devotional's Google voice. It is apart from SCHOLAR_VOICE_ENABLED, so either
// can be switched alone. Switch it on only once the key may delete what ElevenLabs keeps of a reading (scholar-speak deletes it
// at once) and the Privacy Policy names it.
export const listenVoiceEnabled = (): boolean => optionalEnv("SCHOLAR_LISTEN_VOICE_ENABLED") === "true";

// SCHOLAR_TALK_HUM (2026-11-26) is read at each talk's start and handed to the phone: "second_turn" or "first_turn" lets it make
// Scholar's wordless "mm" in the person's pauses from that turn on (Audio Rules and Crisis Safety Rules say when it never
// does); anything else, or nothing, is "off". It stays "off" in production until the pastor and the counsellor have heard the
// hums and accepted their rules, and it changes with no new app build.
export const talkHum = (): ScholarTalkHum => {
  const value = optionalEnv("SCHOLAR_TALK_HUM");
  return value === "second_turn" || value === "first_turn" ? value : "off";
};

// SCHOLAR_TALK_PIECES (2026-11-27) is read on every turn of a talk and wherever a message is flagged: "true" makes a turn that
// ElevenLabs sent in pieces one turn (pieces.ts and scholar-turn/turn.ts say how, and what keeps it safe). Anything else, or
// nothing, is off, and then nothing of it happens: no turn key is saved, no piece is looked for, no message is replaced and no
// mark is ever taken back. It stays off in production until the pastor and the counsellor have accepted the rule and its test
// sentences (Crisis Safety Rules, "A turn in pieces"), and it changes with no deploy and no new app build.
export const talkPieces = (): boolean => optionalEnv("SCHOLAR_TALK_PIECES") === "true";

function secret(name: string, pattern: RegExp): string {
  const value = optionalEnv(name);
  if (value === undefined || !pattern.test(value)) throw new AppError("INTERNAL", `bad_config:${name}`);
  return value;
}

// Signs and verifies a talk's session (session.ts) and works out a turn's message id (turnId.ts). Only the server holds it.
export const readSessionSecret = (): string => secret("SCHOLAR_VOICE_SESSION_SECRET", /^[\x21-\x7e]{32,256}$/);

// What ElevenLabs sends with every turn, stored at ElevenLabs as the agents' custom LLM key (agent_setup.ts).
export const readLlmSecret = (): string => secret("ELEVENLABS_LLM_SECRET", /^[A-Za-z0-9_-]{32,256}$/);

// The workspace's API key: ElevenAgents write and Voices read for a talk, and for Listen in the chosen voice (2026-11-19) Text to
// Speech and History write too (scholar-speak deletes each reading from ElevenLabs' history).
export const readElevenLabsKey = (): string => secret("ELEVENLABS_API_KEY", /^sk_[A-Za-z0-9]{20,}$/);

// The key and each voice's agent.
export type ElevenLabsConfig = { apiKey: string; agents: Record<VoiceKey, string> };

export function readElevenLabsConfig(): ElevenLabsConfig {
  return { apiKey: readElevenLabsKey(), agents: readVoiceAgents() };
}
