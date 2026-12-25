import { Text, View } from "react-native";

import { GroupHeavySheet } from "@/components/groups/GroupHeavySheet";
import { GroupTextField } from "@/components/groups/GroupTextField";
import { GROUP_DISPLAY_NAME_MAX_LENGTH, PRIVACY_POLICY_URL } from "@/constants/app";
import { copy } from "@/constants/copy";
import type { FriendName } from "@/hooks/useFriendName";
import { AiPermissionSheet } from "@/screens/journal/AiPermissionSheet";
import { openLegalPage } from "@/services/externalLinks";

const words = copy.friends.setup;

// The name friends see, and what friends see beside it (prompt 55): on the setup screen, and on an invitation's for someone who is
// not in Friends yet.
export function FriendNameField({ name }: { name: FriendName }) {
  return (
    <View className="gap-3">
      <GroupTextField
        label={words.label}
        value={name.value}
        onChange={name.setValue}
        maxLength={GROUP_DISPLAY_NAME_MAX_LENGTH}
        editable={!name.saving}
      />
      <Text className="text-body-sm text-mauve">{words.sharing}</Text>
    </View>
  );
}

// What a name can open over the screen it is typed on: the private sheet after a heavy one, and the AI permission before any is sent.
export function FriendNameSheets({ name }: { name: FriendName }) {
  return (
    <>
      <GroupHeavySheet helpKind={name.heavy} onKeep={name.keep} onClose={name.closeHeavy} line={copy.friends.heavy} />
      {name.asking ? (
        <AiPermissionSheet
          onAllow={name.allow}
          onNotNow={name.notNow}
          onOpenPrivacy={() => void openLegalPage(PRIVACY_POLICY_URL)}
        />
      ) : null}
    </>
  );
}
