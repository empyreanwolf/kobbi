-- v2.2.0: threaded replies, "Helpful" votes, live group rooms (incl. Night Owl live chat)
alter table public.replies add column if not exists parent_id uuid references public.replies(id) on delete cascade;
create index if not exists replies_parent_idx on public.replies(parent_id);

alter table public.posts add column if not exists helpful integer not null default 0;
alter table public.replies add column if not exists helpful integer not null default 0;
create table if not exists public.votes (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('post','reply')),
  target uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, target)
);
alter table public.votes enable row level security;
drop policy if exists vote_read on public.votes;
create policy vote_read on public.votes for select using (user_id = auth.uid());
drop policy if exists vote_ins on public.votes;
create policy vote_ins on public.votes for insert with check (user_id = auth.uid() and is_verified());
drop policy if exists vote_del on public.votes;
create policy vote_del on public.votes for delete using (user_id = auth.uid());

create or replace function public.vote_count() returns trigger language plpgsql security definer set search_path = public as $$
declare k text := coalesce(new.kind, old.kind); t uuid := coalesce(new.target, old.target);
begin
  perform set_config('kobbi.sys', 'on', true);
  if k = 'post' then update posts set helpful = (select count(*) from votes where kind = 'post' and target = t) where id = t;
  else update replies set helpful = (select count(*) from votes where kind = 'reply' and target = t) where id = t;
  end if;
  perform set_config('kobbi.sys', '', true);
  return null;
end $$;
drop trigger if exists vote_count on public.votes;
create trigger vote_count after insert or delete on public.votes for each row execute function public.vote_count();

create or replace function public.post_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from posts where author = auth.uid() and created_at > now() - interval '1 hour') >= 15 then
      raise exception 'You are posting very quickly. Please wait a little.';
    end if;
    new.helpful := 0;
  elsif not is_mod() and coalesce(current_setting('kobbi.sys', true), '') <> 'on' then
    new.hidden := old.hidden; new.author := old.author; new.group_id := old.group_id; new.replies := old.replies; new.alias := old.alias; new.helpful := old.helpful;
  end if;
  return new;
end $$;

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  author uuid not null default auth.uid() references auth.users(id) on delete cascade,
  alias text not null,
  body text not null check (char_length(body) between 1 and 500),
  kind text not null default 'text' check (kind in ('text','cheer')),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists room_messages_group_idx on public.room_messages(group_id, created_at desc);
alter table public.room_messages enable row level security;
drop policy if exists rm_read on public.room_messages;
create policy rm_read on public.room_messages for select using ((in_group(group_id) or is_mod()) and (not hidden or author = auth.uid() or is_mod()) and not blocked_between(author));
drop policy if exists rm_ins on public.room_messages;
create policy rm_ins on public.room_messages for insert with check (author = auth.uid() and is_verified() and in_group(group_id) and alias = (select p.alias from profiles p where p.user_id = auth.uid()));
drop policy if exists rm_del on public.room_messages;
create policy rm_del on public.room_messages for delete using (author = auth.uid() or is_mod());
drop policy if exists rm_mod on public.room_messages;
create policy rm_mod on public.room_messages for update using (is_mod());

create or replace function public.room_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from room_messages where author = auth.uid() and created_at > now() - interval '5 minutes') >= 30 then
    raise exception 'You are sending very quickly. Please wait a little.';
  end if;
  new.hidden := false; new.created_at := now();
  -- Night Owl starts fresh every night; reported messages stay until a moderator has looked
  delete from room_messages m using groups g
    where g.id = m.group_id and g.slug = 'night-owl' and m.group_id = new.group_id and m.created_at < now() - interval '24 hours'
      and not exists (select 1 from reports r where r.kind = 'room' and r.target = m.id and r.status = 'open');
  return new;
end $$;
drop trigger if exists room_guard on public.room_messages;
create trigger room_guard before insert on public.room_messages for each row execute function public.room_guard();

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_messages') then
    alter publication supabase_realtime add table public.room_messages;
  end if;
end $$;

-- "Who's here" and quiet cheers: only approved members can join a room's live channel (topic room-<group id>)
create or replace function public.in_room(topic text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members m where 'room-' || m.group_id::text = topic and m.user_id = auth.uid() and m.status = 'approved') and is_verified() $$;
revoke all on function public.in_room(text) from public, anon;
grant execute on function public.in_room(text) to authenticated;
drop policy if exists room_live_read on realtime.messages;
create policy room_live_read on realtime.messages for select to authenticated using (extension in ('broadcast','presence') and public.in_room((select realtime.topic())));
drop policy if exists room_live_send on realtime.messages;
create policy room_live_send on realtime.messages for insert to authenticated with check (extension in ('broadcast','presence') and public.in_room((select realtime.topic())));

alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports add constraint reports_kind_check check (kind in ('post','reply','message','user','room'));
create or replace function public.report_autohide() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from reports where kind = new.kind and target = new.target and status = 'open') >= 3 then
    perform set_config('kobbi.sys', 'on', true);
    if new.kind = 'post' then update posts set hidden = true where id = new.target;
    elsif new.kind = 'reply' then update replies set hidden = true where id = new.target;
    elsif new.kind = 'message' then update messages set hidden = true where id = new.target;
    elsif new.kind = 'room' then update room_messages set hidden = true where id = new.target;
    end if;
    perform set_config('kobbi.sys', '', true);
  end if;
  return null;
end $$;

revoke all on function public.vote_count(), public.room_guard() from public, anon, authenticated;
