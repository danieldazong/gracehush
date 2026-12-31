import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import { READING_PASSAGES_AT_ONCE } from "@/constants/app";
import { copy } from "@/constants/copy";
import { type CalendarPlan, planById, type ReadingPlanInfo, type ShortPlan } from "@/constants/readingPlans";
import { markBibleDay } from "@/data/bibleDaysRepository";
import { bibleTranslationToRead, readChapter } from "@/data/bibleRepository";
import { getDeviceTimezone } from "@/data/mappers";
import {
  completeReadingDay,
  loadPlanFile,
  readBookmarks,
  readJourneys,
  readTicks,
  refreshReading,
  setReadingRead,
  startReadingJourney,
  subscribeReading,
} from "@/data/readingRepository";
import type { RootStackScreenProps } from "@/navigation/types";
import { track } from "@/services/analytics";
import { planEventProps } from "@/services/analyticsPolicy";
import { haptics } from "@/services/haptics";
import { startReadings } from "@/services/readingPlayer";
import { selectGroupsOpen, useGroupStore } from "@/store/groupStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { useReadingStore } from "@/store/readingStore";
import type {
  BibleBlock,
  BibleTranslation,
  PlanBookmark,
  PlanDay,
  PlanReading,
  ReadingJourney,
  ReadingTick,
  ReadPlanResponse,
} from "@/types";
import { dateOfDay, dayOn, dayOneOf, dayTitle, parseIsoDate, type PlanDayState } from "@/utils/planCalendar";
import { planName, planOnLockScreen } from "@/utils/planName";
import { passageBlocks } from "@/utils/planPassage";
import {
  completedDays,
  percentRead,
  roomForWholeBible,
  runningLead,
  shortPlanDay,
  startablePlan,
  ticksByDay,
} from "@/utils/planProgress";
import { readingsWithTicks } from "@/utils/readingAudio";
import { calendarDayIn, type CalendarDay } from "@/utils/zonedTime";

// The reading plans' hooks (prompt 45). Everything shown comes from the phone (data/readingRepository.ts): the journeys and
// ticks are read when a screen takes focus, when the app returns to the front and whenever the repository says they changed; the
// server's rows are asked for on those moments too, at most once a minute, and laid under the phone's unsent changes. A plan's
// file is loaded once per plan and kept; while it cannot be had the plan shows as offline or unavailable, with a way to try again.

// Today on the phone's calendar.
export function todayCalendar(): CalendarDay {
  return calendarDayIn(new Date(), getDeviceTimezone());
}

// ---------------------------------------------------------------------------------------------------------------- plan files

export type PlanFileState =
  | { status: "loading" }
  | { status: "ready"; file: ReadPlanResponse }
  | { status: "offline" }
  | { status: "unavailable" };

const LOADING: PlanFileState = { status: "loading" };

// The files of the plans named, each loaded once (again on "Try again", and by itself when a plan that was offline can be asked
// for). A plan with no answer yet is loading. An answer for a plan no longer named is kept: it costs nothing and saves the next
// ask.
function usePlanFiles(planIds: readonly string[]): {
  files: ReadonlyMap<string, PlanFileState>;
  retry: (planId: string) => void;
} {
  const dbReady = useOfflineStore((state) => state.dbReady);
  const canSend = useOfflineStore(selectCanSend);
  // True while mounted: an answer that arrives after the component is gone is dropped.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [files, setFiles] = useState<Map<string, PlanFileState>>(() => new Map());
  const [attempts, setAttempts] = useState<Map<string, number>>(() => new Map());
  // What was asked, so one ask per plan and attempt, and one more when the connection returns to a plan that was offline.
  const asked = useRef(new Map<string, string>());
  const key = planIds.join(",");

  useEffect(() => {
    if (!dbReady) return;
    for (const planId of key === "" ? [] : key.split(",")) {
      const state = files.get(planId);
      const stamp = `${attempts.get(planId) ?? 0}:${state?.status === "offline" && canSend ? "online" : ""}`;
      if (asked.current.get(planId) === stamp) continue;
      asked.current.set(planId, stamp);
      void loadPlanFile(planId).then((result) => {
        if (!mounted.current) return;
        const next: PlanFileState = result.ok
          ? { status: "ready", file: result.data }
          : result.code === "NETWORK"
            ? { status: "offline" }
            : { status: "unavailable" };
        setFiles((shown) => new Map(shown).set(planId, next));
      });
    }
  }, [key, attempts, canSend, dbReady, files]);

  const retry = useCallback((planId: string) => {
    setFiles((shown) => {
      const state = shown.get(planId);
      if (state === undefined || state.status === "ready") return shown;
      const next = new Map(shown);
      next.delete(planId);
      return next;
    });
    setAttempts((shown) => new Map(shown).set(planId, (shown.get(planId) ?? 0) + 1));
  }, []);

  return { files, retry };
}

