-- Reading groups and friends: the appeals tool (prompt 47, Decision 13; prompt 50; prompt 50b, 2026-12-20; prompts 55 and 56). Since
-- prompt 50b the database
-- answers every report the moment it arrives (report_in_group: a post two week-old reporters named is hidden from everyone, a
-- member two reporters named is removed, a leader is struck, a group three reporters named is delisted for good, and the
-- person concerned gets a strike: the first stamps them, a second in another group bars them when two of its reporters
-- reported nothing in the first). No report waits for a person.
-- Friends are answered the same way (report_friend and report_prayer_request, 11 to 13 below): two week-old accounts close a person's
-- way to new friends, and two others bar them from Friends and from every group; a prayer request two of them report is also taken
-- away from everyone.
-- This file is for the one case that still needs one: someone writes to support@nouvrix.com to ask that an action be undone,
-- or a legal demand asks for more than the rules did.
--
-- Save the whole file in the Supabase SQL Editor as "Reading group reports" and run only the first query: it lists the actions
-- of the last 30 days, newest first. Each action below is one statement: copy it on its own into a new query, replace its <...>
-- with an id from the first query's result, and run it. Never run the file as a whole. The ids are those of the person, group,
-- post or report in question; no id, name or address belongs in this file, which is committed.
--
-- A report is about a post, a member, or a group itself: its name or its description. Its reason is the reporter's choice:
-- unkind, inappropriate, spam or worried (worried about a person, never about a group, and never counted). Its resolution is
-- what the database did: noted (nothing more), post_removed, member_removed, leader_struck or group_delisted. Undoing an action
-- (2 to 5) marks the reports behind it overturned: they stay on record and count no more, so the same reports cannot bring the
-- action back. The strike that came with the action is lifted on its own (6). supabase/tests/run-in-pglite.mjs runs every
-- statement here on a test database.

-- 1. The automatic actions of the last 30 days, newest first: what each report was about (post, member or group), the
--    group's name, the reported words (for a post), the person concerned (the post's writer, the member, or the group's
--    leader) and their name in that group, their strike and bar, whether the action was undone, with the ids each statement
--    below needs.
select
  r.resolved_at                                         as acted_at,
  r.resolution,
  r.overturned_at                                       as undone_at,
  r.reason,
  case when r.post_id is not null then 'post'
       when r.reported_user_id is not null then 'member'
       else 'group' end                                 as about,
  g.name                                                as group_name,
  m.display_name                                        as reported_name,
  p.day                                                 as post_day,
  p.body                                                as reported_words,
  u.groups_upheld_at                                    as struck_at,
  u.groups_barred_at                                    as barred_at,
  r.id                                                  as report_id,
  r.group_id,
  r.post_id,
  coalesce(r.reported_user_id, p.user_id, g.leader_id)  as reported_user_id
from public.reading_group_reports r
join public.reading_groups g on g.id = r.group_id
left join public.reading_group_posts p on p.id = r.post_id
left join public.reading_group_members m
  on m.group_id = r.group_id and m.user_id = coalesce(r.reported_user_id, p.user_id, g.leader_id)
left join public.users_profile u on u.id = coalesce(r.reported_user_id, p.user_id, g.leader_id)
where r.resolution <> 'noted' and r.resolved_at > now() - interval '30 days'
order by r.resolved_at desc;

-- 2. Show a hidden post again (post_id): everyone in the group sees it, except those who reported it (their own view). The
--    reports that hid it count no more; it is hidden again only when two other people report it. Its writer's strike: 6.
with shown as (
  update public.reading_group_posts set hidden_at = null where id = '<post id>' returning id)
update public.reading_group_reports set overturned_at = now()
 where post_id in (select id from shown) and overturned_at is null;

-- 3. Let a removed member back (reported_user_id, group_id): they may rejoin the group by its invitation or by finding it
--    (their journey went on alone). The reports about them in that group count no more. Their strike: 6.
with back as (
  update public.reading_group_members set removed_at = null
   where group_id = '<group id>' and user_id = '<user id>' and removed_at is not null
  returning group_id, user_id)
update public.reading_group_reports r set overturned_at = now()
  from back
 where r.group_id = back.group_id and r.reported_user_id = back.user_id and r.overturned_at is null;

-- 4. Clear the reports about a leader (reported_user_id, group_id), after a leader_struck action proved wrong: they count no
--    more. The leader's strike: 6.
update public.reading_group_reports set overturned_at = now()
 where group_id = '<group id>' and reported_user_id = '<user id>' and overturned_at is null;

