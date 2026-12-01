-- رویدادهای پشتیبان‌گیری شبانه (Cloudflare / Drive / پاک‌سازی) برای اعلان داخل برنامه.
-- Already applied to the linked Supabase project. فقط Edge Function می‌نویسد؛ کاربر فقط رویدادهای خودش را می‌خواند.
create table if not exists public.anbaryar_backup_events (
  id bigint generated always as identity primary key,
  owner_id uuid not null,
  dest text not null,
  ok boolean not null,
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists anbaryar_backup_events_owner_created on public.anbaryar_backup_events(owner_id, created_at desc);
alter table public.anbaryar_backup_events enable row level security;
revoke all on table public.anbaryar_backup_events from anon, authenticated;
grant select on table public.anbaryar_backup_events to authenticated;
create policy "owner reads own backup events" on public.anbaryar_backup_events for select to authenticated using (owner_id = (select auth.uid()));
