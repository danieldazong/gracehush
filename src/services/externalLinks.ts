import * as WebBrowser from "expo-web-browser";
import { Linking, Platform, Share } from "react-native";

import { MANAGE_SUBSCRIPTION_URL, SUPPORT_EMAIL } from "@/constants/app";
import { messagesShareUrl, whatsAppShareUrl } from "@/utils/shareLinks";

export type LinkResult = { ok: true } | { ok: false };

// A result, never a throw, and nothing logged but one development warning. No Linking.canOpenURL: without declared query
// schemes it answers false for links that would open (WhatsApp's is the one scheme app.json declares: canOpenWhatsApp).
async function openUrl(url: string): Promise<LinkResult> {
  try {
    await Linking.openURL(url);
    return { ok: true };
  } catch {
    if (__DEV__) console.warn("[links] a link could not be opened");
    return { ok: false };
  }
}

// The store's subscriptions page. It opens through Linking so the App Store or the Play Store handles it, never the in-app
// browser. RevenueCat's managementURL for this customer wins when it is an https: address (step 30); otherwise the store's own
// page.
export function openManageSubscription(url?: string | null): Promise<LinkResult> {
  if (typeof url === "string" && url.startsWith("https://")) return openUrl(url);
  return openUrl(
    Platform.OS === "ios" ? MANAGE_SUBSCRIPTION_URL.ios : MANAGE_SUBSCRIPTION_URL.android,
  );
}

// The Privacy Policy and the Terms of Use open in the in-app browser.
export async function openLegalPage(url: string): Promise<LinkResult> {
  try {
    await WebBrowser.openBrowserAsync(url);
    return { ok: true };
  } catch {
    if (__DEV__) console.warn("[links] a web page could not be opened");
    return { ok: false };
  }
}

// The export's ZIP (step 31): a one-hour link, opened in the system browser, which saves the file (Safari to Files, Chrome to
// Downloads). Anything that is not an https: link is refused.
export function openExportDownload(url: string): Promise<LinkResult> {
  if (!url.startsWith("https://")) return Promise.resolve({ ok: false });
  return openUrl(url);
}

// A call to a number: the help line under a heavy moment's devotional (components/HelpLine.tsx). The phone app asks before it
// dials. A tablet or a phone with no phone app answers { ok: false }, and the line says to dial the number by hand.
export function openPhoneCall(number: string): Promise<LinkResult> {
  return openUrl(`tel:${number}`);
}

// A text message to a number, with its first word typed when the service asks for one (the National Domestic Violence Hotline's
// START). The messages app opens with the text ready and sends nothing by itself. The body follows "&" on iOS and "?" on Android
// (AGENTS.md, the vendor note on tel: and sms: links).
export function openTextMessage(number: string, body: string | null = null): Promise<LinkResult> {
  const prefill = body === null ? "" : `${Platform.OS === "ios" ? "&" : "?"}body=${encodeURIComponent(body)}`;
  return openUrl(`sms:${number}${prefill}`);
}

// A web page in the in-app browser: the directory of help lines outside the US.
export async function openWebPage(url: string): Promise<LinkResult> {
  try {
    await WebBrowser.openBrowserAsync(url);
    return { ok: true };
  } catch {
    if (__DEV__) console.warn("[links] a web page could not be opened");
    return { ok: false };
  }
}

// The apps GraceHush's share panel opens itself (2026-11-16): each with the message typed in, so the person picks the chat
// there, taps Send and stays in it.
export type ShareApp = "whatsApp" | "messages";

// Whether the phone has WhatsApp, so the share panel offers it. canOpenURL answers only for a scheme the app declares
// (LSApplicationQueriesSchemes in app.json), which reaches a phone with a new build, so a development build always offers
// WhatsApp, and a tap there falls back to the system share sheet when it cannot be opened. Android needs a <queries> entry
// that no build has, so it answers false there. Messages is on every phone and is not asked about.
export async function canOpenWhatsApp(): Promise<boolean> {
  if (__DEV__) return true;
  try {
    return await Linking.canOpenURL("whatsapp://send");
  } catch {
    return false;
  }
}

// The app itself with the message typed in (utils/shareLinks.ts): WhatsApp's chat picker, or a new message in Messages. When
// the app cannot be opened, the system share sheet opens with the same message, so a tap never does nothing.
export async function shareToApp(app: ShareApp, message: string): Promise<void> {
  const url = app === "whatsApp" ? whatsAppShareUrl(message) : messagesShareUrl(message, Platform.OS);
  const opened = await openUrl(url);
  if (!opened.ok) await openSystemShare(message);
}

// The system share sheet: Copy, Mail, AirDrop and every other app on the phone. Each app's panel in it closes back into
// GraceHush after Send, as iOS does. A sheet that cannot open shares nothing, and there is nothing to show. Answers whether the
// message left: false when the sheet was closed (iOS alone says so) or could not open.
export async function openSystemShare(message: string): Promise<boolean> {
  try {
    return (await Share.share({ message })).action !== Share.dismissedAction;
  } catch {
    return false;
  }
}

// A file in the system share sheet (iOS): the Today tab's word card as a picture (services/wordCardShare.ts). WhatsApp's and
// Messages' own links carry text only, so a picture goes through the iPhone's share menu, where each app's panel closes back
// into GraceHush after Send. Nothing is sent with it: the picture says everything. A sheet that cannot open shares nothing.
export async function openSystemShareFile(url: string): Promise<void> {
  try {
    await Share.share({ url });
  } catch {
    // The share sheet could not open.
  }
}

// No device details, no user id and no body: the person writes what they want to say.
export function openSupportEmail(): Promise<LinkResult> {
  return openUrl(`mailto:${SUPPORT_EMAIL}?subject=GraceHush%20feedback`);
}
