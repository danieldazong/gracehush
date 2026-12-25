import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

// The three sizes: a post's writer (32), a row of people (40), and whose invitation it is (64).
const SIZES = {
  32: { circle: "size-8", initials: "font-fraunces-medium text-[13px] leading-[16px]" },
  40: { circle: "size-10", initials: "font-fraunces-medium text-[15px] leading-[18px]" },
  64: { circle: "size-16", initials: "font-fraunces-medium text-[24px] leading-[28px]" },
} as const;

// The first letters of the first two words of a name in groups ("Dana R." gives "DR").
function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
}

type MemberAvatarProps = {
  name: string;
  // The picture the server read from the member's account (img.clerk.com), or null: the initials show.
  pictureUrl: string | null;
  size: keyof typeof SIZES;
};

// A group member's or a friend's picture (prompt 47, Decision 6; prompt 55), in UserAvatar's look without the plan's tag: the
// picture from their account, or the initials of their name there on blush. The initials stay under the picture until it has loaded, so the circle is
// never empty, and a picture that cannot load leaves them. Decorative: the name is always beside it.
export function MemberAvatar({ name, pictureUrl, size }: MemberAvatarProps) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const { circle, initials } = SIZES[size];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={`${circle} items-center justify-center overflow-hidden rounded-full border border-petal bg-blush`}
    >
      {pictureUrl !== null && loaded === pictureUrl ? null : (
        <Text allowFontScaling={false} className={`${initials} text-plum-deep`}>
          {initialsOf(name)}
        </Text>
      )}
      {pictureUrl !== null ? (
        <Image
          source={{ uri: pictureUrl }}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={() => setLoaded(pictureUrl)}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
}