// One plan's file: the wizard's last step shows today's title and the first day's from it.
export function usePlanFile(planId: string | null): { state: PlanFileState; retry: () => void } {
  const ids = useMemo(() => (planId === null ? [] : [planId]), [planId]);
  const { files, retry } = usePlanFiles(ids);
  const state = planId === null ? LOADING : (files.get(planId) ?? LOADING);
  return { state, retry: useCallback(() => (planId === null ? undefined : retry(planId)), [planId, retry]) };
}

// ---------------------------------------------------------------------------------------------------------------- the plans

export type JourneyView = {
  journey: ReadingJourney;
  plan: ReadingPlanInfo;
  // "Traditional order · 1 year", or a short plan's title.
  name: string;
  file: ReadPlanResponse | null;
  fileStatus: PlanFileState["status"];
  // What today is on this plan's calendar. A short plan has none (prompt 54): its day for today is the one finished today, else
  // the first not fully read, and unknown until its file is here.
  today: PlanDayState | { kind: "unknown" };
  // A short plan whose day was finished today: the day that is ready next. Null for every other plan and moment.
  nextDay: number | null;
  // Today's day's title, when today has a reading and the file is here.
  todayTitle: string | null;
  // The days read, of all the plan's days (the lead, 2026-12-30): every complete day, also one read ahead of its date ("12 of
  // 365 days read"). `percent` is that share of the whole plan, for the bar and the number beside it: 0 before a day is read,
  // then never under 1, never 100 before every day is read, and full once the plan is finished.
  daysRead: number;
  percent: number;
  todayComplete: boolean;
  finished: boolean;
  // The day the plan was finished, on the phone's calendar (prompt 49): the finish card's and Completed's dates.
  finishedOn: CalendarDay | null;
  ticks: ReadingTick[];
};

type Loaded = { journeys: ReadingJourney[]; ticks: Map<string, ReadingTick[]>; bookmarks: PlanBookmark[] };

// One journey's view. Exported for the group facts (prompt 48: services/groupFacts.ts shares today's completion and the days
// read as the plan's page shows them).
export function viewOf(
  journey: ReadingJourney,
  ticks: ReadingTick[],
  fileState: PlanFileState | undefined,
  today: CalendarDay,
): JourneyView | null {
  const plan = planById(journey.planId);
  if (plan === null) return null;
  const file = fileState?.status === "ready" ? fileState.file : null;
  const complete = file === null ? new Set<number>() : completedDays(file, ticks);
  const { todayState, todayComplete, nextDay } =
    plan.kind === "short" ? shortStanding(file, ticks, today) : calendarStanding(plan, journey, today, complete);
  const todayDay = todayState.kind === "day" ? (file?.days[todayState.day - 1] ?? null) : null;
  const daysRead = Math.min(complete.size, plan.totalDays);
  const finished = journey.finishedAt !== null;
  return {
    journey,
    plan,
    name: planName(plan),
    file,
    fileStatus: fileState?.status ?? "loading",
    today: todayState,
    todayTitle: todayDay === null ? null : dayTitle(todayDay),
    daysRead,
    percent: finished ? 100 : percentRead(daysRead, plan.totalDays),
    todayComplete,
    nextDay,
    finished,
    finishedOn: journey.finishedAt === null ? null : calendarDayIn(new Date(journey.finishedAt), getDeviceTimezone()),
    ticks,
  };
}

