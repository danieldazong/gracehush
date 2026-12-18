-- Prompt 46 (release 1.4): the spoken readings of the reading plans.
--
-- read-bible-audio reads one part of a plan's reading aloud once (Google Cloud Text-to-Speech in the devotional's voice, or a
-- narrator's recording from the Free Use Bible API while the owner's switch is on) and keeps the file here, so the next
-- person who listens to the same part hears the same file and nothing is read twice:
--   google/{BOOK}/{chapter}/{whole | first-last}/{part}-{key}.wav   the voice, one file per part
--   recorded/{narrator}/{BOOK}/{chapter}.mp3                         a recording, one file per chapter
-- The bucket is private and has no storage policy: only the server (the service role) writes and reads it, and the app is
-- handed a signed link good for five minutes. A chapter's recording is the largest file; the limit is 25 MB (26,214,400
-- bytes), and only WAV (the voice's) and MP3 (a recording's) are accepted. Nothing in the bucket is anyone's: a file is the
-- same for everyone, and no path names a person, a plan or a day.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bible-audio', 'bible-audio', false, 26214400, array['audio/wav', 'audio/mpeg'])
on conflict (id) do update
  set name = excluded.name,
      public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

notify pgrst, 'reload schema';
