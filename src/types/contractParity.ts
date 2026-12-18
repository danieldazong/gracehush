// Compile-time check that the app's copy of the process-entry contract is the Edge Function's copy.
//
// Both files say "keep in sync". This makes it a type error instead: if a request, a response, an error code or a model
// the function uses is changed on one side only, `npm run typecheck` fails here. It holds no runtime code, and nothing
// imports it.
import type * as Server from "../../supabase/functions/process-entry/contracts";
import type * as App from "./index";

// True only when A and B are the same type (not merely assignable one way).
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type Expect<T extends true> = T;

export type ContractParity = [
  Expect<Same<App.ProcessEntryRequest, Server.ProcessEntryRequest>>,
  // Prompt 42: what a request makes.
  Expect<Same<App.EntryKind, Server.EntryKind>>,
  // Prompt 44: where an entry of the person's own was saved from.
  Expect<Same<App.EntryOrigin, Server.EntryOrigin>>,
  Expect<Same<App.AudioMimeType, Server.AudioMimeType>>,
  Expect<Same<App.ProcessEntryErrorCode, Server.ProcessEntryErrorCode>>,
  Expect<Same<App.StoredErrorCode, Server.StoredErrorCode>>,
  Expect<Same<App.ProcessEntryError, Server.ProcessEntryError>>,
  Expect<Same<App.LimitUsage, Server.LimitUsage>>,
  Expect<Same<App.ProcessEntryLimitError, Server.ProcessEntryLimitError>>,
  Expect<Same<App.ProcessEntryResponse, Server.ProcessEntryResponse>>,
  Expect<Same<App.ConfirmScriptureRequest, Server.ConfirmScriptureRequest>>,
  Expect<Same<App.ConfirmScriptureResponse, Server.ConfirmScriptureResponse>>,
  Expect<Same<App.ConfirmScriptureErrorCode, Server.ConfirmScriptureErrorCode>>,
  Expect<Same<App.ConfirmScriptureError, Server.ConfirmScriptureError>>,
  Expect<Same<App.DeleteEntryRequest, Server.DeleteEntryRequest>>,
  Expect<Same<App.DeleteEntryResponse, Server.DeleteEntryResponse>>,
  Expect<Same<App.DeleteEntryErrorCode, Server.DeleteEntryErrorCode>>,
  Expect<Same<App.DeleteEntryError, Server.DeleteEntryError>>,
  Expect<Same<App.SubscriptionTier, Server.SubscriptionTier>>,
  Expect<Same<App.SyncSubscriptionResponse, Server.SyncSubscriptionResponse>>,
  Expect<Same<App.SyncSubscriptionErrorCode, Server.SyncSubscriptionErrorCode>>,
  Expect<Same<App.SyncSubscriptionError, Server.SyncSubscriptionError>>,
  Expect<Same<App.ExportDataResponse, Server.ExportDataResponse>>,
  Expect<Same<App.ExportDataErrorCode, Server.ExportDataErrorCode>>,
  Expect<Same<App.ExportDataError, Server.ExportDataError>>,
  Expect<Same<App.DeleteAccountRequest, Server.DeleteAccountRequest>>,
  Expect<Same<App.DeleteAccountResponse, Server.DeleteAccountResponse>>,
  Expect<Same<App.DeleteAccountErrorCode, Server.DeleteAccountErrorCode>>,
  Expect<Same<App.DeleteAccountError, Server.DeleteAccountError>>,
  Expect<Same<App.AddAffirmationRequest, Server.AddAffirmationRequest>>,
  Expect<Same<App.AddAffirmationResponse, Server.AddAffirmationResponse>>,
  Expect<Same<App.AddAffirmationErrorCode, Server.AddAffirmationErrorCode>>,
  Expect<Same<App.AddAffirmationError, Server.AddAffirmationError>>,
  Expect<Same<App.JournalEntry, Server.JournalEntry>>,
  Expect<Same<App.Affirmation, Server.Affirmation>>,
  Expect<Same<App.AffirmationVerse, Server.AffirmationVerse>>,
  Expect<Same<App.Prayer, Server.Prayer>>,
  Expect<Same<App.Scripture, Server.Scripture>>,
  Expect<Same<App.Devotional, Server.Devotional>>,
  Expect<Same<App.EmotionKey, Server.EmotionKey>>,
  Expect<Same<App.PrayerCategory, Server.PrayerCategory>>,
  Expect<Same<App.TimeSlot, Server.TimeSlot>>,
  Expect<Same<App.InputType, Server.InputType>>,
  Expect<Same<App.ProcessingStatus, Server.ProcessingStatus>>,
  Expect<Same<App.HelpKind, Server.HelpKind>>,
  // Scholar (step 38).
  Expect<Same<App.ScholarInput, Server.ScholarInput>>,
  Expect<Same<App.ScholarTurnRequest, Server.ScholarTurnRequest>>,
  Expect<Same<App.ScholarBlock, Server.ScholarBlock>>,
  Expect<Same<App.ScholarRole, Server.ScholarRole>>,
  Expect<Same<App.ScholarMessageStatus, Server.ScholarMessageStatus>>,
  Expect<Same<App.ScholarMessage, Server.ScholarMessage>>,
  Expect<Same<App.ScholarConversation, Server.ScholarConversation>>,
  Expect<Same<App.ScholarUsageKind, Server.ScholarUsageKind>>,
  Expect<Same<App.ScholarUsage, Server.ScholarUsage>>,
  Expect<Same<App.ScholarTurnResponse, Server.ScholarTurnResponse>>,
  Expect<Same<App.ScholarTurnErrorCode, Server.ScholarTurnErrorCode>>,
  Expect<Same<App.ScholarTurnError, Server.ScholarTurnError>>,
  Expect<Same<App.ScholarLimitError, Server.ScholarLimitError>>,
  Expect<Same<App.ScholarSpeakRequest, Server.ScholarSpeakRequest>>,
  Expect<Same<App.ScholarSpeakResponse, Server.ScholarSpeakResponse>>,
  Expect<Same<App.ScholarSpeakErrorCode, Server.ScholarSpeakErrorCode>>,
  Expect<Same<App.ScholarSpeakError, Server.ScholarSpeakError>>,
  // Live talk (step 39).
  Expect<Same<App.ScholarVoiceLimits, Server.ScholarVoiceLimits>>,
  Expect<Same<App.ScholarTalkHum, Server.ScholarTalkHum>>,
  Expect<Same<App.ScholarVoiceStartRequest, Server.ScholarVoiceStartRequest>>,
  Expect<Same<App.ScholarVoiceStartResponse, Server.ScholarVoiceStartResponse>>,
  Expect<Same<App.ScholarVoiceStartErrorCode, Server.ScholarVoiceStartErrorCode>>,
  Expect<Same<App.ScholarVoiceStartError, Server.ScholarVoiceStartError>>,
  Expect<Same<App.ScholarVoiceLimitError, Server.ScholarVoiceLimitError>>,
  Expect<Same<App.ScholarVoiceEndRequest, Server.ScholarVoiceEndRequest>>,
  Expect<Same<App.ScholarVoiceEndResponse, Server.ScholarVoiceEndResponse>>,
  Expect<Same<App.ScholarVoiceEndErrorCode, Server.ScholarVoiceEndErrorCode>>,
  Expect<Same<App.ScholarVoiceEndError, Server.ScholarVoiceEndError>>,
  // The Bible tab (prompt 43).
  Expect<Same<App.ReadBibleRequest, Server.ReadBibleRequest>>,
  Expect<Same<App.BibleBlock, Server.BibleBlock>>,
  Expect<Same<App.ReadBibleResponse, Server.ReadBibleResponse>>,
  Expect<Same<App.ReadBibleErrorCode, Server.ReadBibleErrorCode>>,
  Expect<Same<App.ReadBibleError, Server.ReadBibleError>>,
  // Reading plans (prompt 45).
  Expect<Same<App.ReadPlanRequest, Server.ReadPlanRequest>>,
  Expect<Same<App.PlanSlot, Server.PlanSlot>>,
  Expect<Same<App.PlanReading, Server.PlanReading>>,
  Expect<Same<App.PlanDay, Server.PlanDay>>,
  Expect<Same<App.ReadPlanResponse, Server.ReadPlanResponse>>,
  Expect<Same<App.ReadPlanErrorCode, Server.ReadPlanErrorCode>>,
  Expect<Same<App.ReadPlanError, Server.ReadPlanError>>,
  // Listening to the readings (prompt 46).
  Expect<Same<App.ReadBibleAudioRequest, Server.ReadBibleAudioRequest>>,
  Expect<Same<App.ReadBibleAudioResponse, Server.ReadBibleAudioResponse>>,
  Expect<Same<App.ReadBibleAudioErrorCode, Server.ReadBibleAudioErrorCode>>,
  Expect<Same<App.ReadBibleAudioError, Server.ReadBibleAudioError>>,
];
