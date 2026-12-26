import type { SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { View } from "react-native";

import { BibleRow } from "@/components/bible/BibleRow";
import { YearSheet } from "@/components/bible/YearSheet";
import { copy } from "@/constants/copy";
import { useBibleYear } from "@/hooks/useBibleYear";
import type { PlanRead } from "@/utils/bibleYear";

const words = copy.bible.year;
const leaf = { android: "eco", ios: "leaf" } satisfies SymbolViewProps["name"];

// "41 days with the Bible this year" (prompt 59), the last thing on the Bible home, there from the person's seventh day of the year. For a
// week after a milestone the same row is blush and says one kind line: nothing opens, moves or has to be closed. In January a
// testament's line can stand alone, before there is a number. With neither there is no row.
export function YearRow({ plans }: { plans: readonly PlanRead[] }) {
  const { count, fresh, milestones } = useBibleYear(plans);
  const [open, setOpen] = useState(false);
  const kind = fresh === null ? null : fresh.kind === "days" ? words.days : words.testament[fresh.kind];
  const label = count === null ? kind : words.count(count);
  if (label === null) return null;
  return (
    <View>
      <BibleRow
        icon={leaf}
        label={label}
        line={count === null || kind === null ? undefined : kind}
        hint={words.hint}
        tone={kind === null ? "white" : "blush"}
        onPress={() => setOpen(true)}
      />
      <YearSheet visible={open} count={count} milestones={milestones} onClose={() => setOpen(false)} />
    </View>
  );
}
