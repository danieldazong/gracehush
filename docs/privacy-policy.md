<!--
Source of the page at gracehush.com/privacy. Written from how the app really works (AGENTS.md is the reference), not reviewed by a lawyer.
{{COMPANY_NAME}}, {{COMPANY_ADDRESS}}, {{SUPPORT_EMAIL}}, {{SITE}} and {{DATE}} are filled in by docs/site/build.cjs: the company's
details live in the git-ignored docs/site/facts.json, so they stay out of the public repository. Check each statement against the shipped
build before publishing, and again whenever a provider or an SDK is added (docs/legal-brief.md lists what to check).
-->

# Privacy Policy

**GraceHush** · Effective {{DATE}} · Last updated {{DATE}}

GraceHush is a private audio prayer journal. You speak or write what you are carrying, and GraceHush returns a Bible passage, a short spoken devotional and three gentle affirmations. You can also talk with Scholar, GraceHush’s AI Bible companion, about Scripture and your day: by typing, by speaking a message, or in a live voice talk. This policy explains what information GraceHush handles, why, who helps us do it, how long we keep it, and the choices you have.

**Who we are.** GraceHush is provided by {{COMPANY_NAME}}, {{COMPANY_ADDRESS}} (“GraceHush”, “we”, “us”). You can reach us about this policy at [{{SUPPORT_EMAIL}}](mailto:{{SUPPORT_EMAIL}}). GraceHush is made for adults in the United States.

## The short version

- Your prayers are yours. We use your recordings and words to make your reflections and run the features you use. We do not use them for advertising, and we do not sell your personal information.
- To make a reflection, to check a prayer you save, or to answer your messages to Scholar, your recording or text goes to Google’s AI services, and only after you say yes in the app. Google’s paid terms, which GraceHush uses, say Google does not use what you send to improve its products; it may keep it for a limited time to check for misuse. You can take your permission back at any time in Profile.
- In a live voice talk with Scholar, your voice goes to ElevenLabs, which turns it into text and speaks Scholar’s answers, and only after you say yes in the app. With that same yes, an answer you choose to hear with Listen is read by ElevenLabs in the voice you chose for Scholar. ElevenLabs keeps no recording of your voice, GraceHush deletes each talk’s record and each reading there soon after, and its use of what GraceHush sends to train its models is switched off. Google’s AI still writes the answers.
- Usage analytics are off unless you turn them on, and they never contain your words.
- You can export a copy of your journal or permanently delete your account in the app, at any time.
- GraceHush is not a crisis, medical or counseling service.

## 1. Information we handle

### 1.1 Information you give us

- **Your account.** You sign in with Apple, Google or a code we email you. Our sign-in provider, Clerk, receives your email address (which can be Apple’s private relay address), and your name and photo if Apple or Google share them. Our own database identifies you by an account ID and does not keep your email address.
- **Your prayers.** Voice recordings (up to five minutes each) and typed entries (up to 5,000 characters), exactly as you give them to us, including what you save as it is in New Entry, with the name you give one. We call these your entries.
- **Your conversations with Scholar.** The messages you type (up to 2,000 characters each) or speak (up to two minutes each) to Scholar.
- **Your live talks with Scholar.** What you say aloud to Scholar in a live voice talk, on a paid plan or in your free conversation.
- **Your notes.** Whether a prayer is active or answered, the date it was answered, and any gratitude note you add.
- **Your reading plans.** Which Bible reading plans you follow (the plan, the day you started it and when you finished it) and the readings you mark as read (which day of the plan and which reading). The plans themselves, the lists of passages for each day, are GraceHush’s material and hold nothing about you.
- **Your settings.** Your reminder times, your time zone, whether daily affirmations are on, and your ambient sound and volume.

### 1.2 Information we create for you

