-- Kobbi build 3+: run once after schema.sql (safe to re-run)
alter table families add column if not exists baby_sex text check (baby_sex in ('male','female'));
alter table members  add column if not exists avatar jsonb;
alter table events   add column if not exists data jsonb;
alter table events drop constraint if exists events_type_check;
alter table events add constraint events_type_check check (type in
  ('feed','pump','sleep','diaper','supplement','growth','mood','psleep','milestone','photo','stash','duty','quest','temp'));
