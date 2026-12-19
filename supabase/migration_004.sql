-- Kobbi 2.0: approvals, invitations, handovers, private data, monitor, Parent Village.
-- Safe to re-run.

------------------------------------------------------------------ members / families
alter table members  add column if not exists status text not null default 'active';
alter table members  drop constraint if exists members_status_check;
alter table members  add constraint members_status_check check (status in ('active','pending','declined'));
alter table members  add column if not exists expires_at timestamptz;
alter table members  add column if not exists camera boolean not null default true;
alter table members  add column if not exists invited_by uuid references members on delete set null;
alter table families add column if not exists prefs jsonb not null default '{}';
alter table families add column if not exists baby_photo jsonb;
alter table families add column if not exists birth_weight numeric;
alter table families add column if not exists birth_length numeric;

create or replace function is_member(f uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from members where family_id = f and user_id = auth.uid()
    and status = 'active' and (expires_at is null or expires_at > now())) $$;
create or replace function can_log(f uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from members where family_id = f and user_id = auth.uid()
    and status = 'active' and role in ('owner','full') and (expires_at is null or expires_at > now())) $$;
create or replace function is_owner(f uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from members where family_id = f and user_id = auth.uid() and status = 'active' and role = 'owner') $$;
create or replace function can_see_camera(f uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from members where family_id = f and user_id = auth.uid() and status = 'active'
    and (role = 'owner' or camera) and (expires_at is null or expires_at > now())) $$;

drop policy if exists mem_self on members;
create policy mem_self on members for select using (user_id = auth.uid());

-- only an admin can change access, approval, expiry or camera rights; nobody moves a row to another family
create or replace function guard_role() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.family_id <> old.family_id or new.user_id <> old.user_id then
    raise exception 'not allowed';
  end if;
  if (new.role <> old.role or new.status <> old.status or new.expires_at is distinct from old.expires_at
      or new.camera <> old.camera) and not is_owner(old.family_id) then
    raise exception 'only a family admin can change access';
  end if;
  return new;
end $$;
revoke execute on function public.guard_role() from anon, authenticated, public;

------------------------------------------------------------------ invitations
create table if not exists invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  code text unique not null default upper(substr(md5(random()::text), 1, 6)),
  created_by uuid references members on delete set null,
  label text,
  invitee text,
  role text not null default 'full' check (role in ('full','view')),
  camera boolean not null default false,
  expires_at timestamptz not null default now() + interval '7 days',
  revoked boolean not null default false,
  used_by uuid,
  created_at timestamptz default now()
);
alter table invites enable row level security;
drop policy if exists inv_all on invites;
create policy inv_all on invites for all using (is_owner(family_id)) with check (is_owner(family_id));

-- What a person sees before joining: who invited them and the proposed access. No baby details.
create or replace function invite_preview(p_code text) returns json
language plpgsql security definer stable set search_path = public as $$
declare i invites; f families; m members;
begin
  select * into i from invites where code = upper(trim(p_code));
  if found then
    select * into m from members where id = i.created_by;
    return json_build_object('ok', not i.revoked and i.expires_at > now() and i.used_by is null,
      'reason', case when i.revoked then 'This invitation was cancelled.' when i.expires_at <= now() then 'This invitation has expired.'
                     when i.used_by is not null then 'This invitation was already used.' end,
      'from_label', coalesce(m.label, 'A family admin'), 'from_name', m.name,
      'role', i.role, 'camera', i.camera, 'label', i.label, 'expires_at', i.expires_at);
  end if;
  select * into f from families where invite_code = upper(trim(p_code));
  if found then
    select * into m from members where family_id = f.id and role = 'owner' order by created_at limit 1;
    return json_build_object('ok', true, 'from_label', coalesce(m.label, 'A family admin'), 'from_name', m.name,
      'role', 'full', 'camera', false, 'label', null);
  end if;
  return json_build_object('ok', false, 'reason', 'That code was not found. Check the 6 characters and try again.');
end $$;

