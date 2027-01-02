import { usePreventRemove, type NavigationAction } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SegmentedControl } from "@/components/SegmentedControl";
import {
  MAX_PRAYER_NAME_LENGTH,
  MIN_RECORDING_MS,
  MIN_TEXT_LENGTH,
  NEW_ENTRY_STEP_SAVED_MS,
  NEW_ENTRY_STEP_SENT_MS,
  PRIVACY_POLICY_URL,
} from "@/constants/app";
import { copy } from "@/constants/copy";
import { layout } from "@/constants/theme";
import { readCachedEntry } from "@/data/journalRepository";
import * as outbox from "@/db/outbox";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useColors, useDark } from "@/hooks/useColors";
import { useRecorder } from "@/hooks/useRecorder";
import type { RootStackScreenProps } from "@/navigation/types";
import { keepOutOfAnalytics } from "@/services/analytics";
import { openLegalPage } from "@/services/externalLinks";
import { haptics } from "@/services/haptics";
import { discardItem, syncAndWait, syncNow } from "@/services/syncEngine";
import { selectIsOnline, useOfflineStore, type SavedNote } from "@/store/offlineStore";

import { AiPermissionSheet } from "./AiPermissionSheet";
import { ProcessingOverlay, type OverlayFailure, type OverlaySteps } from "./ProcessingOverlay";
import { SpeakSection } from "./SpeakSection";
import { WriteSection } from "./WriteSection";

const { header, modes, footer, discard, discardRecording, processing, prayer: prayerText } = copy.newEntry;

// After the modal transition, as in EmailSheet: autoFocus inside a modal can leave the keyboard closed.
const FOCUS_DELAY_MS = 350;

// The footer button's padding, gap and icon, and the width of its longest label at 15 SemiBold. Below
// their sum (scaled with the font) the button wraps under Cancel instead of clipping.
const BUTTON_CHROME = 74;
const LONGEST_BUTTON_LABEL = 130;

// A prayer's name is one line (prompt 42): a line break that comes in with a paste becomes a space, so the server never refuses it.
const NAME_LINE_BREAKS = /[\r\n\u2028\u2029]+/g;

const icons = {
  close: { android: "close", ios: "xmark" },
  lock: { android: "lock", ios: "lock.fill" },
  arrow: { android: "arrow_forward", ios: "arrow.right" },
} satisfies Record<string, SymbolViewProps["name"]>;

const modeItems = [
  { value: "speak", label: modes.speak },
  { value: "write", label: modes.write },
] as const;

type Phase = "editing" | "sending" | "error";
type DialogKind = "leave" | "record-again";
// The phone could not save the reflection, or the server refused it for a reason only the person can fix.
type Failure = { kind: "save" } | { kind: "refused"; code: string };
type QueuedItem = Parameters<typeof outbox.enqueue>[0];
// The saved prayer an edit starts from (prompt 42), to tell whether anything changed.
type EditStart = { text: string; name: string };

// New Prayer's name field (prompt 42): optional, one line, at most MAX_PRAYER_NAME_LENGTH.
function PrayerNameField({ value, onChangeText }: { value: string; onChangeText: (text: string) => void }) {
  const dark = useDark();
  const colors = useColors();
  const { name } = prayerText;
  return (
    <View className="mb-4 gap-1.5">
      <Text className="text-label-md text-ink">{name.label}</Text>
      <TextInput
        accessibilityLabel={name.label}
        className="input"
        value={value}
        onChangeText={(text) => onChangeText(text.replace(NAME_LINE_BREAKS, " "))}
        placeholder={name.placeholder}
        placeholderTextColor={colors.mauve}
        maxLength={MAX_PRAYER_NAME_LENGTH}
        autoCapitalize="sentences"
        autoCorrect
        returnKeyType="done"
        keyboardAppearance={dark ? "dark" : "light"}
        underlineColorAndroid="transparent"
      />
    </View>
  );
}