From each entry GraceHush creates: a transcript of a recording; an emotion label (such as anxious, weary or grateful); one Bible passage from the Berean Standard Bible and its text; a short devotional and its spoken audio; a closing prayer; three affirmations, each with a short Bible verse from the Berean Standard Bible and its reference; and, for prayers you track, a title, category and summary. An entry you save from the Today tab is also asked one question by Google’s AI, whether it is a prayer request, so that it can be placed on your prayer list; you can change that on the entry’s card.These are stored with your entry and are as private as the entry itself. A prayer you save in New Prayer gets only a transcript, when you speak it, and the check described in section 5: GraceHush makes no reflection from it unless you ask for one with Reflect on This, or unless that check finds signs that you may be in danger.

In Scholar, GraceHush creates a transcript of a spoken message, Scholar’s answers (with Bible passages from the Berean Standard Bible and, when you ask for one, a prayer), a short title for the conversation, a count of the messages you sent and the answers you listened to each day, and, on GraceHush Pro, how many of Scholar’s credits you have used and when they renew. Without Pro, it records which conversation was your one free conversation with Scholar and how many of its messages Scholar answered. When you choose Listen, an answer is read aloud, in the voice you chose for Scholar once you have allowed ElevenLabs, and in the voice of your devotionals otherwise: that audio is made when you ask for it and is not stored on our servers. In a live talk, what you say is turned into text and saved, with Scholar’s answers, as the messages of that conversation, just as spoken messages are. We also keep a record of each talk (when it started and ended, how long it lasted, how many turns it had, the voice you chose for Scholar, and whether the conversation needed extra care), with none of your words in it, which runs the monthly talk time.

When you choose to listen to a day’s readings in a reading plan, GraceHush has the passages read aloud (by the synthetic voice of your devotionals or, when we turn it on, a narrator’s recording from the Bible service) and keeps that audio on our servers. It is Scripture alone, the same file for everyone who listens to that passage: nothing in it, or in its name, is about you, and our servers keep no record of which passages you listened to.

### 1.3 Subscription information

Apple and Google handle payment; we never see your card number. Through RevenueCat we receive your account ID, your plan, whether you are in a free trial, and when your plan renews or ends.

### 1.4 Usage information, only if you choose

If you choose “Share usage data” (on your first visit to the Journal after you sign in, or later with the Share Usage Data switch in Profile), the app sends PostHog, our analytics provider, anonymous events from a fixed list: which of these screens you open (Journal, Scholar, Prayers, Bible, a Bible chapter, the three reading plan screens, Profile, New Entry, Now Playing and the plans screen, by name only, and never a conversation); that a reflection finished (whether it was spoken or written, whether its passage was confirmed, and whether it has audio) or could not be prepared; that you started a conversation with Scholar (from the Scholar tab, a suggested question or a reflection) and sent it a message (typed or spoken, and whether it was the first); that a live talk with Scholar started (with the voice you chose) and ended (how long it lasted, in rough bands, and why it ended); that a devotional started or reached its end, and at what speed; that you changed the ambient sound, saved an affirmation, opened an affirmation notification, saved an entry (whether it was spoken or written, which tab it came from, and whether it was placed on your prayer list), or tracked, answered or removed a prayer; that you started a reading plan (its order, its pace and whether you began today or at the plan’s beginning, never the day) and that you completed a day of one (nothing more: not which plan, not which day); that you started listening to a day’s readings (only whether a synthetic voice or a recorded narrator read them, never the plan, the day or the passage); that you deleted a reflection or asked for an export; that the plans screen opened; and whether a purchase or a restore went through. When you set up the app, it asks how you heard about GraceHush; your answer (one of the places on its list, or that you skipped the question) stays on your phone, and if you share usage data it is sent once and added to each later event. Each event carries a random ID made on your phone (a new one after you sign out), your plan type, the app version, the phone’s operating system and its version, and a session ID. We never send your words, prayers, recordings, gratitude notes, name, email or account ID, or anything that identifies a reflection or a conversation, and nothing is sent about an entry or a Scholar conversation that shows signs that you may be in danger. PostHog receives your phone’s network address with each request and discards it; location lookup is turned off. PostHog stores the events in the United States and keeps them for 12 months. If you do not choose to share, the app does not contact PostHog at all. You can turn sharing off at any time in Profile: whatever was still waiting on your phone is deleted, and nothing more is sent.

### 1.5 What stays on your device