-- Sends a pending request only. The admin approves before any family data is visible.
create or replace function request_join(p_code text, p_name text, p_label text, p_color text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i invites; f uuid; r text := 'full'; cam boolean := false; inviter uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in first'; end if;
  select * into i from invites where code = upper(trim(p_code));
  if found then
    if i.revoked or i.expires_at <= now() or (i.used_by is not null and i.used_by <> auth.uid()) then
      raise exception 'This invitation is no longer valid';
    end if;
    f := i.family_id; r := i.role; cam := i.camera; inviter := i.created_by;
    update invites set used_by = auth.uid() where id = i.id;
  else
    select id into f from families where invite_code = upper(trim(p_code));
    if f is null then raise exception 'Invite code not found'; end if;
  end if;
  insert into members (family_id, user_id, name, label, role, color, status, camera, invited_by)
    values (f, auth.uid(), p_name, p_label, r, p_color, 'pending', cam, inviter)
  on conflict (family_id, user_id) do update
    set status = case when members.status = 'active' then 'active' else 'pending' end,
        name = excluded.name, label = excluded.label;
  return f;
end $$;

-- legacy direct join now also waits for approval
create or replace function join_family(p_code text, p_name text, p_label text, p_color text) returns uuid
language sql security definer set search_path = public as $$ select request_join(p_code, p_name, p_label, p_color) $$;

-- create_family also stores optional birth details
create or replace function create_family2(p_baby_name text, p_baby_birth date, p_sex text, p_weight numeric, p_length numeric,
  p_name text, p_label text, p_color text) returns uuid
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in first'; end if;
  insert into families (baby_name, baby_birth, baby_sex, birth_weight, birth_length)
    values (p_baby_name, p_baby_birth, nullif(p_sex, ''), p_weight, p_length) returning id into f;
  insert into members (family_id, user_id, name, label, role, on_duty, color)
    values (f, auth.uid(), p_name, p_label, 'owner', true, p_color);
  return f;
end $$;

------------------------------------------------------------------ handovers
create table if not exists handovers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  from_member uuid references members on delete cascade,
  to_member uuid not null references members on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  note text,
  created_at timestamptz default now(),
  responded_at timestamptz
);
create index if not exists handovers_family on handovers (family_id, created_at desc);
alter table handovers enable row level security;
drop policy if exists ho_read on handovers;
drop policy if exists ho_ins on handovers;
drop policy if exists ho_cancel on handovers;
create policy ho_read on handovers for select using (is_member(family_id));
create policy ho_ins on handovers for insert with check (
  can_log(family_id) and exists (select 1 from members where id = from_member and user_id = auth.uid()));
create policy ho_cancel on handovers for update using (
  exists (select 1 from members where id = from_member and user_id = auth.uid())) with check (status = 'cancelled');

create or replace function respond_handover(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare h handovers; me members;
begin
  select * into h from handovers where id = p_id for update;
  if not found or h.status <> 'pending' then raise exception 'This request is no longer pending'; end if;
  select * into me from members where id = h.to_member;
  if me.user_id <> auth.uid() then raise exception 'Only the person asked can respond'; end if;
  if p_accept and (me.role = 'view' or me.status <> 'active') then raise exception 'View-only members cannot take duty'; end if;
  update handovers set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = p_id;
  if p_accept then
    update members set on_duty = false where family_id = h.family_id and id <> me.id;
    update members set on_duty = true where id = me.id;
    insert into events (family_id, member_id, type, subtype, started_at, data)
      values (h.family_id, me.id, 'duty', 'on', now(), json_build_object('from', h.from_member, 'handover', h.id));
  end if;
end $$;

-- an admin or the person on duty can take duty directly when nobody else is on duty
create or replace function take_duty(p_family uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me members;
begin
  select * into me from members where family_id = p_family and user_id = auth.uid() and status = 'active';
  if not found or me.role = 'view' then raise exception 'View-only members cannot take duty'; end if;
  update members set on_duty = false where family_id = p_family and id <> me.id;
  update members set on_duty = true where id = me.id;
  insert into events (family_id, member_id, type, subtype, started_at) values (p_family, me.id, 'duty', 'on', now());
end $$;

------------------------------------------------------------------ private, per-person data (mood, journal, routine, settings)
create table if not exists personal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null,
  day date,
  data jsonb not null default '{}',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create unique index if not exists personal_one_per_day on personal (user_id, kind, day) nulls not distinct
  where kind in ('mood', 'settings', 'rest');
alter table personal enable row level security;
drop policy if exists personal_own on personal;
create policy personal_own on personal for all using (user_id = auth.uid()) with check (user_id = auth.uid());

------------------------------------------------------------------ baby monitor (spare phone camera)
create table if not exists monitors (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  name text not null default 'Nursery',
  kind text not null default 'phone',
  last_seen timestamptz,
  privacy boolean not null default false,
  settings jsonb not null default '{}',
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);
alter table monitors enable row level security;
drop policy if exists mon_read on monitors;
drop policy if exists mon_write on monitors;
create policy mon_read on monitors for select using (can_see_camera(family_id));
create policy mon_write on monitors for all using (can_log(family_id) and can_see_camera(family_id))
  with check (can_log(family_id) and can_see_camera(family_id));

drop policy if exists photos_update on storage.objects;
create policy photos_update on storage.objects for update to authenticated
  using (bucket_id = 'photos' and public.can_log(public.path_family(name)));
-- live monitor frames are only readable by members with camera access
drop policy if exists photos_read on storage.objects;
create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member(public.path_family(name))
    and (split_part(name, '/', 2) <> 'monitor' or public.can_see_camera(public.path_family(name))));

------------------------------------------------------------------ Parent Village
create or replace function is_verified() returns boolean language sql stable as $$
  select auth.uid() is not null and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false $$;

create table if not exists moderators (user_id uuid primary key references auth.users on delete cascade);
alter table moderators enable row level security;
drop policy if exists mods_read on moderators;
create policy mods_read on moderators for select using (user_id = auth.uid());
create or replace function is_mod() returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from moderators where user_id = auth.uid()) $$;

