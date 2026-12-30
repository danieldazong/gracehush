import { FRIEND_INVITE_APP_URL, FRIEND_INVITE_URL, GROUP_INVITE_APP_URL, GROUP_INVITE_URL } from "@/constants/app";

// A reading group's invitation code (prompt 47, Decision 5): 8 characters of an alphabet with no look-alikes (no 0, O, 1, I or L),
// made by the server. The person may type it in lower case or with spaces or dashes; the invitation link carries it as
// https://gracehush.com/join/{code}. A person's code for friends (prompt 55) is made the same way, and its link is
// https://gracehush.com/friend/{code}. The website's pages for these links open the app with gracehush://join/{code} and
// gracehush://friend/{code}. Nothing here logs a code or a link.

export const GROUP_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;

// A typed code, upper-cased with its spaces and dashes taken out, or null when it cannot be one.
export function readInviteCode(text: string): string | null {
  const code = text.replace(/[\s-]/g, "").toUpperCase();
  return CODE.test(code) ? code : null;
}

// The code of a link under one of the `bases` (with or without a trailing slash), or null for any other address.
function codeFromUrl(url: string, bases: readonly string[]): string | null {
  const base = bases.find((start) => url.startsWith(start));
  if (base === undefined) return null;
  const rest = url.slice(base.length).split(/[?#]/)[0]?.replace(/\/$/, "") ?? "";
  return rest.includes("/") ? null : readInviteCode(rest);
}

export const inviteCodeFromUrl = (url: string): string | null => codeFromUrl(url, [GROUP_INVITE_URL, GROUP_INVITE_APP_URL]);
export const inviteLink = (code: string): string => `${GROUP_INVITE_URL}${code}`;

export const friendCodeFromUrl = (url: string): string | null => codeFromUrl(url, [FRIEND_INVITE_URL, FRIEND_INVITE_APP_URL]);
export const friendLink = (code: string): string => `${FRIEND_INVITE_URL}${code}`;