A copy of your entries so you can use GraceHush offline, your sign-in token in your phone’s secure storage, and your preferences, including whether you have allowed Google’s AI and ElevenLabs, and the voice you chose for Scholar. Signing out removes the copy of your entries from the device. The words in that copy are encrypted on your phone, with a key that stays on your phone. A recording that is waiting to be sent is kept on your phone as an audio file until it has been sent, and the app does not encrypt that file itself. Your phone’s own backups (such as iCloud or a computer backup) may include the copy of your entries; the encryption key is not part of them, so a restored phone cannot read the encrypted words. Your conversations with Scholar are not kept on your phone: the app reads them from our servers when you open one. An answer you chose to hear stays on your phone as audio until you close that conversation, and the recording of a spoken message stays on your phone until it has been sent. Nothing of a live talk is kept on your phone. When you share your word for today as a picture, the app draws that picture on your phone and keeps it in its cache until you share another one or sign out; it is sent only to the app you choose in your phone’s share menu. The Bible chapters you read are kept on your phone, with the last one you read, so they open again offline; signing out removes them. The reading plans you follow are kept on your phone too (each plan’s list of passages, the plans you follow and the readings you marked as read), so they work offline; signing out removes them. When you listen to a day’s readings, their audio is kept on your phone for that day, so a passage is downloaded once; it goes when you listen to another day or sign out.

### 1.6 What we do not collect

We do not collect your location, your contacts or your phone’s advertising ID, and GraceHush has no advertising and no tracking across other companies’ apps or websites. Like any online service, our providers can see your phone’s network address when the app connects to them; we do not use it to work out where you are.

## 2. How we use information

- To create your reflections: transcribe your recording, name the emotion, choose a Bible passage, and write and speak your devotional and affirmations.
- To answer your messages to Scholar, to read an answer aloud when you ask, and to hold a live voice talk with Scholar when you start one.
- To keep your journal, prayers, reading plans and settings, and to sync them across your devices.
- To read a day’s Bible passages aloud when you ask to listen to them in a reading plan.
- To schedule your reminders (on your device) at the times you choose.
- To run your plan: the weekly free limit, your free conversation with Scholar, your free trial or subscription, Scholar’s credits, and restoring purchases.
- To keep GraceHush secure, prevent abuse, fix problems and answer your messages.
- To improve GraceHush, from anonymous usage events, only if you opted in.
- To meet legal obligations.

We do not use your entries to show you advertising or to build advertising profiles, and we do not use them to train AI models. Google’s paid terms say it does not use them to improve its products either.

## 3. Who helps us, and what they receive