create table if not exists profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  alias text unique not null check (char_length(alias) between 2 and 24),
  created_at timestamptz default now()
);
alter table profiles enable row level security;
drop policy if exists prof_read on profiles;
drop policy if exists prof_write on profiles;
create policy prof_read on profiles for select to authenticated using (true);
create policy prof_write on profiles for all using (user_id = auth.uid()) with check (user_id = auth.uid() and is_verified());

create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text,
  kind text not null default 'open' check (kind in ('open','approval')),
  sort int not null default 0
);
alter table groups enable row level security;
drop policy if exists grp_read on groups;
create policy grp_read on groups for select to authenticated using (true);

create table if not exists group_members (
  group_id uuid references groups on delete cascade,
  user_id uuid default auth.uid() references auth.users on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved')),
  note text,
  created_at timestamptz default now(),
  primary key (group_id, user_id)
);
alter table group_members enable row level security;
drop policy if exists gm_read on group_members;
drop policy if exists gm_ins on group_members;
drop policy if exists gm_mod on group_members;
drop policy if exists gm_leave on group_members;
create policy gm_read on group_members for select using (user_id = auth.uid() or is_mod());
create policy gm_ins on group_members for insert with check (user_id = auth.uid() and is_verified());
create policy gm_mod on group_members for update using (is_mod());
create policy gm_leave on group_members for delete using (user_id = auth.uid() or is_mod());
create or replace function gm_autostatus() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_mod() then
    new.status := case when (select kind from groups where id = new.group_id) = 'open' then 'approved' else 'pending' end;
  end if;
  return new;
end $$;
drop trigger if exists gm_autostatus on group_members;
create trigger gm_autostatus before insert on group_members for each row execute function gm_autostatus();
create or replace function in_group(g uuid) returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = auth.uid() and status = 'approved') $$;

create table if not exists blocks (
  blocker uuid default auth.uid() references auth.users on delete cascade,
  blocked uuid references auth.users on delete cascade,
  created_at timestamptz default now(),
  primary key (blocker, blocked)
);
alter table blocks enable row level security;
drop policy if exists blk_own on blocks;
create policy blk_own on blocks for all using (blocker = auth.uid()) with check (blocker = auth.uid());
create or replace function blocked_between(u uuid) returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from blocks where (blocker = auth.uid() and blocked = u) or (blocker = u and blocked = auth.uid())) $$;

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references groups on delete cascade,
  topic text,
  title text,
  body text not null check (char_length(body) between 1 and 4000),
  author uuid not null default auth.uid() references auth.users on delete cascade,
  alias text not null,
  sensitive boolean not null default false,
  hidden boolean not null default false,
  replies int not null default 0,
  created_at timestamptz default now()
);
create index if not exists posts_group_time on posts (group_id, created_at desc);
alter table posts enable row level security;
drop policy if exists post_read on posts;
drop policy if exists post_ins on posts;
drop policy if exists post_upd on posts;
drop policy if exists post_del on posts;
create policy post_read on posts for select to authenticated using (
  (not hidden or author = auth.uid() or is_mod())
  and (group_id is null or in_group(group_id) or is_mod())
  and not blocked_between(author));
create policy post_ins on posts for insert with check (
  author = auth.uid() and is_verified() and (group_id is null or in_group(group_id))
  and alias = (select alias from profiles where user_id = auth.uid()));
