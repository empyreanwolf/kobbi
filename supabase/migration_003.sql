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
