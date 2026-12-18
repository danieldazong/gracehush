// The message id of one turn of a live talk (step 39, decision 20). ElevenLabs can send the request for a turn again (it gives up on
// an attempt that brought no words in time and tries once more), and a turn must be screened, written and counted once. So the
// id is not random: it is worked out from the talk, the turn's number and its words, and a request sent again finds the same
// message. It is an HMAC under the server's own secret, so nobody outside can work out or guess a message's id, and it is shaped
// as a canonical version 4 UUID, which is what Scholar's engine takes for an id the phone made.

const encoder = new TextEncoder();

async function sign(secret: string, text: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
}

const hexOf = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export async function turnMessageId(
  secret: string,
  talkId: string,
  turnNumber: number,
  words: string,
): Promise<string> {
  // The three parts cannot run into one another: an id has no line break, and the number is written out.
  const bytes = (await sign(secret, `turn\n${talkId}\n${turnNumber}\n${words}`)).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // the RFC 4122 variant
  const hex = hexOf(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// The key of one turn of a live talk (2026-11-27, pieces.ts): the same for every piece of a turn that ElevenLabs sent in pieces,
// and for nothing else. It is worked out from the talk and from how many times Scholar had spoken in it before the turn (the
// assistant messages of ElevenLabs' request), which stays the same until Scholar speaks again: a piece's answer that nobody
// heard is not in ElevenLabs' record, and one that was heard, even in part, is. It is saved with the turn's message, so the whole
// turn can find its own earlier pieces. An HMAC under the server's secret with its own first line, so it is no message's id, and
// it says nothing by itself: not the talk, not the place, not a word.
export async function turnKey(secret: string, talkId: string, spokenBefore: number): Promise<string> {
  return hexOf((await sign(secret, `place\n${talkId}\n${spokenBefore}`)).slice(0, 16));
}
