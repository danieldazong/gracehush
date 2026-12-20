// The links rule of a post (Decision 7): no web address in any of its shapes. A scheme or "www." in any case; an email address;
// or a name, a dot and two to six lowercase letters ("example.com", "my-site.net"). The last is lowercase only, so a dot between
// two sentences ("Amen.Thank you") is no link, and a verse or an abbreviation ("Gen.1:1", "Ps. 23", "e.g.", "p.m.") never is.

const SCHEME_OR_WWW = /https?:\/\/|www\./i;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+\.\p{L}{2,}/u;
const DOMAIN = /[\p{L}\p{N}_-]+\.[a-z]{2,6}\b/u;

export function hasLink(text: string): boolean {
  return SCHEME_OR_WWW.test(text) || EMAIL.test(text) || DOMAIN.test(text);
}
