-- Reading groups: the daily report check (prompt 47, Decision 13). GraceHush answers reports within a day.
--
-- Save the whole file in the Supabase SQL Editor as "Reading group reports" and run only the first query: it lists the open
-- reports, oldest first. Each action below is one statement: copy it on its own into a new query, replace its <...> with an id
-- from the first query's result, and run it. Never run the file as a whole. The ids are those of the person, group, post or
-- report in question; no id, name or address belongs in this file, which is committed.
--
-- A report's reason is the reporter's choice: unkind, inappropriate, spam or worried (worried about the person who wrote it).
-- A post three different members reported is already hidden (post_hidden_at is set); hiding it again changes nothing.

-- 1. The open reports, oldest first: the reported words (or the member, for a report about a person), the reported member's
--    name in that group and the group's name, with the ids each action needs.
select
  r.created_at                              as reported_at,
  r.reason,
  g.name                                    as group_name,
  m.display_name                            as reported_name,
  p.day                                     as post_day,
  p.body                                    as reported_words,
  p.hidden_at                               as post_hidden_at,
  (select count(distinct o.reporter_id)
     from public.reading_group_reports o
    where o.post_id = r.post_id)            as post_reporters,
  r.id                                      as report_id,
  r.group_id,
  r.post_id,
  coalesce(r.reported_user_id, p.user_id)   as reported_user_id
from public.reading_group_reports r
join public.reading_groups g on g.id = r.group_id
left join public.reading_group_posts p on p.id = r.post_id
left join public.reading_group_members m
  on m.group_id = r.group_id and m.user_id = coalesce(r.reported_user_id, p.user_id)
where r.resolved_at is null
order by r.created_at;

-- 2. Hide a post (post_id): nobody in the group sees it again; its writer is not told.
update public.reading_group_posts set hidden_at = now() where id = '<post id>' and hidden_at is null;

-- 3. Remove a member from one group (reported_user_id, group_id): they leave it, cannot join it again, and their journey goes on
--    alone. A leader who is removed hands the group to the member who joined next.
select public.leave_reading_group('<user id>', '<group id>', false, true);

-- 4. Close a group (group_id): the group, its members, posts, hearts and reports are deleted. Every member's journey goes on
--    alone.
delete from public.reading_groups where id = '<group id>';

-- 5. Bar a person from every group (reported_user_id): they are removed from each group they are in and can no longer create,
--    join or post.
select public.bar_from_reading_groups('<user id>');

-- 6. Mark a report answered (report_id), once it is dealt with. Run it for each report about the same post or person.
update public.reading_group_reports set resolved_at = now() where id = '<report id>' and resolved_at is null;