create policy post_upd on posts for update using (author = auth.uid() or is_mod());
create policy post_del on posts for delete using (author = auth.uid() or is_mod());

create or replace function post_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from posts where author = auth.uid() and created_at > now() - interval '1 hour') >= 15 then
      raise exception 'You are posting very quickly. Please wait a little.';
    end if;
  elsif not is_mod() and coalesce(current_setting('kobbi.sys', true), '') <> 'on' then
    new.hidden := old.hidden; new.author := old.author; new.group_id := old.group_id; new.replies := old.replies; new.alias := old.alias;
  end if;
  return new;
end $$;
drop trigger if exists post_guard on posts;
create trigger post_guard before insert or update on posts for each row execute function post_guard();

create table if not exists replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  author uuid not null default auth.uid() references auth.users on delete cascade,
  alias text not null,
  hidden boolean not null default false,
  created_at timestamptz default now()
);
create index if not exists replies_post on replies (post_id, created_at);
alter table replies enable row level security;
drop policy if exists rep_read on replies;
drop policy if exists rep_ins on replies;
drop policy if exists rep_del on replies;
drop policy if exists rep_mod on replies;
create policy rep_read on replies for select to authenticated using (
  exists (select 1 from posts p where p.id = post_id) and (not hidden or author = auth.uid() or is_mod()) and not blocked_between(author));
create policy rep_ins on replies for insert with check (
  author = auth.uid() and is_verified() and exists (select 1 from posts p where p.id = post_id)
  and alias = (select alias from profiles where user_id = auth.uid()));
create policy rep_del on replies for delete using (author = auth.uid() or is_mod());
create policy rep_mod on replies for update using (is_mod());
create or replace function reply_count() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform set_config('kobbi.sys', 'on', true);
  update posts set replies = (select count(*) from replies where post_id = coalesce(new.post_id, old.post_id) and not hidden)
    where id = coalesce(new.post_id, old.post_id);
  return null;
end $$;
drop trigger if exists reply_count on replies;
create trigger reply_count after insert or delete or update on replies for each row execute function reply_count();

create table if not exists saves (
  user_id uuid default auth.uid() references auth.users on delete cascade,
  post_id uuid references posts on delete cascade,
  primary key (user_id, post_id)
);
alter table saves enable row level security;
drop policy if exists saves_own on saves;
create policy saves_own on saves for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists chats (
  id uuid primary key default gen_random_uuid(),
  a uuid not null default auth.uid() references auth.users on delete cascade,
  b uuid not null references auth.users on delete cascade,
  a_alias text, b_alias text,
  a_reveal text, b_reveal text,
  created_at timestamptz default now(),
  last_at timestamptz default now(),
  unique (a, b)
);
alter table chats enable row level security;
drop policy if exists chat_read on chats;
drop policy if exists chat_ins on chats;
drop policy if exists chat_upd on chats;
create policy chat_read on chats for select using (auth.uid() in (a, b));
create policy chat_ins on chats for insert with check (a = auth.uid() and b <> a and is_verified() and not blocked_between(b));
create policy chat_upd on chats for update using (auth.uid() in (a, b));
create or replace function chat_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin -- each side may only reveal its own name
  if coalesce(current_setting('kobbi.sys', true), '') = 'on' then return new; end if;
  if auth.uid() = old.a then new.b_reveal := old.b_reveal; new.b_alias := old.b_alias; end if;
  if auth.uid() = old.b then new.a_reveal := old.a_reveal; new.a_alias := old.a_alias; end if;
  new.a := old.a; new.b := old.b;
  return new;
end $$;
drop trigger if exists chat_guard on chats;
create trigger chat_guard before update on chats for each row execute function chat_guard();

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references chats on delete cascade,
  sender uuid not null default auth.uid() references auth.users on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  hidden boolean not null default false,
  created_at timestamptz default now()
);
create index if not exists messages_chat on messages (chat_id, created_at);
alter table messages enable row level security;
drop policy if exists msg_read on messages;
drop policy if exists msg_ins on messages;
create policy msg_read on messages for select using (
  exists (select 1 from chats c where c.id = chat_id) and (not hidden or sender = auth.uid()));
create policy msg_ins on messages for insert with check (
  sender = auth.uid() and is_verified() and exists (select 1 from chats c where c.id = chat_id
    and not blocked_between(case when c.a = auth.uid() then c.b else c.a end)));
