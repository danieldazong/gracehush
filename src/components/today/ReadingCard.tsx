import { useNavigation } from "@react-navigation/native";

import { ReadingHeroCard } from "@/components/reading/ReadingHeroCard";
import { useReadingPlans } from "@/hooks/useReadingPlans";
import type { MainTabScreenProps } from "@/navigation/types";

// Today's reading card (prompt 45), between the deck of words and the capture bar: the plan opened last, with "Continue your
// Bible reading" and the way to today's passages. It says what the Bible tab's hero says in every state, and it is not drawn at
// all while the person follows no plan: Today stays the person's own words first.
export function ReadingCard() {
  const navigation = useNavigation<MainTabScreenProps<"Journal">["navigation"]>();
  const { lead, retryFile } = useReadingPlans();
  if (lead === null) return null;
  return (
    <ReadingHeroCard
      view={lead}
      variant="today"
      onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId: lead.journey.id, day })}
      onOpenPlan={() => navigation.navigate("ReadingPlan", { journeyId: lead.journey.id })}
      onStartAnother={() => navigation.navigate("ReadingPlanStart")}
      onRetry={() => retryFile(lead.plan.id)}
    />
  );
}
