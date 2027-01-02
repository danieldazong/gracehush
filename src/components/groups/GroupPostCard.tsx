import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import type { GroupThreadPost } from "@/types";
import { formatEntryTimestamp } from "@/utils/format";

const words = copy.groups;
const icons = {
  heart: { android: "favorite_border", ios: "heart" },
  hearted: { android: "favorite", ios: "heart.fill" },
  more: { android: "more_horiz", ios: "ellipsis" },
} satisfies Record<string, SymbolViewProps["name"]>;

// Who wrote a post, as the group's members list says: their name in groups and picture, and whether they have left (their posts
// stay, marked "Former member"). A writer the list does not hold shows as a former member.
export type PostWriter = { name: string; pictureUrl: string | null; former: boolean };

type GroupPostCardProps = {
  post: GroupThreadPost;
  // Its replies, oldest first (one level deep: a reply has no replies).
  replies: GroupThreadPost[];
  writerOf: (userId: string) => PostWriter;
  now: Date;
  onHeart: (post: GroupThreadPost) => void;
  onReply: (post: GroupThreadPost) => void;
  onMenu: (post: GroupThreadPost, writer: PostWriter) => void;
};

// One post of a day's Discussion (prompt 47): the writer's picture and name, the time, the words, the heart with its count,
// Reply and the post's menu; its replies are indented under it in a blush card, each with its heart and menu.
export function GroupPostCard({ post, replies, writerOf, now, onHeart, onReply, onMenu }: GroupPostCardProps) {
  return (
    <View className="card gap-3">
      <PostRow post={post} writer={writerOf(post.userId)} now={now} onHeart={onHeart} onReply={onReply} onMenu={onMenu} />
      {replies.length > 0 ? (
        <View className="ml-11 gap-4 rounded-card bg-blush p-3">
          {replies.map((reply) => (
            <PostRow
              key={reply.id}
              post={reply}
              writer={writerOf(reply.userId)}
              now={now}
              onHeart={onHeart}
              onReply={null}
              onMenu={onMenu}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

type PostRowProps = {
  post: GroupThreadPost;
  writer: PostWriter;
  now: Date;
  onHeart: (post: GroupThreadPost) => void;
  // Null on a reply: replies go one level deep.
  onReply: ((post: GroupThreadPost) => void) | null;
  onMenu: (post: GroupThreadPost, writer: PostWriter) => void;
};

function PostRow({ post, writer, now, onHeart, onReply, onMenu }: PostRowProps) {
  const colors = useColors();
  const time = formatEntryTimestamp(post.createdAt, now);
  // The name, the mark, the time and the words are read as one; the buttons follow.
  const spoken = [writer.name, writer.former ? words.group.former : null, time, post.body].filter(Boolean).join(", ");
  return (
    <View className="flex-row gap-3">
      <MemberAvatar name={writer.name} pictureUrl={writer.pictureUrl} size={32} />
      <View className="flex-1">
        <View className="flex-row items-start gap-1">
          <View className="flex-1 gap-0.5" accessible accessibilityLabel={spoken}>
            <View className="flex-row flex-wrap items-center gap-x-2">
              <Text className="text-label-lg text-ink">{writer.name}</Text>
              {writer.former ? <Text className="text-label-md text-mauve">{words.group.former}</Text> : null}
            </View>
            <Text className="text-label-md text-mauve">{time}</Text>
            <Text className="mt-1 text-body text-ink">{post.body}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.a11y.postMenu(writer.name)}
            onPress={() => onMenu(post, writer)}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="-mr-2 -mt-2 size-11 items-center justify-center">
              <Icon name={icons.more} size={20} color={colors.mauve} />
            </View>
          </Pressable>
        </View>
        <View className="-ml-2 mt-1 flex-row items-center">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.a11y.heart(post.hearts, post.hearted)}
            accessibilityHint={words.a11y.heartHint(post.hearted)}
            accessibilityState={{ selected: post.hearted }}
            onPress={() => onHeart(post)}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="min-h-11 min-w-11 flex-row items-center justify-center gap-1.5 px-2">
              <Icon
                name={post.hearted ? icons.hearted : icons.heart}
                size={18}
                color={post.hearted ? colors.rosewood : colors.mauve}
              />
              {post.hearts > 0 ? <Text className="text-label-md text-mauve">{post.hearts}</Text> : null}
            </View>
          </Pressable>
          {onReply !== null ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={words.a11y.reply(writer.name)}
              onPress={() => onReply(post)}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="min-h-11 justify-center px-2">
                <Text className="text-label-md text-plum">{words.group.reply}</Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