create or replace function msg_touch() returns trigger language plpgsql security definer set search_path = public as $$
begin perform set_config('kobbi.sys', 'on', true); update chats set last_at = now() where id = new.chat_id; return null; end $$;
drop trigger if exists msg_touch on messages;
create trigger msg_touch after insert on messages for each row execute function msg_touch();

create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('post','reply','message','user')),
  target uuid not null,
  reason text not null,
  note text,
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  created_at timestamptz default now(),
  unique (reporter, kind, target)
);
alter table reports enable row level security;
drop policy if exists rpt_ins on reports;
drop policy if exists rpt_read on reports;
drop policy if exists rpt_mod on reports;
create policy rpt_ins on reports for insert with check (reporter = auth.uid());
create policy rpt_read on reports for select using (reporter = auth.uid() or is_mod());
create policy rpt_mod on reports for update using (is_mod());
-- three separate reports hide the content until a moderator reviews it
create or replace function report_autohide() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform set_config('kobbi.sys', 'on', true);
  if (select count(*) from reports where kind = new.kind and target = new.target and status = 'open') >= 3 then
    if new.kind = 'post' then update posts set hidden = true where id = new.target;
    elsif new.kind = 'reply' then update replies set hidden = true where id = new.target;
    elsif new.kind = 'message' then update messages set hidden = true where id = new.target;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists report_autohide on reports;
create trigger report_autohide after insert on reports for each row execute function report_autohide();

insert into groups (slug, name, description, kind, sort) values
  ('night-owl', 'Night Owl', 'Awake for a feed? Say hi to other parents up right now.', 'open', 0),
  ('newborn', 'New parents · 0–3 months', 'Age-matched group for the first three months.', 'open', 1),
  ('3-6m', 'Parents · 3–6 months', 'Rolling, teething and the four-month sleep shift.', 'open', 2),
  ('6-12m', 'Parents · 6–12 months', 'Solids, crawling and first words.', 'open', 3),
  ('mums-circle', 'Mums'' Private Circle', 'Restricted. Moderators approve each request.', 'approval', 4),
  ('dads-corner', 'Dads'' Corner', 'Restricted. Moderators approve each request.', 'approval', 5),
  ('postpartum', 'Postpartum support', 'Members only. Peer support, not medical advice.', 'approval', 6)
on conflict (slug) do nothing;

------------------------------------------------------------------ account deletion
create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  -- families where I am the only active admin and nobody else is a member are removed with me
  delete from families f where exists (select 1 from members m where m.family_id = f.id and m.user_id = uid and m.role = 'owner')
    and not exists (select 1 from members m where m.family_id = f.id and m.user_id <> uid);
  delete from members where user_id = uid;
  delete from auth.users where id = uid;
end $$;
revoke execute on function delete_my_account() from anon, public;
grant execute on function delete_my_account() to authenticated;

------------------------------------------------------------------ realtime
alter table handovers replica identity full;
alter table posts replica identity full;
alter table messages replica identity full;
alter table monitors replica identity full;
do $$ begin
  begin alter publication supabase_realtime add table handovers; exception when others then null; end;
  begin alter publication supabase_realtime add table messages; exception when others then null; end;
  begin alter publication supabase_realtime add table posts; exception when others then null; end;
  begin alter publication supabase_realtime add table replies; exception when others then null; end;
  begin alter publication supabase_realtime add table monitors; exception when others then null; end;
end $$;

-- events: allow new activity types
alter table events drop constraint if exists events_type_check;
alter table events add constraint events_type_check check (type in
  ('feed','pump','sleep','diaper','supplement','growth','mood','psleep','milestone','photo','stash','duty','quest','temp','solid','note'));

revoke execute on function public.is_member(uuid), public.can_log(uuid), public.is_owner(uuid), public.can_see_camera(uuid),
  public.in_group(uuid), public.blocked_between(uuid), public.is_mod() from anon, public;
grant execute on function public.is_member(uuid), public.can_log(uuid), public.is_owner(uuid), public.can_see_camera(uuid),
  public.in_group(uuid), public.blocked_between(uuid), public.is_mod() to authenticated;
create policy msg_mod on messages for update using (is_mod());

-- system flag is reset after each internal update so it can't leak into later statements
create or replace function reply_count() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform set_config('kobbi.sys', 'on', true);
  update posts set replies = (select count(*) from replies where post_id = coalesce(new.post_id, old.post_id) and not hidden)
    where id = coalesce(new.post_id, old.post_id);
  perform set_config('kobbi.sys', '', true);
  return null;