export function NewEntryScreen({ navigation, route }: RootStackScreenProps<"NewEntry">) {
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  const { allowed, setAllowed } = useAiPermission();
  // New Entry for an entry of the person's own (prompt 42; prompt 44: from Today or from Prayers, `origin`), saved as it is, with
  // nothing made from it. With `editId` it edits a saved entry, in words only: the entry keeps its id, its recording and its day.
  // Without an origin it is New Reflection ("Edit and resend").
  const origin = route.params.origin;
  const isPrayer = origin !== undefined;
  const editId = isPrayer ? route.params.editId : undefined;
  // One id per reflection: the recording is named after it (recordings/{id}.m4a), the outbox row is keyed by it, and the
  // server treats a second request with it as the same reflection. "Edit and resend" opens this screen with the id of
  // the item it edits. "Record again" after a refusal makes a new one, because the server has kept the old one. An edited
  // prayer goes under the prayer's own id, read from the phone below.
  const [clientEntryId, setClientEntryId] = useState(() => route.params.resend ?? randomUUID());
  const recorder = useRecorder(clientEntryId);
  const [mode, setMode] = useState(editId === undefined ? route.params.mode : "write");
  // A heavy group post's "Keep it in my journal" (prompt 47) opens with its words in the box.
  const [text, setText] = useState(route.params.words ?? "");
  // "Write about this reading" (prompt 45) opens with the day's title as the entry's name; the person can change it.
  const [name, setName] = useState(route.params.title ?? "");
  const [editStart, setEditStart] = useState<EditStart | null>(null);
  const [phase, setPhase] = useState<Phase>("editing");
  // The overlay's two ticks while sending (2026-11-10): the reflection is saved in the outbox, and the request has left.
  const [steps, setSteps] = useState<OverlaySteps>({ saved: false, sent: false });
  const [failure, setFailure] = useState<Failure | null>(null);
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  // True while a reflection is being saved on this phone with no overlay (the phone is offline).
  const [saving, setSaving] = useState(false);
  // New Prayer asks for the AI permission after Save (prompt 42), with the prayer already saved on this phone: `asking` shows the
  // sheet, and `askedItem` is the prayer that waits for the answer.
  const [asking, setAsking] = useState(false);
  const askedItem = useRef<QueuedItem | null>(null);
  const inputRef = useRef<TextInputInstance>(null);
  // The removal the guard stopped, kept until the dialog is answered.
  const pendingLeave = useRef<NavigationAction | null>(null);
  // Set just before every deliberate exit, so the guard lets it through.
  const leaving = useRef(false);
  const mounted = useRef(false);
  // Blocks a second press while a submit is on its way.
  const submitting = useRef(false);
  // What was last saved, for "Try again" after the phone could not save it.
  const lastItem = useRef<QueuedItem | null>(null);
  // True once the reflection is in the outbox. Leaving on purpose with "Discard" then deletes it as well.
  const inOutbox = useRef(false);
  // When the overlay opened, and the timers that tick its steps: a step ticks when its thing is done, and not before its
  // place on the screen (NEW_ENTRY_STEP_*_MS), so the cards are read in turn and never all at once.
  const sendingSince = useRef(0);
  const stepTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // A take that is recording or paused is already something to keep, and the toggle stays locked until it is stopped.
  const recordingOpen = recorder.state === "recording" || recorder.state === "paused";
  const hasAudio = recordingOpen || recorder.state === "recorded";
  // An edit has something to keep only when its words or its name changed. A new entry's name alone is something to keep once it
  // is not the one the screen was opened with, which the app filled in ("Write about this verse", "Write about this reading").
  const changed = editStart !== null && (text.trim() !== editStart.text || name.trim() !== editStart.name);
  const named = isPrayer && name.trim().length > 0 && name.trim() !== route.params.title?.trim();
  const hasContent = editId !== undefined ? changed : hasAudio || text.trim().length > 0 || named;
  const canSubmit =
    (mode === "speak" ? hasAudio && recorder.durationMs >= MIN_RECORDING_MS : text.trim().length >= MIN_TEXT_LENGTH) &&
    (editId === undefined || changed);
  const modeLocked = recordingOpen || recorder.state === "requesting";
  // The AI permission's sheet: at once for a reflection, and after Save for a prayer.
  const showPermission = isPrayer ? asking : !allowed;

  useEffect(() => {
    mounted.current = true;
    const timers = stepTimers.current;
    return () => {
      mounted.current = false;
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);

  // The field is not focused until the AI permission is answered: the keyboard comes up after "Allow". A prayer asks after Save
  // (prompt 42), so its field is focused at once, and an "Allow" there brings no keyboard up behind the overlay.
  const focusField = route.params.mode === "write" && (isPrayer || allowed);
  useEffect(() => {
    if (!focusField) return undefined;
    const timer = setTimeout(() => inputRef.current?.focus(), FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [focusField]);

  // "Edit and resend" from Journal: the words that were refused come back into the field, and sending them again
  // reuses the same id (outbox.enqueue puts the refused item back in the queue with the new words).
  const resend = route.params.resend;
  useEffect(() => {
    if (resend === undefined) return undefined;
    let cancelled = false;
    outbox.get(resend).then(
      (item) => {
        if (!cancelled && item?.text) {
          inOutbox.current = true;
          setText(item.text);
        }
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [resend]);

  // Edit prayer (prompt 42): the saved words and name come into the fields, and Save sends them under the prayer's own id.
  useEffect(() => {
    if (editId === undefined) return undefined;
    let cancelled = false;
    readCachedEntry(editId).then(
      (entry) => {
        if (cancelled || entry === null || entry.clientEntryId === null) return;
        const words = entry.transcript?.trim() ?? "";
        const title = entry.prayer?.title.trim() ?? "";
        setClientEntryId(entry.clientEntryId);
        setText(words);
        setName(title);
        setEditStart({ text: words, name: title });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [editId]);

  // Every removal fires this, replace() included, so deliberate exits set `leaving` first and the
  // guard passes the action straight on. While sending nothing may leave; otherwise ask first. A prayer that waits for the AI
  // permission's answer is already saved on this phone, so leaving then loses nothing.
  usePreventRemove((allowed || isPrayer) && !asking && (phase !== "editing" || hasContent), ({ data }) => {
    if (leaving.current) {
      navigation.dispatch(data.action);
    } else if (phase !== "sending") {
      pendingLeave.current = data.action;
      setDialog("leave");
    }
  });

  function keepEditing() {
    pendingLeave.current = null;
    setDialog(null);
  }

  async function confirmLeave() {
    const action = pendingLeave.current;
    pendingLeave.current = null;
    setDialog(null);
    await recorder.discard();
    // Discarding deletes the reflection from this phone, the queued copy too.
    if (inOutbox.current) await discardItem(clientEntryId);
    // The kept action already carries the routes the guard asked about, so it passes.
    if (action) navigation.dispatch(action);
  }

  async function confirmRecordAgain() {
    setDialog(null);
    await recorder.discard();
  }

  // A reflection saved offline, or refused and closed, leaves this screen for Journal, where its card is, with one calm line
  // when there is one to say.
  function leaveToJournal(note: SavedNote | null) {
    if (note !== null) useOfflineStore.getState().setSavedNote(note);
    leaving.current = true;
    navigation.popTo("MainTabs", { screen: "Journal" });
  }

  // An entry of the person's own leaves for the tab it came from (prompt 44), where its card says where it stands. The notice
  // there ("Saved." or "Saved and added to Prayers." on Today, "Saved to your prayers." on Prayers) is the sync engine's, set
  // once the server has saved it, inside the handoff or after it.
  function leaveToOrigin() {
    leaving.current = true;
    // From a reading plan's day (prompt 45, `returnTo: "back"`) the person lands on that day again, not on the tab.
    if (route.params.returnTo === "back") navigation.goBack();
    else navigation.popTo("MainTabs", { screen: origin === "today" ? "Journal" : "Prayers" });
  }

  // Where whatever is saved on this phone goes when the screen lets go of it.
  function leaveToList(note: SavedNote | null) {
    if (isPrayer) leaveToOrigin();
    else leaveToJournal(note);
  }

  function clearStepTimers() {
    for (const timer of stepTimers.current) clearTimeout(timer);
    stepTimers.current.length = 0;
  }

  // Ticks one step of the overlay once its thing is done, and not before its place on the screen.
  function tickStep(step: keyof OverlaySteps, notBeforeMs: number) {
    const wait = Math.max(0, sendingSince.current + notBeforeMs - Date.now());
    const timer = setTimeout(() => {
      if (mounted.current) setSteps((previous) => (previous[step] ? previous : { ...previous, [step]: true }));
    }, wait);
    stepTimers.current.push(timer);
  }

  function openOverlay() {
    clearStepTimers();
    sendingSince.current = Date.now();
    setSteps({ saved: false, sent: false });
    setFailure(null);
    setPhase("sending");
  }

  // Saves the reflection on this phone first, and only then tries the network: what is saved is never lost to a failed
  // request. Online, the overlay shows for the handoff (three seconds, 2026-11-10) while the sync engine starts on it; a
  // reflection that takes longer, which is the usual case, opens its own screen, which fills in when the server has finished.
  // Offline, there is nothing to wait for. A prayer with no AI permission yet waits for the sheet's answer (prompt 42).
  async function save(item: QueuedItem) {
    // Words that came from a group (prompts 47 and 50c): no event ever says that this entry was saved (prompt 54).
    if (route.params.words !== undefined) keepOutOfAnalytics(item.clientEntryId);
    const online = selectIsOnline(useOfflineStore.getState()) !== false;
    const waitsForPermission = isPrayer && !allowed;
    if (online && !waitsForPermission) {
      openOverlay();
    } else {
      setSaving(true);
    }
    try {
      // A refused written reflection is still in the outbox under this id. If the person has switched to Speak since,
      // the recording replaces it: the old row goes (its words are not wanted any more), and the new one takes its id.
      if (inOutbox.current) {
        const existing = await outbox.get(item.clientEntryId);
        if (existing !== null && existing.inputType !== item.inputType) await outbox.remove(item.clientEntryId);
      }
      await outbox.enqueue(item);
      inOutbox.current = true;
      if (online && !waitsForPermission) tickStep("saved", NEW_ENTRY_STEP_SAVED_MS);
    } catch {
      if (!mounted.current) return;
      submitting.current = false;
      setSaving(false);
      setFailure({ kind: "save" });
      setPhase("error");
      return;
    }
    if (!mounted.current) return;
    if (waitsForPermission) {
      // The prayer is saved on this phone: the sheet asks now. "Allow" sends it, and "Not now" leaves it waiting on Prayers, where
      // its card says so.
      askedItem.current = item;
      setSaving(false);
      setAsking(true);
      return;
    }
    await send(item, online);
  }

  // "Allow" on the sheet New Prayer shows after Save: the prayer that waited goes, as it would have with the permission given.
  function allowAndSend() {
    setAllowed(true);
    setAsking(false);
    const item = askedItem.current;
    askedItem.current = null;
    if (item === null) return;
    const online = selectIsOnline(useOfflineStore.getState()) !== false;
    if (online) {
      openOverlay();
      tickStep("saved", NEW_ENTRY_STEP_SAVED_MS);
    } else {
      setSaving(true);
    }
    void send(item, online);
  }

  async function send(item: QueuedItem, online: boolean) {
    if (!online) {
      void syncNow("submit");
      leaveToList("offline");
      return;
    }
    // The wait is the engine's WAIT_MS (NEW_ENTRY_WAIT_MS, three seconds): a fast answer opens the reflection, and otherwise
    // Reflection opens on the reflection being prepared, by the id this phone gave it, and turns into it when the engine has
    // finished (2026-11-10, the owner's request: the progress is shown once, here, and never again as a card on Journal).
    // "Sent" ticks when the processor hands the request to the server (its "receiving" stage, after a recording's upload).
    // A prayer also watches its entry: the server marks a heavy one before it writes its reflection (prompt 42, Decision 10).
    const result = await syncAndWait(item.clientEntryId, {
      onStage: (stage) => {
        if (stage === "receiving") tickStep("sent", NEW_ENTRY_STEP_SENT_MS);
      },
      watchHeavy: isPrayer,
    });
    if (!mounted.current) return;
    clearStepTimers();
    switch (result.kind) {
      case "ready":
        leaving.current = true;
        // A heavy moment gets no success tap: it is met as calmly as the reflection it opens.
        if (!result.isCrisis) haptics.success();
        // Reflection shows a heavy moment like any other reflection, with its quiet help line. The server never counts or
        // limits a heavy moment, so it never reaches the Paywall.
        navigation.replace("Reflection", { entryId: result.entryId });
        break;
      case "heavy":
        // A heavy prayer (prompt 42): Reflection opens on its reflection being written, as a heavy entry's does. No tap.
        leaving.current = true;
        navigation.replace("Reflection", { entryId: result.entryId });
        break;
      case "saved":
        // An entry the server saved as it is. No tap: the notice on the tab it came from says it.
        leaveToOrigin();
        break;
      case "limit":
        if (isPrayer) {
          // An entry of the person's own is never limited (Decision 12): this cannot come, and the entry waits on its tab if it
          // does.
          leaveToOrigin();
          break;
        }
        leaving.current = true;
        // The reflection is saved (on this phone, and on the server: the 402 names the entry it saved): the Paywall says so.
        navigation.replace("Paywall", { source: "limit", entryId: result.entryId ?? item.clientEntryId });
        break;
      case "needs_action":
        submitting.current = false;
        setFailure({ kind: "refused", code: result.code });
        setPhase("error");
        break;
      case "later":
        if (isPrayer) {
          // The entry is on its way, or waits to be sent again: its card on its tab says "Saving…" until it is saved.
          leaveToOrigin();
          break;
        }
        // No answer within the handoff (the usual case: the server takes 10 to 30 seconds), or none at all yet (offline again,
        // busy, a retry is scheduled): the engine goes on by itself, and the reflection's own screen opens on it, by the id this
        // phone gave it. Reflection shows it being prepared and turns into the reflection the moment the engine finishes it;
        // a refusal or the free limit are shown there too (its card on Journal keeps Review and See plans).
        leaving.current = true;
        navigation.replace("Reflection", { entryId: item.clientEntryId });
        break;
    }
  }

  async function submit() {
    if (!canSubmit || submitting.current) return;
    submitting.current = true;
    Keyboard.dismiss();
    // An entry of the person's own carries its kind, its name and (prompt 44) the tab it came from, and an edit the saved entry
    // it changes (outbox.enqueue).
    const trimmedName = name.trim();
    const kind = isPrayer
      ? {
          kind: "prayer" as const,
          name: trimmedName === "" ? null : trimmedName,
          editOf: editId ?? null,
          origin,
        }
      : {};
    let item: QueuedItem;
    if (mode === "speak") {
      // Finish while recording or paused stops first (the file is then in recordings/), then queues what was recorded.
      const audio = recordingOpen ? await recorder.stop() : recorder.recording;
      if (!audio) {
        submitting.current = false;
        return;
      }
      item = {
        clientEntryId,
        inputType: "audio",
        durationMs: audio.durationMs,
        mimeType: audio.mimeType,
        ...kind,
      };
    } else {
      item = { clientEntryId, inputType: "text", text: text.trim(), ...kind };
    }
    lastItem.current = item;
    await save(item);
  }

  // The phone could not save the reflection: the same item again, with the same id.
  function retrySave() {
    if (!lastItem.current || submitting.current) return;
    submitting.current = true;
    void save(lastItem.current);
  }

  // Back to what was on screen. A refused written reflection stays in the outbox until it is sent again or deleted.
  function backToEditing() {
    submitting.current = false;
    setSaving(false);
    setFailure(null);
    setPhase("editing");
  }

  // A refused recording cannot be fixed: the item and its file go, and the next take gets a new id.
  async function recordAgainAfterRefusal() {
    await discardItem(clientEntryId);
    await recorder.discard();
    inOutbox.current = false;
    lastItem.current = null;
    setClientEntryId(randomUUID());
    backToEditing();
  }

  // The item stays in the outbox: Journal shows it with "Review", and Prayers with "Try again".
  function closeAfterRefusal() {
    leaveToList(null);
  }

  let overlayFailure: OverlayFailure | null = null;
  if (phase === "error" && failure !== null) {
    const { refused } = processing.failures;
    const saveFailure = isPrayer ? prayerText.failures.save : processing.failures.save;
    overlayFailure =
      failure.kind === "save"
        ? {
            title: saveFailure.title,
            body: saveFailure.body,
            primary: { label: saveFailure.primary, onPress: retrySave },
            secondary: { label: saveFailure.secondary, onPress: backToEditing },
          }
        : {
            title: isPrayer ? prayerText.failures.refusedTitle : refused.title,
            body: isPrayer ? prayerText.reason(failure.code) : copy.problems.reason(failure.code),
            primary:
              mode === "speak"
                ? { label: refused.recordAgain, onPress: () => void recordAgainAfterRefusal() }
                : { label: refused.editText, onPress: backToEditing },
            secondary: { label: refused.close, onPress: closeAfterRefusal },
          };
  }

  const padding = width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding;
  const editing = phase === "editing";
  const title = isPrayer ? (editId !== undefined ? prayerText.editTitle : prayerText.title) : header.title;
  // One word for an entry of the person's own, spoken or written (prompt 44): "Save".
  const buttonLabel = isPrayer ? prayerText.footer.save : mode === "speak" ? footer.finish : footer.submit;
  const leaveText = isPrayer
    ? editId !== undefined
      ? {
          title: prayerText.discard.editTitle,
          body: prayerText.discard.editBody,
        }
      : { title: prayerText.discard.title, body: prayerText.discard.body }
    : { title: discard.title, body: discard.body };
  const nameField = isPrayer ? <PrayerNameField value={name} onChangeText={setName} /> : null;

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        {/* The editing view stays mounted under the overlay, so a retry keeps the text and the recording, and under the AI permission
            sheet, where screen readers cannot reach it until the person has answered. */}
        <View
          style={styles.flex}
          accessibilityElementsHidden={!editing || showPermission}
          importantForAccessibility={editing && !showPermission ? "auto" : "no-hide-descendants"}
        >
          <View className="screen__content min-h-14 flex-row items-center gap-2 py-1">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.common.close}
              onPress={() => navigation.goBack()}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="size-11 items-center justify-center">
                <Icon name={icons.close} size={20} color={colors.ink} />
              </View>
            </Pressable>
            <View className="flex-1">
              <Text accessibilityRole="header" className="text-section text-plum-deep">
                {title}
              </Text>
            </View>
            <View className="shrink-0 flex-row items-center gap-1 rounded-full bg-linen-deep px-2.5 py-1">
              <Icon name={icons.lock} size={14} color={colors.plumDeep} />
              <Text className="text-label-md text-plum-deep">{header.private}</Text>
            </View>
          </View>
          <View className="screen__content my-1">
            <View className="divider" />
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: padding, paddingBottom: 24 }}
          >
            {/* An edit is words only: a spoken prayer's words are edited as text (prompt 42). */}
            {editId === undefined ? (
              <View className="mb-4 mt-1">
                <SegmentedControl
                  items={modeItems}
                  value={mode}
                  onChange={setMode}
                  variant="plum"
                  compact
                  disabled={modeLocked}
                  accessibilityLabel={modes.label}
                />
              </View>
            ) : null}
            {mode === "speak" ? (
              <SpeakSection
                recorder={recorder}
                onRecordAgain={() => setDialog("record-again")}
                onWriteInstead={() => setMode("write")}
                prayer={isPrayer}
              >
                {/* The name comes after the recording, before Finish. */}
                {recorder.state === "recorded" ? <View className="mt-4">{nameField}</View> : null}
              </SpeakSection>
            ) : (
              <WriteSection text={text} onChangeText={setText} inputRef={inputRef} prayer={isPrayer}>
                {nameField}
              </WriteSection>
            )}
          </ScrollView>

          <View className="screen__content flex-row flex-wrap items-center gap-x-4 gap-y-2 pb-3 pt-3">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={footer.cancel}
              className="min-h-11 justify-center px-5"
              onPress={() => navigation.goBack()}
            >
              <Text className="text-label-lg text-ink-80">{footer.cancel}</Text>
            </Pressable>
            <View className="flex-1" style={{ minWidth: BUTTON_CHROME + LONGEST_BUTTON_LABEL * fontScale }}>
              <PrimaryButton
                label={buttonLabel}
                iconRight={icons.arrow}
                disabled={!canSubmit}
                loading={saving}
                onPress={submit}
              />
            </View>
          </View>
        </View>

        {editing ? null : (
          <ProcessingOverlay
            entryKind={mode === "speak" ? "audio" : "text"}
            steps={steps}
            failure={overlayFailure}
            prayer={isPrayer}
          />
        )}
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={dialog === "leave"}
        tone="destructive"
        title={leaveText.title}
        body={leaveText.body}
        confirmLabel={discard.confirm}
        cancelLabel={discard.cancel}
        onConfirm={confirmLeave}
        onCancel={keepEditing}
      />
      <ConfirmDialog
        visible={dialog === "record-again"}
        tone="destructive"
        title={discardRecording.title}
        body={discardRecording.body}
        confirmLabel={discardRecording.confirm}
        cancelLabel={discardRecording.cancel}
        onConfirm={confirmRecordAgain}
        onCancel={() => setDialog(null)}
      />
      {/* Nothing can be said or written until this account has answered (Apple's guideline 5.1.2(i)). The sheet is the last thing the
          screen draws and covers all of it, so every touch lands on the sheet: nothing typed or recorded waits on the answer, and
          "Not now" has nothing to lose. An entry of the person's own (prompt 42) asks after Save instead, with the entry saved on
          this phone and nothing sent: "Not now" leaves it waiting on the tab it came from. */}
      {showPermission ? (
        <AiPermissionSheet
          onAllow={isPrayer ? allowAndSend : () => setAllowed(true)}
          onNotNow={() => (isPrayer ? leaveToOrigin() : leaveToJournal("permission"))}
          onOpenPrivacy={() => void openLegalPage(PRIVACY_POLICY_URL)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
});