| Provider | What it does for GraceHush | What it receives |
| --- | --- | --- |
| Clerk ([privacy policy](https://clerk.com/legal/privacy)) | Sign-in and account management | Your email address, your name and photo if shared, your sign-in method, and technical data (such as IP address and device type) needed to keep you signed in securely |
| Supabase ([privacy policy](https://supabase.com/privacy)) | Hosts our database and file storage in the United States | Your entries, recordings, conversations with Scholar, generated content, reading plans, settings, account ID and plan status |
| Google, Gemini API ([terms](https://ai.google.dev/gemini-api/terms), [privacy policy](https://policies.google.com/privacy)) | Transcribes recordings, checks entries, prayers and messages to Scholar for signs of danger, and writes your reflection and Scholar’s answers | Your recording or typed text, only after you give permission. For Scholar, also the earlier messages of that conversation and, when the conversation began from a reflection, that reflection’s words, passage, devotional and closing prayer |
| Google Cloud Text-to-Speech ([privacy policy](https://policies.google.com/privacy)) | Turns your devotional, a Scholar answer you choose to hear when ElevenLabs does not read it, and the Bible passages of a reading plan you choose to listen to, into spoken audio | The devotional text, the text of that answer, or the Bible passage (Scripture only, nothing about you). Google’s documentation says Cloud Text-to-Speech does not log the text or audio it handles |
| ElevenLabs ([terms](https://elevenlabs.io/terms-of-use), [privacy policy](https://elevenlabs.io/privacy-policy)) | In a live talk with Scholar, turns your voice into text and speaks Scholar’s answers, and, when you choose Listen, reads an answer aloud in the voice you chose for Scholar, in the United States | Your voice during a live talk, only after you give permission, and the words of Scholar’s answers, in a talk and when you choose Listen. It keeps no recording of your voice. Until GraceHush deletes them there, it holds the words that were said in a talk and a short summary its own AI writes, deleted soon after the talk ends, and each answer it read aloud, deleted soon after it is read. Its use of what GraceHush sends to train its models is switched off |
| HelloAO Bible API ([bible.helloao.org](https://bible.helloao.org/)) | Supplies Berean Standard Bible text, for your reflections and the chapters you read | Only the book and chapter asked for, nothing about you |
| RevenueCat ([privacy policy](https://www.revenuecat.com/privacy)) | Manages subscriptions | Your account ID and your purchase and plan status |
| Apple ([privacy policy](https://www.apple.com/legal/privacy/)) and Google ([privacy policy](https://policies.google.com/privacy)) | Sign in with Apple and Google, in-app purchases and subscriptions | What their own policies describe |
| PostHog, only if you opt in ([privacy policy](https://posthog.com/privacy)) | Anonymous usage analytics, stored in the United States | The anonymous events in section 1.4 |

These providers handle information only to provide their service to us, under their own terms. We also disclose information if the law requires it, or to protect people’s safety, rights or property, and in a sale or reorganization of the business, with the same protections for your information.

We do not sell your personal information, and we do not share it for advertising.

## 4. Your prayers are sensitive

What you pray can reveal your faith, and sometimes your health, your relationships or other private circumstances. We treat everything you say or write as sensitive. Before anything you say or write leaves your phone, the app asks for your explicit permission to send it to Google’s AI services, and before your first live talk with Scholar, or before you first choose a voice for Scholar, it asks again before anything goes to ElevenLabs. You can take either permission back in Profile at any time. We use your words to give you your reflection and to run the features you use, and we do not share them except with the providers in section 3 to do that.

We do not read entries as part of running GraceHush. A few people who run the service can technically reach our database; they open an entry only to fix a problem you report to us, and only with your permission, or when the law requires it.

## 5. If an entry shows you may be in danger

Every entry is checked, by our own rules and by Google’s AI as part of preparing your reflection, for signs that you may be in danger, that you are thinking about harming yourself, or that someone is harming you. When it finds them, GraceHush still prepares your reflection, written with extra care: it stays with what you are going through, it never repeats what you wrote about harm, and it encourages you to reach out to someone you trust. Under the devotional the app shows a help line that fits the situation: in the US, the 988 Suicide & Crisis Lifeline, the National Domestic Violence Hotline when someone may be harming you, or 911 first when there is danger right now; outside the US, your local emergency number and a link to a directory of help lines in your country. Buttons beside it open your phone’s dialer or messages app, or that directory. We save which of these lines was shown with the entry, as one word, so the same line shows when you open it again; no category, reason or phrase is stored. Such an entry is never counted toward the weekly free limit, and no analytics event is sent about it. You can delete it like any other entry. This check is automatic and imperfect. We do not read entries as you write them, we do not contact emergency services, family or anyone else on your behalf, and GraceHush is not a crisis service. If you are in danger, call your local emergency number. Tapping a button only opens that app or page; GraceHush sends nothing when you do.

**In Scholar.** Every message you send Scholar is checked the same way before any part of its answer is shown. When the check finds those signs, Scholar answers with the same extra care and shows the help line that fits under its answer; when harm may already be happening, it answers at once with the emergency number first. From then on, every answer in that conversation follows the same care and a help button stays at the top of it, its messages are answered on every plan and never use Scholar’s credits, and no analytics event is sent about it. When someone may be harming you, the answer also offers a link to delete the conversation. We keep daily counts of how many messages were checked and how many needed extra care, with no person, conversation or words in them, to see that the check works. In a live talk, everything you say goes through the same check before Scholar speaks a word of its answer. When it finds those signs, Scholar answers with the same care, the help line stays on your screen for the rest of the talk and is read aloud after the answer, and the talk is never cut short or counted toward your monthly talk time. [Scholar and hard moments]({{SITE}}/scholar-safety/) explains all of this in full.

## 6. Reminders on your lock screen

If you turn on reminders, your phone shows an affirmation in a notification: a short line written for you from your own prayers, and a Bible verse with its reference. It may appear on your lock screen, and anyone who can see your phone could read it. The line and the verse are written so that they never name a person, a place or what happened, but they are chosen for what you shared. You can turn reminders off in Profile, and your phone’s settings let you hide notification previews.

If you start a free trial with “Remind me before my trial ends” on, your phone shows one notification about two days before the trial ends, with the day it ends and the price your plan continues at. It is made on your phone from your plan’s details, and nothing about it is sent to us.

If you turn on “Remind me each day” for a reading plan, your phone shows one notification a day at the time you choose, with the day’s passages named by their place in the Bible (for example “Genesis 1–3”) and never the text itself. It is made on your phone from your plan, and nothing about it is sent to us. It may appear on your lock screen; your phone’s settings let you hide notification previews, and you can turn it off on the plan’s screen.

## 7. How long we keep information

We keep your entries and everything created from them until you delete them or delete your account. We keep your conversations with Scholar until you delete them, the reflection they began from, or your account. The recording of a spoken message to Scholar is deleted from our storage once its words have been read (one left by a message that did not finish is deleted later, at the latest with your account), and the audio of an answer read aloud is never stored on our servers. When ElevenLabs reads an answer aloud, GraceHush deletes that reading at ElevenLabs soon after. Scholar’s daily counts and credits are kept with your account. So is the record of your free conversation (which conversation it was and how many of its messages were answered, with none of your words), even after you delete that conversation, so that the free conversation is given only once. What is said in a live talk is kept as that conversation’s messages. GraceHush deletes each talk’s record at ElevenLabs soon after the talk ends, and our own record of each talk, with none of your words in it, is kept with your account to run the monthly talk time. When you delete a single reflection, its text, recording, devotional audio and affirmations are deleted from our systems at once. We keep one small record of a devotional you delete: a random identifier, your account and the time it was made, and nothing you wrote or heard. It exists only so that deleting a devotional does not give you a free one back in the same week. It is removed the next time you delete a reflection after it is more than 14 days old, and when you delete your account. We keep the reading plans you follow and the readings you mark as read until you stop the plan or delete your account. The spoken audio of a Bible passage is Scripture alone, shared by everyone who listens to it and tied to no account; we keep it on our servers so that a passage is read aloud only once.

After you delete your account we delete your information from our systems, and we delete your records at Clerk and RevenueCat. Our hosting provider keeps routine backups for a short, fixed period (days, not months), after which they are overwritten. Our service providers keep technical logs for a limited time under their own policies. Apple and Google keep their own purchase records.

The download link for an export works for one hour. The export file itself is kept in private storage until you export again or delete your account. Anonymous usage events are kept for 12 months.

## 8. Your choices and rights

In the app:

- **Export your journal.** Profile, Export Journal. You get a link, good for one hour, to a ZIP file with your entries, your prayers, your conversations with Scholar and your reading plans (with the readings you marked as read) as data and as readable text, plus your recordings and devotional audio. If it is too large, some audio is left out (your own recordings come first), and the README in the file lists what was left out. If you export again within ten minutes, you get the same file with a new link.
- **Delete a reflection.** In Prayers (the ⋯ on a prayer) or at the end of a reflection, Delete reflection… permanently deletes that reflection, its recording, its devotional audio, its affirmations and any conversation with Scholar about it. It asks first and needs an internet connection. Remove from Prayers only takes a prayer off your prayer list and keeps the reflection in your journal.
- **Delete a prayer.** In Prayers, the ⋯ on a prayer you saved that has no reflection, Delete prayer… permanently deletes that prayer and its recording. It asks first, and needs an internet connection once the prayer has reached our servers.
- **Delete a conversation.** In a conversation with Scholar, the ⋯ menu, Delete conversation…, permanently deletes it and Scholar’s answers. It asks first and needs an internet connection.
- **Stop a reading plan.** On the plan’s screen, Stop this plan, then Stop plan, removes that plan and the readings you marked as read in it: from your phone at once, and from our servers when your phone next connects.
- **Delete your account.** Profile, Delete Account. This permanently deletes your entries, recordings, devotionals, prayers and affirmations, your conversations with Scholar, the records of your live talks, your reading plans and the readings you marked as read, your exports, your settings, your subscription record at RevenueCat and your sign-in account. If you signed in with Apple, Apple asks you to confirm and GraceHush then asks Apple to end its access to your Apple sign-in; if that cannot happen, you can remove GraceHush yourself in your iPhone’s Settings, under your name, Sign-In & Security. If something stops it part way, what was deleted stays deleted and you can try again to finish. It does not cancel an App Store subscription: cancel that in your subscription settings first. If you are signed in on another device, sign out there first. You can also ask us to delete your account without the app at [{{SITE}}/delete-account/]({{SITE}}/delete-account/).
- **Turn things off.** Sharing your voice with ElevenLabs in Profile (Share Your Voice with ElevenLabs: the next live talk asks again before it starts, and Listen then reads answers in the voice of your devotionals), sharing with Google’s AI in Profile (GraceHush then cannot prepare new reflections or answer messages to Scholar, and a reflection or prayer still waiting on your phone stays there until you turn sharing back on or sign out), daily affirmations and reminders in Profile, usage sharing in Profile, and the microphone and notifications in your phone’s settings.
- **Sign out.** This removes the local copy of your entries from that device.

You can also write to us at [{{SUPPORT_EMAIL}}](mailto:{{SUPPORT_EMAIL}}) to ask what we hold about you, to correct it, or to ask us to delete it. We will answer within 30 days. To protect you, we may ask you to confirm that the account is yours.

## 9. Where information is processed

Our database and files are hosted in the United States, and our other providers may process information in the United States and other countries. GraceHush is made for people in the United States; if you use it from another country, your information is handled in the United States, whose data protection laws can differ from those where you live.

## 10. Security

We protect your information with encryption in transit, encryption of stored data by our hosting provider, access rules that let only your account read your entries, and private storage for your recordings and exports. No system is perfectly secure, and we cannot promise absolute security.

## 11. Children

GraceHush is for adults, 18 and older. We do not knowingly collect information from anyone younger. If you tell Scholar you are under 18, it answers with care and then closes for your account, and we record when it closed. If you think a child has used GraceHush, write to us and we will delete the information.

## 12. Changes to this policy

When we change this policy we will update the date above and, for a significant change, tell you in the app or by email before it takes effect.

## 13. Our website

The pages of this website set no cookies and use no analytics.

## 14. Contact us

{{COMPANY_NAME}}, {{COMPANY_ADDRESS}}. Email: [{{SUPPORT_EMAIL}}](mailto:{{SUPPORT_EMAIL}}).

---

## For residents of California and other US states

Some US states, including California, give residents rights over their personal information. We offer the choices in section 8 to everyone, wherever you live. In the last 12 months we collected the following categories of personal information, from you or created for you, and disclosed them only to the service providers in section 3 to provide GraceHush:

| Category | Examples | Why |
| --- | --- | --- |
| Identifiers | Account ID, email address (held by Clerk), name | Sign-in and your account |
| Audio and written content | Voice recordings, typed entries, messages to Scholar, what you say in a live talk, transcripts | Creating your reflections and Scholar’s answers |
| Sensitive personal information | Religious beliefs, and any health or other sensitive details in your prayers | Giving you the reflection you asked for; we do not use or disclose it for other purposes |
| Inferences | The emotion label for an entry | Showing you your reflection; not used for advertising |
| Commercial information | Plan and purchase status | Your plan and the free limit |
| Internet or app activity | Anonymous usage events, only if you opt in | Improving GraceHush |

We do not sell your personal information or share it for cross-context behavioral advertising, and we do not knowingly sell or share the information of anyone under 18. You can ask to know what we hold, to access it, to correct it and to delete it, and we will not treat you differently for using these rights. We use sensitive personal information, such as what you pray, only to give you the reflection you asked for. Use the app (section 8) or write to us; an authorized agent may write for you with your written permission.
