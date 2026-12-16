-- Kobbi core schema. Run once in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists families (
  id uuid primary key default gen_random_uuid(),
  baby_name text not null,
  baby_birth date not null,
  invite_code text unique not null default upper(substr(md5(random()::text), 1, 6)),
  created_at timestamptz default now()
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  user_id uuid not null default auth.uid(),
  name text not null,
  label text not null,
  role text not null default 'full' check (role in ('owner','full','view')),
  on_duty boolean not null default false,
  color text,
  created_at timestamptz default now(),
  unique (family_id, user_id)
);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  member_id uuid references members on delete set null,
  type text not null check (type in ('feed','pump','sleep','diaper','supplement')),
  subtype text,
  ml int,
  side text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  note text,
  created_at timestamptz default now()
);
create index if not exists events_family_time on events (family_id, started_at desc);

-- helpers (security definer avoids RLS recursion)
create or replace function is_member(f uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from members where family_id = f and user_id = auth.uid()) $$;
create or replace function can_log(f uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from members where family_id = f and user_id = auth.uid() and role in ('owner','full')) $$;
create or replace function is_owner(f uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from members where family_id = f and user_id = auth.uid() and role = 'owner') $$;

alter table families enable row level security;
alter table members  enable row level security;
alter table events   enable row level security;

create policy fam_read on families for select using (is_member(id));
create policy fam_upd  on families for update using (is_owner(id));
create policy mem_read on members  for select using (is_member(family_id));
create policy mem_upd  on members  for update using (user_id = auth.uid() or is_owner(family_id));
create policy mem_del  on members  for delete using (is_owner(family_id) and user_id <> auth.uid());
create policy ev_read  on events   for select using (is_member(family_id));
create policy ev_ins   on events   for insert with check (can_log(family_id));
create policy ev_upd   on events   for update using (can_log(family_id));
create policy ev_del   on events   for delete using (can_log(family_id));

-- stop a member promoting themselves to owner
create or replace function guard_role() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role <> old.role and not is_owner(old.family_id) then
    raise exception 'only the owner can change roles';
  end if;
  return new;
end $$;
drop trigger if exists members_guard_role on members;
create trigger members_guard_role before update on members for each row execute function guard_role();

create or replace function create_family(p_baby_name text, p_baby_birth date, p_name text, p_label text, p_color text)
returns uuid language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  insert into families (baby_name, baby_birth) values (p_baby_name, p_baby_birth) returning id into f;
  insert into members (family_id, user_id, name, label, role, on_duty, color)
    values (f, auth.uid(), p_name, p_label, 'owner', true, p_color);
  return f;
end $$;

create or replace function join_family(p_code text, p_name text, p_label text, p_color text)
returns uuid language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  select id into f from families where invite_code = upper(trim(p_code));
  if f is null then raise exception 'Invite code not found'; end if;
  insert into members (family_id, user_id, name, label, role, color)
    values (f, auth.uid(), p_name, p_label, 'full', p_color)
    on conflict (family_id, user_id) do nothing;
  return f;
end $$;

alter table events  replica identity full;
alter table members replica identity full;
alter publication supabase_realtime add table events, members;
-- Kobbi build 3+: run once after schema.sql (safe to re-run)
alter table families add column if not exists baby_sex text check (baby_sex in ('male','female'));
alter table members  add column if not exists avatar jsonb;
alter table events   add column if not exists data jsonb;
alter table events drop constraint if exists events_type_check;
alter table events add constraint events_type_check check (type in
  ('feed','pump','sleep','diaper','supplement','growth','mood','psleep','milestone','photo','stash','duty','quest','temp'));
-- Build 8: tighter function grants, private family photo storage, live family (baby details) updates
revoke execute on function public.is_member(uuid), public.can_log(uuid), public.is_owner(uuid) from anon, public;
grant execute on function public.is_member(uuid), public.can_log(uuid), public.is_owner(uuid) to authenticated;
revoke execute on function public.guard_role() from anon, authenticated, public;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg','image/png','image/heic','image/webp'])
on conflict (id) do nothing;

create or replace function public.path_family(p text) returns uuid
language sql immutable as $$
  select case when split_part(p, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(p, '/', 1)::uuid end $$;

create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member(public.path_family(name)));
create policy photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.can_log(public.path_family(name)));
create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.can_log(public.path_family(name)));

alter publication supabase_realtime add table families;