type Standing = {
  todayState: JourneyView["today"];
  todayComplete: boolean;
  nextDay: number | null;
};

// Where a plan of the lead's stands today: its day, counted from its day 1 (its own start, or its group's).
function calendarStanding(
  plan: CalendarPlan,
  journey: ReadingJourney,
  today: CalendarDay,
  complete: ReadonlySet<number>,
): Standing {
  const startsOn = parseIsoDate(journey.startsOn);
  const todayState = dayOn(plan, startsOn, today, dayOneOf(journey));
  return { todayState, todayComplete: todayState.kind === "day" && complete.has(todayState.day), nextDay: null };
}

// Where a short plan stands (prompt 54, Decisions 2 and 3): its day waits for the person.
function shortStanding(file: ReadPlanResponse | null, ticks: ReadingTick[], today: CalendarDay): Standing {
  if (file === null) return { todayState: { kind: "unknown" }, todayComplete: false, nextDay: null };
  const { day, done, next } = shortPlanDay(file, ticks, today, getDeviceTimezone());
  return { todayState: { kind: "day", day }, todayComplete: done, nextDay: done ? next : null };
}

// The hero's state, from a plan's view: what the hero of My plans, Today's card and the plan screen's card say.
export type HeroState =
  | { kind: "reading"; day: number; title: string }
  // `next`: a short plan's day that is ready next ("Day 2 is ready when you are.").
  | { kind: "done"; day: number; next: number | null }
  | { kind: "notYet"; title: string }
  | { kind: "finished" }
  | { kind: "loading" }
  | { kind: "offline" }
  | { kind: "unavailable" };

export function heroStateOf(view: JourneyView): HeroState {
  if (view.finished) return { kind: "finished" };
  if (view.file === null) {
    if (view.fileStatus === "offline") return { kind: "offline" };
    return view.fileStatus === "unavailable" ? { kind: "unavailable" } : { kind: "loading" };
  }
  if (view.today.kind === "notYet" && view.plan.kind === "calendar") {
    const startsOn = parseIsoDate(view.journey.startsOn);
    const first = dayOn(view.plan, startsOn, startsOn, dayOneOf(view.journey));
    const day = view.file.days[(first.kind === "day" ? first.day : 1) - 1];
    return { kind: "notYet", title: day === undefined ? "" : dayTitle(day) };
  }
  // With its file here a plan's day is known; nothing else is left.
  if (view.today.kind !== "day") return { kind: "loading" };
  if (view.todayComplete) return { kind: "done", day: view.today.day, next: view.nextDay };
  return { kind: "reading", day: view.today.day, title: view.todayTitle ?? "" };
}

// Listening from a card (prompt 46; since 2026-12-18 the round play button of the hero of My plans, Today's card and a plan's
// today card): the day's readings not yet read, aloud from the first, through the reading player. The caller then opens the
// day's screen, where the player is. A day the plan's file does not have starts nothing.
export function listenToDay(view: JourneyView, day: number): void {
  const planDay = view.file?.days[day - 1];
  if (planDay === undefined) return;
  void startReadings({
    journeyId: view.journey.id,
    planId: view.plan.id,
    planName: planOnLockScreen(view.plan, day),
    day,
    finished: view.finished,
    readings: readingsWithTicks(planDay.readings, view.ticks, day),
  });
}

