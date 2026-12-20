import { INVITE_ALPHABET, INVITE_LENGTH } from "./constants.ts";

// An invitation code (Decision 5), drawn from crypto.getRandomValues. A byte at or above LIMIT (248, the largest multiple of the
// alphabet's 31 characters under 256) is thrown away and another drawn, so every character is equally likely.

type Fill = (buffer: Uint8Array) => Uint8Array;

const LIMIT = 256 - (256 % INVITE_ALPHABET.length);
const CODE = new RegExp(`^[${INVITE_ALPHABET}]{${INVITE_LENGTH}}$`);

export function makeInviteCode(fill: Fill = (buffer) => crypto.getRandomValues(buffer)): string {
  let code = "";
  while (code.length < INVITE_LENGTH) {
    for (const byte of fill(new Uint8Array(16))) {
      if (byte >= LIMIT) continue;
      code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
      if (code.length === INVITE_LENGTH) break;
    }
  }
  return code;
}

// A code as the person typed it or the link carried it: trimmed and upper-cased, or null when it cannot be a code.
export function normalizeCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return CODE.test(code) ? code : null;
}
