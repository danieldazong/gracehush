import { copy } from "@/constants/copy";
import type { PrayerMenuItem } from "@/utils/prayerMenu";

const words = copy.groups;

// Every choice of a reading group's menus (prompt 47): the group's own, a post's and a member's. The group's screen and, since
// 2026-12-31, its Members page each list the rows they offer from these (PrayerMenuSheet draws them).
export type GroupMenuAction =
  // 2026-12-31 (the lead): the group's members, a page of their own, and stopping the plan the group reads, which leaves the group.
  | "members"
  | "stopPlan"
  // 2026-12-31 (the lead): the plans' daily reminder, which stood on the group's Today.
  | "reminder"
  | "invite"
  | "sharing"
  | "changeName"
  | "leave"
  | "rename"
  | "newCode"
  | "handOver"
  | "deleteGroup"
  | "report"
  | "block"
  | "delete"
  | "remove"
  // Prompt 50, while groups anyone can find are open: the leader's listing, and a report of the group itself.
  | "listing"
  | "reportGroup"
  // Prompt 50c: the leader's switch for reading posts before the group does.
  | "approvalOn"
  | "approvalOff";

export const GROUP_MENU: Record<GroupMenuAction, PrayerMenuItem<GroupMenuAction>> = {
  members: {
    action: "members",
    label: words.group.members,
    icon: { android: "group", ios: "person.2" },
    destructive: false,
  },
  stopPlan: {
    action: "stopPlan",
    label: copy.reading.plan.stop,
    icon: { android: "stop_circle", ios: "stop.circle" },
    destructive: true,
  },
  invite: {
    action: "invite",
    label: words.group.invite,
    icon: { android: "person_add", ios: "person.badge.plus" },
    destructive: false,
  },
  sharing: {
    action: "sharing",
    label: words.sharing.title,
    icon: { android: "tune", ios: "slider.horizontal.3" },
    destructive: false,
  },
  reminder: {
    action: "reminder",
    label: copy.reading.wizard.remind,
    icon: { android: "notifications", ios: "bell" },
    destructive: false,
  },
  changeName: {
    action: "changeName",
    label: words.group.changeName,
    icon: { android: "badge", ios: "person.text.rectangle" },
    destructive: false,
  },
  leave: {
    action: "leave",
    label: words.group.leave,
    icon: { android: "logout", ios: "rectangle.portrait.and.arrow.right" },
    destructive: false,
  },
  rename: { action: "rename", label: words.group.rename, icon: { android: "edit", ios: "pencil" }, destructive: false },
  newCode: {
    action: "newCode",
    label: words.group.newCode,
    icon: { android: "refresh", ios: "arrow.clockwise" },
    destructive: false,
  },
  handOver: {
    action: "handOver",
    label: words.group.handOver,
    icon: { android: "swap_horiz", ios: "arrow.left.arrow.right" },
    destructive: false,
  },
  deleteGroup: {
    action: "deleteGroup",
    label: words.group.deleteGroup,
    icon: { android: "delete", ios: "trash" },
    destructive: true,
  },
  report: { action: "report", label: words.group.report, icon: { android: "flag", ios: "flag" }, destructive: false },
  block: { action: "block", label: words.group.block, icon: { android: "block", ios: "hand.raised" }, destructive: false },
  delete: { action: "delete", label: words.group.delete, icon: { android: "delete", ios: "trash" }, destructive: true },
  remove: {
    action: "remove",
    label: words.group.remove,
    icon: { android: "remove_circle", ios: "minus.circle" },
    destructive: true,
  },
  listing: {
    action: "listing",
    label: words.listing.title,
    icon: { android: "search", ios: "magnifyingglass" },
    destructive: false,
  },
  reportGroup: {
    action: "reportGroup",
    label: words.find.reportGroup,
    icon: { android: "flag", ios: "flag" },
    destructive: false,
  },
  approvalOn: {
    action: "approvalOn",
    label: words.approval.turnOn,
    icon: { android: "approval", ios: "checkmark.bubble" },
    destructive: false,
  },
  approvalOff: {
    action: "approvalOff",
    label: words.approval.turnOff,
    icon: { android: "approval", ios: "checkmark.bubble" },
    destructive: false,
  },
};