export type ReadingPlansState = {
  loading: boolean;
  // Every journey on this phone, the oldest first, finished ones included.
  journeys: JourneyView[];
  // The plan opened last while it is on this phone, finished or not (the hero of My plans); when none is, the newest running
  // plan, or none (prompt 49: never an old finished one).
  lead: JourneyView | null;
  // Today's reading card (prompt 49): the lead while it runs; its finish while it is finished and the card was not closed;
  // otherwise the newest running plan, or no card.
  todayPlan: { view: JourneyView; finish: boolean } | null;
  // Whether one more plan through the whole Bible may start (utils/planProgress.ts). A short plan always may.
  canStartWhole: boolean;
  // The plans saved for later, the newest first, by catalog id (prompt 54).
  saved: readonly string[];
  today: CalendarDay;
  setLead: (journeyId: string) => void;
  retryFile: (planId: string) => void;
};

// The person's plans, for the Plans tab, Today's card, the wizard and the plan screen.
export function useReadingPlans(): ReadingPlansState {
  const dbReady = useOfflineStore((state) => state.dbReady);
  const dbFailed = useOfflineStore((state) => state.dbFailed);
  const leadId = useReadingStore((state) => state.leadJourneyId);
  const setLead = useReadingStore((state) => state.setLead);
  const closedFinishes = useReadingStore((state) => state.closedFinishes);
  // True while mounted: an answer that arrives after the component is gone is dropped.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [today, setToday] = useState<CalendarDay>(todayCalendar);

  const load = useCallback(async () => {
    if (!dbReady) return;
    const [journeys, bookmarks] = await Promise.all([readJourneys(), readBookmarks()]);
    const ticks = new Map(
      await Promise.all(journeys.map(async (journey) => [journey.id, await readTicks(journey.id)] as const)),
    );
    if (!mounted.current) return;
    setLoaded({ journeys, ticks, bookmarks });
    setToday(todayCalendar());
  }, [dbReady]);

  // Whatever the repository says changed (a change made on this phone, a refresh from the server, a change the engine settled)
  // is read again.
  useEffect(() => subscribeReading(() => void load()), [load]);

  // In focus (the first time too, and again once the database opens): read, and ask the server (at most once a minute), now and
  // whenever the app returns to the front.
  useFocusEffect(
    useCallback(() => {
      void load();
      void refreshReading();
      const appState = AppState.addEventListener("change", (status) => {
        if (status === "active") {
          void load();
          void refreshReading();
        }
      });
      return () => appState.remove();
    }, [load]),
  );

  const planIds = useMemo(() => [...new Set((loaded?.journeys ?? []).map((journey) => journey.planId))], [loaded]);
  const { files, retry } = usePlanFiles(planIds);

  const journeys = useMemo(
    () =>
      (loaded?.journeys ?? [])
        .map((journey) => viewOf(journey, loaded?.ticks.get(journey.id) ?? [], files.get(journey.planId), today))
        .filter((view): view is JourneyView => view !== null),
    [loaded, files, today],
  );

  // The lead: the one the store names while it is here, finished or not; otherwise the newest running plan, or none (Decision 7).
  const lead = useMemo(() => {
    const named = journeys.find((view) => view.journey.id === leadId);
    if (named !== undefined) return named;
    const running = runningLead(journeys.map((view) => view.journey), leadId);
    return journeys.find((view) => view.journey.id === running?.id) ?? null;
  }, [journeys, leadId]);

  // Today's card: the lead while it runs, its finish until the card is closed, then the newest running plan (Decision 1).
  const todayPlan = useMemo(() => {
    if (lead !== null && !lead.finished) return { view: lead, finish: false };
    if (lead !== null && !closedFinishes.includes(lead.journey.id)) return { view: lead, finish: true };
    const running = runningLead(journeys.map((view) => view.journey), leadId);
    const view = journeys.find((item) => item.journey.id === running?.id);
    return view === undefined ? null : { view, finish: false };
  }, [lead, closedFinishes, journeys, leadId]);

  // The store follows only when the plan it names has left the phone. A plan started a moment ago is named before this list holds it
  // (every mounted screen reads its own), and must not lose the lead to an older one, so the phone is asked.
  useEffect(() => {
    if (loaded === null || lead === null || lead.journey.id === leadId) return;
    void readJourneys().then((kept) => {
      const named = useReadingStore.getState().leadJourneyId;
      if (mounted.current && named === leadId && !kept.some((journey) => journey.id === leadId)) setLead(lead.journey.id);
    });
  }, [loaded, lead, leadId, setLead]);

  const saved = useMemo(() => (loaded?.bookmarks ?? []).map((bookmark) => bookmark.planId), [loaded]);
  return {
    loading: loaded === null && !dbFailed,
    journeys,
    lead,
    todayPlan,
    canStartWhole: roomForWholeBible(journeys.map((view) => view.journey)),
    saved,
    today,
    setLead,
    retryFile: retry,
  };
}

