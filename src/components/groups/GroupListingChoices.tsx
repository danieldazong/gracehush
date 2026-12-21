import type { SymbolViewProps } from "expo-symbols";
import { Text, View } from "react-native";

import { GroupTextField } from "@/components/groups/GroupTextField";
import { ChoiceCard, SymbolCircle } from "@/components/reading/ChoiceCard";
import { GROUP_DESCRIPTION_MAX_LENGTH } from "@/constants/app";
import { copy } from "@/constants/copy";
import type { DiscoverableJoinRule, GroupVisibility } from "@/types";

const words = copy.groups.create;
const icons = {
  private: { android: "lock", ios: "lock" },
  discoverable: { android: "search", ios: "magnifyingglass" },
  request: { android: "person_add", ios: "person.badge.plus" },
  anyone: { android: "groups", ios: "person.3" },
} satisfies Record<string, SymbolViewProps["name"]>;

export type ListingDraft = { visibility: GroupVisibility; joinRule: DiscoverableJoinRule; description: string };

type GroupListingChoicesProps = {
  value: ListingDraft;
  onChange: (value: ListingDraft) => void;
  // Create asks "Who can find your group?"; the leader's sheet has its own title in its place.
  withQuestion: boolean;
  // While a save is on its way nothing changes.
  editable: boolean;
};

// Who can find a group and who can join it (prompt 50, draft 06's cards, Decision 2): Private or Discoverable and, for
// Discoverable, "Request to join" or "Anyone can join" with the optional description that anyone who finds the group reads.
// Create a reading group and the leader's "Who can find this group" sheet show it; the server screens the description.
export function GroupListingChoices({ value, onChange, withQuestion, editable }: GroupListingChoicesProps) {
  const change = (next: Partial<ListingDraft>) => {
    if (editable) onChange({ ...value, ...next });
  };
  const discoverable = value.visibility === "discoverable";
  return (
    <View className="gap-4">
      <View className="gap-3">
        {withQuestion ? (
          <Text accessibilityRole="header" className="text-label-md text-ink">
            {words.findTitle}
          </Text>
        ) : null}
        <ChoiceCard
          picture={<SymbolCircle icon={icons.private} />}
          title={words.private}
          body={words.privateLine}
          chosen={!discoverable}
          disabledLine={null}
          onPress={() => change({ visibility: "private" })}
        />
        <ChoiceCard
          picture={<SymbolCircle icon={icons.discoverable} />}
          title={words.discoverable}
          body={words.discoverableLine}
          chosen={discoverable}
          disabledLine={null}
          onPress={() => change({ visibility: "discoverable" })}
        />
      </View>
      {discoverable ? (
        <>
          <View className="gap-3">
            <Text accessibilityRole="header" className="text-label-md text-ink">
              {words.joinTitle}
            </Text>
            <ChoiceCard
              picture={<SymbolCircle icon={icons.request} />}
              title={words.request}
              body={words.requestLine}
              chosen={value.joinRule === "request"}
              disabledLine={null}
              onPress={() => change({ joinRule: "request" })}
            />
            <ChoiceCard
              picture={<SymbolCircle icon={icons.anyone} />}
              title={words.anyone}
              body={words.anyoneLine}
              chosen={value.joinRule === "anyone"}
              disabledLine={null}
              onPress={() => change({ joinRule: "anyone" })}
            />
          </View>
          <View className="gap-1.5">
            <GroupTextField
              label={words.description}
              value={value.description}
              onChange={(description) => change({ description })}
              maxLength={GROUP_DESCRIPTION_MAX_LENGTH}
              editable={editable}
              multiline
            />
            <Text className="text-body-sm text-mauve">{words.descriptionLine}</Text>
          </View>
        </>
      ) : null}
    </View>
  );
}