-- 5. Let a delisted group be found again (group_id): its leader chooses the listing again in the app (the group stays private
--    until then). The reports that delisted it count no more. The leader's strike: 6.
with found_again as (
  update public.reading_groups set delisted_at = null where id = '<group id>' returning id)
update public.reading_group_reports set overturned_at = now()
 where group_id in (select id from found_again) and post_id is null and reported_user_id is null and overturned_at is null;

-- 6. Lift a person's strike (reported_user_id): they may list a group again, and a group they lead can be found again. Their
--    next automatic action counts as a first strike.
update public.users_profile set groups_upheld_at = null, groups_upheld_group = null where id = '<user id>';

-- 7. Lift a bar (reported_user_id): they may create, join and post again, and rejoin, by invitation or by finding them, the
--    groups the bar removed them from (each membership the bar ended carries the bar's time). A group a leader or its reports
--    removed them from stays closed to them, even when its reports removed them in the moment they were barred (3 lets them
--    back there). Lift the strike too (6) if the actions behind it were wrong, or their next one bars them again. A lifted bar
--    brings no friends back: the person gives themselves a name in Friends again and asks. When reports among friends were behind
--    the bar, run 12 as well, or they still cannot ask anyone.
with lifted as (
  select id, groups_barred_at from public.users_profile where id = '<user id>' and groups_barred_at is not null),
let_back as (
  update public.reading_group_members m set removed_at = null
    from lifted
   where m.user_id = lifted.id and m.removed_at = lifted.groups_barred_at
     and not exists (
       select 1 from public.reading_group_reports r
        where r.group_id = m.group_id and r.reported_user_id = m.user_id
          and r.resolution = 'member_removed' and r.overturned_at is null)
  returning m.group_id)
update public.users_profile set groups_barred_at = null where id in (select id from lifted);

-- 8. Remove a member from one group by hand (reported_user_id, group_id): they leave it, cannot join it again, and their
--    journey goes on alone. A leader who is removed hands the group to the member who joined next.
select public.leave_reading_group('<user id>', '<group id>', false, true);

-- 9. Bar a person from every group by hand (reported_user_id): they are removed from each group they are in and can no longer
--    create, join or post. For a legal demand or a danger the rules did not reach.
select public.bar_from_reading_groups('<user id>');

-- 10. Close a group by hand (group_id): the group, its members, posts, hearts, reports and requests to join are deleted. Every
--     member's journey goes on alone.
delete from public.reading_groups where id = '<group id>';

-- 11. The automatic actions among friends of the last 30 days (prompt 55), newest first: closed (no new friends), barred, or removed (a
--     prayer request taken away, prompt 56, with its words; empty when it is no longer kept), the reason the last reporter chose, the
--     name friends see (empty when the person has left Friends or was barred), and whether the action was undone. It never says who
--     reported.
select
  r.created_at             as acted_at,
  r.resolution,
  r.overturned_at          as undone_at,
  r.reason,
  f.display_name           as reported_name,
  p.words                  as request_words,
  u.friends_closed_at      as closed_at,
  u.groups_barred_at       as barred_at,
  r.id                     as report_id,
  r.request_id,
  r.reported_user_id
from public.friend_reports r
left join public.friend_profiles f on f.user_id = r.reported_user_id
left join public.prayer_requests p on p.id = r.request_id
left join public.users_profile u on u.id = r.reported_user_id
where r.resolution <> 'noted' and r.created_at > now() - interval '30 days'
order by r.created_at desc;

-- 12. Let a person add friends again (reported_user_id): they may ask people once more, and the reports about them among friends
--     count no more. The friendships those reports ended, and the reporters' blocks, stay as they are.
with open_again as (
  update public.users_profile set friends_closed_at = null
   where id = '<user id>' and friends_closed_at is not null
  returning id)
update public.friend_reports set overturned_at = now()
 where reported_user_id in (select id from open_again) and overturned_at is null;

-- 13. Show a hidden prayer request again (request_id, prompt 56): the person who wrote it sees it, and the friends it was shared with,
--     while it is in its 30 days, except those who reported it (their own view). The reports about it count no more. When they also
--     closed the person's way to new friends, 12 opens it again.
with shown as (
  update public.prayer_requests set hidden_at = null
   where id = '<request id>' and hidden_at is not null
  returning id)
update public.friend_reports set overturned_at = now()
 where request_id in (select id from shown) and overturned_at is null;