// The finish card's first way on (prompt 49, Decision 4): the same plan again, while no journey of it runs and, for a plan through the
// whole Bible, while there is room for one more. Its second, "Choose another plan", is always there: a short plan always may start.
export function nextJourneys(
  view: Pick<JourneyView, "plan">,
  plans: { journeys: readonly Pick<JourneyView, "journey">[]; canStartWhole: boolean },
): { again: boolean } {
  const free = startablePlan(view.plan.id, plans.journeys.map((item) => item.journey)) !== null;
  return { again: free && (view.plan.kind === "short" || plans.canStartWhole) };
}

// Starting a short plan (prompt 54: it has no wizard, and begins today): its page does, and any of its days opened before it starts
// (2026-12-26). The plan leads from then on; the screens see its journey run and go on from there. A start that is refused says why.
export function useStartShortPlan(plan: ShortPlan | null): {
  start: () => void;
  starting: boolean;
  notice: string | null;
  closeNotice: () => void;
} {
  const setLead = useReadingStore((state) => state.setLead);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  async function start(): Promise<void> {
    if (plan === null || starting) return;
    setStarting(true);
    const result = await startReadingJourney(plan.id, todayCalendar());
    if (!result.ok) {
      setStarting(false);
      setNotice(result.message);
      return;
    }
    setLead(result.data.id);
    useReadingStore.getState().setPlansChip("mine");
    track("reading_plan_started", { ...planEventProps(plan), start: "today" });
  }
  return { start: () => void start(), starting, notice, closeNotice: () => setNotice(null) };
}

// What a short plan's card says under its title: "Day 3 of 7" while it runs and its day is known, else its days.
export function planCardLine(plan: ShortPlan, journeys: readonly JourneyView[]): string {
  const running = journeys.find((view) => view.plan.id === plan.id && !view.finished);
  return running?.today.kind === "day"
    ? copy.reading.numbers.dayOf(running.today.day, plan.totalDays)
    : copy.reading.find.days(plan.totalDays);
}

// Where a plan the person follows opens (2026-12-31, the lead). A running plan read with a group opens its group, on Today: the
// group's screen is that plan's page, and the plan has no other. Every other plan opens its own page: one read alone, a finished
// one, and any plan while reading groups are closed (nothing of groups shows then). My plans' card and rows, Home's card, the
// wizard's order and useOpenPlan open a plan with it. `from`: the page that asks, when it is a screen with its own navigation at
// hand; a card deeper down asks the navigator it stands in.
export function useOpenJourney(
  from?: Pick<RootStackScreenProps<"ReadingPlanFind">["navigation"], "navigate">,
): (journey: Pick<ReadingJourney, "id" | "groupId" | "finishedAt">) => void {
  const own = useNavigation<RootStackScreenProps<"ReadingPlanFind">["navigation"]>();
  const navigation = from ?? own;
  const groupsOpen = useGroupStore(selectGroupsOpen);
  return (journey) => {
    if (groupsOpen && journey.groupId !== null && journey.finishedAt === null) {
      navigation.navigate("ReadingGroup", { groupId: journey.groupId });
    } else navigation.navigate("ReadingPlan", { journeyId: journey.id });
  };
}

