import { AppError } from "../_shared/errors.ts";
import {
  AUDIO_MIME_TYPES,
  LIMITS,
  MAX_BODY_BYTES,
  MAX_RECORDING_MS,
  MAX_TEXT_LENGTH,
  MIN_RECORDING_MS,
  MIN_TEXT_LENGTH,
  RECORDING_GRACE_MS,
} from "./constants.ts";
import type { AudioMimeType, EntryKind, EntryOrigin, ProcessEntryRequest } from "./contracts.ts";

// A canonical, lowercase UUID v4: the same string the app builds the storage path from.
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// The one place a recording may be read from: {userId}/raw/{clientEntryId}.m4a (the step 18 layout).
export function rawAudioPath(userId: string, clientEntryId: string): string {
  return `${userId}/raw/${clientEntryId}.m4a`;
}

// Reads at most `maxBytes` (MAX_BODY_BYTES unless a caller asks for less), so a huge or endless body never sits in memory.
// Exported for scholar-voice-llm (step 39), whose caller is ElevenLabs and whose body is read whatever its content type says.
export async function readLimited(req: Request, maxBytes: number): Promise<string> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new AppError("PAYLOAD_TOO_LARGE", "body_size");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

// Scholar (step 38) reads its smaller bodies with the same reader and a lower limit.
export async function readJsonBody(req: Request, maxBytes = MAX_BODY_BYTES): Promise<unknown> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) throw new AppError("INVALID_REQUEST", "content_type");
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE", "body_size");
  const text = await readLimited(req, maxBytes);
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("INVALID_REQUEST", "json");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type RequestKind = EntryKind | "reflect";
const KINDS: readonly RequestKind[] = ["reflection", "prayer", "reflect"];
const ORIGINS: readonly EntryOrigin[] = ["today", "prayers"];
const LINE_BREAK = /[\r\n\p{Zl}\p{Zp}]/u;

// Prompt 42: no kind (a 1.0 app), or one of the three.
function readKind(value: unknown): RequestKind | undefined {
  if (value === undefined) return undefined;
  const kind = KINDS.find((item) => item === value);
  if (kind === undefined) throw new AppError("INVALID_REQUEST", "kind");
  return kind;
}

// A prayer's name (prompt 42): optional, one line, at most LIMITS.prayerTitle characters, trimmed, and null when empty. Only a
// prayer has one: a name with any other kind is refused.
function readName(value: unknown, kind: RequestKind | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (kind !== "prayer") throw new AppError("INVALID_REQUEST", "name_kind");
  if (typeof value !== "string") throw new AppError("INVALID_REQUEST", "name_type");
  const name = value.trim();
  if (LINE_BREAK.test(name)) throw new AppError("INVALID_REQUEST", "name_line");
  if (name.length > LIMITS.prayerTitle.maxChars) throw new AppError("INVALID_REQUEST", "name_long");
  return name === "" ? null : name;
}

// Where an entry of the person's own was saved from (prompt 44): absent (Prayers), "today" or "prayers", and only with a prayer.
function readOrigin(value: unknown, kind: RequestKind | undefined): EntryOrigin | undefined {
  if (value === undefined) return undefined;
  if (kind !== "prayer") throw new AppError("INVALID_REQUEST", "origin_kind");
  const origin = ORIGINS.find((item) => item === value);
  if (origin === undefined) throw new AppError("INVALID_REQUEST", "origin");
  return origin;
}

// Checks the body against the contract and returns it in the contract's own shape. Any other field in the body,
// a user_id included, is never read. `userId` is the verified caller: it is only used to check the audio path.
export function validateRequest(body: unknown, userId: string): ProcessEntryRequest {
  if (!isRecord(body)) throw new AppError("INVALID_REQUEST", "body_shape");
  // Audio travels through storage now. A body that carries it is an old client or a mistake.
  if ("audioBase64" in body) throw new AppError("INVALID_REQUEST", "audio_base64");

  const { clientEntryId, inputType } = body;
  if (typeof clientEntryId !== "string" || !UUID_V4.test(clientEntryId)) {
    throw new AppError("INVALID_REQUEST", "client_entry_id");
  }

  const kind = readKind(body.kind);
  // "Reflect on this" takes the prayer's client id alone: its words are read from its row, and it names no origin (prompt 44).
  if (kind === "reflect") {
    if (
      inputType !== undefined || body.text !== undefined || body.audioPath !== undefined || body.name !== undefined ||
      body.origin !== undefined
    ) {
      throw new AppError("INVALID_REQUEST", "reflect_shape");
    }
    return { clientEntryId, kind };
  }
  const name = readName(body.name, kind);
  const origin = readOrigin(body.origin, kind);
  // A 1.0 app's request comes back exactly as it was sent: no kind and no name. An origin is carried only when one was sent.
  const extra = kind === undefined
    ? {}
    : kind === "prayer"
    ? { kind, name, ...(origin === undefined ? {} : { origin }) }
    : { kind };

  if (inputType === "text") {
    if (typeof body.text !== "string") throw new AppError("INVALID_REQUEST", "text_type");
    const text = body.text.trim();
    if (text.length < MIN_TEXT_LENGTH) throw new AppError("TOO_SHORT", "text_short");
    if (text.length > MAX_TEXT_LENGTH) throw new AppError("PAYLOAD_TOO_LARGE", "text_long");
    return { clientEntryId, inputType, text, ...extra };
  }

  if (inputType === "audio") {
    const { audioPath, durationMs, mimeType } = body;
    // Never read another person's file: the path must be exactly this user's, for this entry.
    if (audioPath !== rawAudioPath(userId, clientEntryId)) throw new AppError("INVALID_REQUEST", "audio_path");
    if (typeof mimeType !== "string" || !(AUDIO_MIME_TYPES as readonly string[]).includes(mimeType)) {
      throw new AppError("INVALID_REQUEST", "audio_mime");
    }
    if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs < 0) {
      throw new AppError("INVALID_REQUEST", "audio_duration");
    }
    if (durationMs < MIN_RECORDING_MS) throw new AppError("TOO_SHORT", "audio_short");
    if (durationMs > MAX_RECORDING_MS + RECORDING_GRACE_MS) throw new AppError("PAYLOAD_TOO_LARGE", "audio_long");
    return { clientEntryId, inputType, audioPath, durationMs, mimeType: mimeType as AudioMimeType, ...extra };
  }

  throw new AppError("INVALID_REQUEST", "input_type");
}
