import { useNavigation } from "@react-navigation/native";

import { FinishCard } from "@/components/reading/FinishCard";
import { ReadingHeroCard } from "@/components/reading/ReadingHeroCard";
import { listenToDay, nextJourneys, useOpenJourney, useOpenPlan, useReadingPlans } from "@/hooks/useReadingPlans";
import type { MainTabScreenProps } from "@/navigation/types";
import { type PlansChip, useReadingStore } from "@/store/readingStore";

// Today's reading card (prompt 45), under the verse of the day (between the deck of words and the capture bar until 2026-12-28): the
// plan opened last, with "Continue your Bible reading" and the way to today's passages, and since 2026-12-18 the hero's play button
// beside it, which starts the day's readings aloud and opens the day. It says what the hero of My plans says in every state, and it is
// not drawn at all while the person follows no plan: Today stays the person's own words first. When the plan it follows is finished (prompt 49)
// the finish card takes its place until the person closes it; after that it follows the newest running plan, or is not drawn.
export function ReadingCard() {
  const navigation = useNavigation<MainTabScreenProps<"Journal">["navigation"]>();
  const plans = useReadingPlans();
  const openPlan = useOpenPlan(plans.journeys);
  // "Open your plan": the plan's own page, or its group's for a plan read with one (2026-12-31).
  const openJourney = useOpenJourney();
  const closeFinish = useReadingStore((state) => state.closeFinish);
  const setPlansChip = useReadingStore((state) => state.setPlansChip);
  function openPlans(chip: PlansChip) {
    setPlansChip(chip);
    navigation.navigate("Plans");
  }
  if (plans.todayPlan === null) return null;
  const lead = plans.todayPlan.view;
  if (plans.todayPlan.finish) {
    return (
      <FinishCard
        view={lead}
        variant="today"
        {...nextJourneys(lead, plans)}
        onAgain={() => openPlan(lead.plan.id)}
        onAnother={() => openPlans("find")}
        onEarlier={() => openPlans("completed")}
        onClose={() => closeFinish(lead.journey.id)}
        onOpenGroup={(groupId) => navigation.navigate("ReadingGroup", { groupId })}
      />
    );
  }
  return (
    <ReadingHeroCard
      view={lead}
      variant="today"
      onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId: lead.journey.id, day })}
      onOpenPlan={() => openJourney(lead.journey)}
      onRetry={() => plans.retryFile(lead.plan.id)}
      onListen={(day) => {
        listenToDay(lead, day);
        navigation.navigate("ReadingDay", { journeyId: lead.journey.id, day });
      }}
    />
  );
}