// Opens the right screen for any plan of the catalog (prompt 54): its own page while it runs (its group's, for a plan read with
// one), a short plan's page before it starts, and the wizard with the plan chosen for one of the fifteen. The shelf, Find and the
// finish cards open a plan with it.
export function useOpenPlan(journeys: readonly Pick<JourneyView, "journey">[]): (planId: string) => void {
  const navigation = useNavigation<RootStackScreenProps<"ReadingPlanFind">["navigation"]>();
  const openJourney = useOpenJourney();
  return (planId) => {
    const running = journeys.find((view) => view.journey.planId === planId && view.journey.finishedAt === null);
    if (running !== undefined) openJourney(running.journey);
    else if (planById(planId)?.kind === "short") navigation.navigate("ReadingPlanPreview", { planId });
    else navigation.navigate("ReadingPlanStart", { planId });
  };
}

// The finished journeys, the latest finish first (prompt 49, Decision 5): Completed's.
export function finishedViews<T extends Pick<JourneyView, "journey" | "finished">>(journeys: readonly T[]): T[] {
  return journeys
    .filter((view) => view.finished)
    .sort((a, b) => (b.journey.finishedAt ?? "").localeCompare(a.journey.finishedAt ?? ""));
}

// ---------------------------------------------------------------------------------------------------------------- one day

export type PassageState =
  | { status: "loading" }
  | { status: "ready"; bookName: string; chapters: number; blocks: BibleBlock[]; translation: BibleTranslation }
  | { status: "offline" }
  | { status: "unavailable" };

export type ReadingView = { position: number; reading: PlanReading; read: boolean; passage: PassageState };

export type ReadingDayView = {
  // Null while the plan is not started: the day is read and heard, and nothing is ticked.
  journey: ReadingJourney | null;
  plan: ReadingPlanInfo;
  name: string;
  planDay: PlanDay;
  title: string;
  // The calendar date this day falls on for the journey; a short plan's day has none.
  date: CalendarDay | null;
  readings: ReadingView[];
  // The translation the passages are shown in (prompt 43b): the one the first passage came in, else the one they are asked in.
  translation: BibleTranslation;
  complete: boolean;
  finished: boolean;
  daysRead: number;
  percent: number;
};

export type ReadingDayState =
  | { status: "loading" }
  // The journey is gone from this phone, or the plan has no such day.
  | { status: "missing" }
  | { status: "offline"; retry: () => void }
  | { status: "unavailable"; retry: () => void }
  | {
      status: "ready";
      view: ReadingDayView;
      // The journey of a plan that was not started when its day was opened and runs now, started here or on another phone.
      startedAs: string | null;
      setRead: (position: number, read: boolean) => void;
      completeDay: () => void;
      retryPassage: (position: number) => void;
    };

type Wanted = { reading: PlanReading; position: number; stamp: string };
const NO_TICKS: ReadonlySet<number> = new Set();

