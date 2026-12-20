import { GROUP_INVITE_URL } from "@/constants/app";

// A reading group's invitation code (prompt 47, Decision 5): 8 characters of an alphabet with no look-alikes (no 0, O, 1, I or L),
// made by the server. The person may type it in lower case or with spaces or dashes; the invitation link carries it as
// https://gracehush.com/join/{code}. Nothing here logs a code or a link.

export const GROUP_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;

// A typed code, upper-cased with its spaces and dashes taken out, or null when it cannot be one.
export function readInviteCode(text: string): string | null {
  const code = text.replace(/[\s-]/g, "").toUpperCase();
  return CODE.test(code) ? code : null;
}

// The code of an invitation link (https://gracehush.com/join/{code}, with or without a trailing slash), or null for any other
// address.
export function inviteCodeFromUrl(url: string): string | null {
  if (!url.startsWith(GROUP_INVITE_URL)) return null;
  const rest = url.slice(GROUP_INVITE_URL.length).split(/[?#]/)[0]?.replace(/\/$/, "") ?? "";
  return rest.includes("/") ? null : readInviteCode(rest);
}

export function inviteLink(code: string): string {
  return `${GROUP_INVITE_URL}${code}`;
}