end $$;
create or replace function msg_touch() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform set_config('kobbi.sys', 'on', true);
  update chats set last_at = now() where id = new.chat_id;
  perform set_config('kobbi.sys', '', true);
  return null;
end $$;
create or replace function report_autohide() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from reports where kind = new.kind and target = new.target and status = 'open') >= 3 then
    perform set_config('kobbi.sys', 'on', true);
    if new.kind = 'post' then update posts set hidden = true where id = new.target;
    elsif new.kind = 'reply' then update replies set hidden = true where id = new.target;
    elsif new.kind = 'message' then update messages set hidden = true where id = new.target;
    end if;
    perform set_config('kobbi.sys', '', true);
  end if;
  return null;
end $$;

-- tighten function access (trigger functions are never callable; RPCs need a signed-in session)
revoke execute on function public.chat_guard(), public.gm_autostatus(), public.msg_touch(), public.post_guard(), public.reply_count(), public.report_autohide() from anon, authenticated, public;
revoke execute on function public.create_family2(text, date, text, numeric, numeric, text, text, text), public.invite_preview(text), public.request_join(text, text, text, text), public.respond_handover(uuid, boolean), public.take_duty(uuid), public.join_family(text, text, text, text), public.create_family(text, date, text, text, text) from anon, public;
grant execute on function public.create_family2(text, date, text, numeric, numeric, text, text, text), public.invite_preview(text), public.request_join(text, text, text, text), public.respond_handover(uuid, boolean), public.take_duty(uuid), public.join_family(text, text, text, text), public.create_family(text, date, text, text, text) to authenticated;
alter function public.path_family(text) set search_path = public;
alter function public.is_verified() set search_path = public;

-- a person waiting for approval can withdraw their request
create policy mem_withdraw on members for delete using (user_id = auth.uid() and status = 'pending');
-- caregivers can change shared reminder settings (prefs) but nothing else about the family
create policy fam_prefs on families for update using (can_log(id)) with check (can_log(id));
create or replace function guard_family() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(old.id) and (new.baby_name is distinct from old.baby_name or new.baby_birth is distinct from old.baby_birth
      or new.baby_sex is distinct from old.baby_sex or new.invite_code is distinct from old.invite_code
      or new.baby_photo is distinct from old.baby_photo or new.birth_weight is distinct from old.birth_weight
      or new.birth_length is distinct from old.birth_length) then
    raise exception 'only a family admin can edit the baby profile';
  end if;
  return new;
end $$;
revoke execute on function public.guard_family() from anon, authenticated, public;
create trigger guard_family before update on families for each row execute function guard_family();

-- ===== v2.0.4: developer access (applied as migration kobbi_dev_mode) =====
-- Guest developer accounts can use the real Village and moderate it while dev_mode is on.
-- Turn off before launch: update app_config set value = 'false' where key = 'dev_mode';
create table if not exists public.app_config (key text primary key, value jsonb not null);
alter table public.app_config enable row level security;
create policy cfg_read on public.app_config for select using (true);
insert into public.app_config(key, value) values ('dev_mode', 'true') on conflict (key) do nothing;
create table if not exists public.dev_users (user_id uuid primary key references auth.users(id) on delete cascade, created_at timestamptz not null default now());
alter table public.dev_users enable row level security;
create policy dev_read on public.dev_users for select using (user_id = auth.uid());
create or replace function public.is_dev() returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and coalesce((select value = 'true'::jsonb from app_config where key = 'dev_mode'), false)
     and exists (select 1 from dev_users where user_id = auth.uid()) $$;
create or replace function public.register_dev() returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not coalesce((select value = 'true'::jsonb from app_config where key = 'dev_mode'), false) then return false; end if;
  insert into dev_users(user_id) values (auth.uid()) on conflict do nothing;
  return true;
end $$;
create or replace function public.is_verified() returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false or is_dev()) $$;
create or replace function public.is_mod() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from moderators where user_id = auth.uid()) or is_dev() $$;
revoke all on function public.is_dev(), public.register_dev(), public.is_verified(), public.is_mod() from public, anon;
grant execute on function public.is_dev(), public.register_dev(), public.is_verified(), public.is_mod() to authenticated;

-- ===== v2.1.0: Google Photos backup (applied as migration kobbi_google_photos) =====
create table if not exists public.google_photos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null, album_id text,
  connected_at timestamptz not null default now(), last_upload timestamptz, last_error text,
  uploads integer not null default 0
);
alter table public.google_photos enable row level security;
revoke all on public.google_photos from anon, authenticated;