// One day of a plan: its readings with their passages (loaded a few at a time, the first ones first) and their ticks. A tick
// shows at once and is saved on the phone; the day is complete when every reading is ticked, and "Mark as complete" ticks the
// rest. A changed tick is one selection haptic; a day that becomes complete here is one `reading_day_completed` event, with
// nothing about the plan or the day, and a plan finished by it one `reading_plan_finished` after it, with the plan's order and
// pace alone (prompt 49), or that it was a short one and never which (prompt 54). A reading marked as read and a day marked complete
// make this a day with the Bible (prompt 59); a tick taken back does nothing to it.
//
// Since 2026-12-26 a short plan's days open before it starts: `planId` names the plan and there is no journey, so there is nothing to
// tick, and the readings and their sound are all there. The plan's own file stays with the day once its journey runs, so nothing on
// the page loads again.
//
// The passages are read in `translation` (the person's; since 2026-12-28 it can be changed on the page): a new one asks for each again, and
// the words on the page stay until its own come.
export function useReadingDay(
  journeyId: string | null,
  day: number,
  planId: string | null,
  translation: BibleTranslation,
): ReadingDayState {
  const plans = useReadingPlans();
  const view = plans.journeys.find((item) => item.journey.id === journeyId) ?? null;
  const { state: ownFile, retry: retryOwnFile } = usePlanFile(planId);
  const named = planId === null ? null : planById(planId);
  const sample = journeyId === null && named?.kind === "short" ? named : null;
  const file = view?.file ?? (ownFile.status === "ready" ? ownFile.file : null);
  const planDay = file?.days[day - 1] ?? null;
  const canSend = useOfflineStore(selectCanSend);
  // True while mounted: an answer that arrives after the component is gone is dropped.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [passages, setPassages] = useState<Map<number, PassageState>>(() => new Map());
  const [attempts, setAttempts] = useState<Map<number, number>>(() => new Map());
  // This day's ticks as the phone holds them, read here so a change made here can be let go the moment the phone has it.
  const [ticked, setTicked] = useState<ReadonlySet<number> | null>(null);
  // The ticks the person changed here, laid over the phone's until the phone agrees.
  const [local, setLocal] = useState<Map<number, boolean>>(() => new Map());

  const reloadTicks = useCallback(async () => {
    if (journeyId === null) return;
    const ticks = await readTicks(journeyId);
    if (mounted.current) setTicked(ticksByDay(ticks).get(day) ?? NO_TICKS);
  }, [journeyId, day]);
  useEffect(() => subscribeReading(() => void reloadTicks()), [reloadTicks]);
  useFocusEffect(
    useCallback(() => {
      void reloadTicks();
    }, [reloadTicks]),
  );

  // The passages, READING_PASSAGES_AT_ONCE at a time, in the day's order; a passage with no answer yet is loading. One that
  // failed is asked again on "Try again" and, when it was offline, by itself when the connection returns. An ask is never
  // cancelled: its answer is kept by position.
  const asked = useRef(new Map<number, string>());
  useEffect(() => {
    if (planDay === null) return;
    const wanted: Wanted[] = [];
    planDay.readings.forEach((reading, position) => {
      const state = passages.get(position);
      const stamp = `${translation}:${attempts.get(position) ?? 0}:${state?.status === "offline" && canSend ? "online" : ""}`;
      if (asked.current.get(position) === stamp) return;
      asked.current.set(position, stamp);
      wanted.push({ reading, position, stamp });
    });
    if (wanted.length === 0) return;
    const queue = [...wanted];
    const work = async (): Promise<void> => {
      const item = queue.shift();
      if (item === undefined) return;
      const result = await readChapter(item.reading.book, item.reading.chapter, translation);
      if (!mounted.current) return;
      // Asked again since, in another translation say: this answer is no longer wanted.
      if (asked.current.get(item.position) !== item.stamp) return work();
      const state: PassageState = result.ok
        ? {
            status: "ready",
            bookName: result.data.bookName,
            chapters: result.data.chapters,
            blocks: passageBlocks(result.data.blocks, item.reading),
            translation: result.data.translation,
          }
        : result.code === "NETWORK"
          ? { status: "offline" }
          : { status: "unavailable" };
      setPassages((shown) => new Map(shown).set(item.position, state));
      await work();
    };
    for (let lane = 0; lane < READING_PASSAGES_AT_ONCE; lane += 1) void work();
  }, [planDay, attempts, canSend, passages, translation]);

  const retryPassage = useCallback((position: number) => {
    setPassages((shown) => {
      if (!shown.has(position)) return shown;
      const next = new Map(shown);
      next.delete(position);
      return next;
    });
    setAttempts((shown) => new Map(shown).set(position, (shown.get(position) ?? 0) + 1));
  }, []);

  // Until this day's ticks are read here, the plans' ticks stand in.
  const phoneTicks = useMemo(
    () => ticked ?? (view === null ? NO_TICKS : (ticksByDay(view.ticks).get(day) ?? NO_TICKS)),
    [ticked, view, day],
  );
  const isRead = useCallback((position: number) => local.get(position) ?? phoneTicks.has(position), [local, phoneTicks]);

  const completeWith = useCallback(
    (reads: (position: number) => boolean) =>
      planDay !== null && planDay.readings.length > 0 && planDay.readings.every((_, position) => reads(position)),
    [planDay],
  );

  // A change: shown at once, written to the phone, and let go once the phone's ticks have been read again with it. A write that
  // finished the plan is counted once, after the day's event, which was sent when the change was made.
  const plan = view?.plan ?? null;
  const change = useCallback(
    (positions: readonly number[], read: boolean, write: () => Promise<boolean>) => {
      setLocal((shown) => {
        const next = new Map(shown);
        for (const position of positions) next.set(position, read);
        return next;
      });
      void write()
        .then((finishedPlan) => {
          if (finishedPlan && plan !== null) track("reading_plan_finished", planEventProps(plan));
          return reloadTicks();
        })
        .then(() => {
          if (!mounted.current) return;
          setLocal((shown) => {
            const next = new Map(shown);
            for (const position of positions) next.delete(position);
            return next;
          });
        });
    },
    [reloadTicks, plan],
  );

  const setRead = useCallback(
    (position: number, read: boolean) => {
      if (journeyId === null || view === null || view.finished || planDay === null || isRead(position) === read) return;
      const wasComplete = completeWith(isRead);
      haptics.selection();
      change([position], read, () => setReadingRead(journeyId, day, position, read));
      if (read) void markBibleDay();
      if (!wasComplete && completeWith((other) => (other === position ? read : isRead(other)))) {
        track("reading_day_completed", {});
      }
    },
    [view, planDay, isRead, completeWith, change, journeyId, day],
  );

  const completeDay = useCallback(() => {
    if (journeyId === null || view === null || view.finished || planDay === null || completeWith(isRead)) return;
    const positions = planDay.readings.map((_, position) => position);
    haptics.selection();
    change(positions, true, () => completeReadingDay(journeyId, day, positions));
    void markBibleDay();
    track("reading_day_completed", {});
  }, [view, planDay, completeWith, isRead, change, journeyId, day]);

  const dayPlan = view?.plan ?? sample;
  if (dayPlan === null) return journeyId !== null && plans.loading ? { status: "loading" } : { status: "missing" };
  if (file === null) {
    const status = view === null ? ownFile.status : view.fileStatus;
    const retry = view === null ? retryOwnFile : () => plans.retryFile(dayPlan.id);
    return status === "offline" || status === "unavailable" ? { status, retry } : { status: "loading" };
  }
  if (planDay === null) return { status: "missing" };
  const readings: ReadingView[] = planDay.readings.map((reading, position) => ({
    position,
    reading,
    read: isRead(position),
    passage: passages.get(position) ?? LOADING_PASSAGE,
  }));
  const shownIn = readings.map((item) => item.passage).find((passage) => passage.status === "ready");
  return {
    status: "ready",
    startedAs: sample === null ? null : (plans.journeys.find((item) => item.plan.id === sample.id && !item.finished)?.journey.id ?? null),
    view: {
      journey: view?.journey ?? null,
      plan: dayPlan,
      name: planName(dayPlan),
      planDay,
      title: dayTitle(planDay),
      date:
        view === null || view.plan.kind === "short"
          ? null
          : dateOfDay(view.plan, parseIsoDate(view.journey.startsOn), plans.today, day, dayOneOf(view.journey)),
      readings,
      translation: shownIn?.status === "ready" ? shownIn.translation : bibleTranslationToRead(),
      complete: completeWith(isRead),
      finished: view?.finished ?? false,
      daysRead: view?.daysRead ?? 0,
      percent: view?.percent ?? 0,
    },
    setRead,
    completeDay,
    retryPassage,
  };
}

const LOADING_PASSAGE: PassageState = { status: "loading" };
