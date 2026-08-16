-- Phase 5: Admin infrastructure — user_reports + audit_logs
--
-- user_reports: members file reports against other members.
--   RLS: reporter can insert/read own reports; admins read all via service role.
--
-- audit_logs: immutable append-only log of all admin actions.
--   Written only by FastAPI service role — no client writes.
--   RLS: no client access (admins read via service role in FastAPI, never exposed raw).

-- -----------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------

do $$ begin
  create type report_reason_enum as enum (
    'harassment',
    'fake_identity',
    'inappropriate_content',
    'dishonesty',
    'scam',
    'safety_concern',
    'other'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type report_status_enum as enum (
    'open',
    'reviewing',
    'resolved'
  );
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- user_reports
-- -----------------------------------------------------------------------

create table if not exists public.user_reports (
  id              uuid primary key default gen_random_uuid(),
  reporter_id     uuid not null references auth.users(id) on delete cascade,
  target_id       uuid not null references auth.users(id) on delete cascade,
  reason          report_reason_enum not null,
  notes           text check (notes is null or length(notes) <= 2000),
  status          report_status_enum not null default 'open',
  resolved_at     timestamptz,
  resolved_by     uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  -- Prevent the same reporter filing the same reason twice for the same target
  unique (reporter_id, target_id, reason)
);

create index if not exists user_reports_target_idx  on public.user_reports(target_id);
create index if not exists user_reports_status_idx  on public.user_reports(status);

alter table public.user_reports enable row level security;

-- Reporters can insert and read their own reports
do $$ begin
  create policy "Reporters insert own reports"
    on public.user_reports for insert
    with check (auth.uid() = reporter_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Reporters read own reports"
    on public.user_reports for select
    using (auth.uid() = reporter_id);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- audit_logs  (append-only, no updates/deletes)
-- -----------------------------------------------------------------------

create table if not exists public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null references auth.users(id),
  action      text not null,           -- e.g. 'verification.approve', 'user.suspend'
  target_type text,                    -- e.g. 'verification', 'user', 'report'
  target_id   uuid,
  metadata    jsonb not null default '{}',
  created_at  timestamptz not null default now()
);

create index if not exists audit_logs_admin_idx   on public.audit_logs(admin_id);
create index if not exists audit_logs_target_idx  on public.audit_logs(target_id);
create index if not exists audit_logs_created_idx on public.audit_logs(created_at desc);

-- All RLS disabled for clients — FastAPI uses service role only
alter table public.audit_logs enable row level security;
-- No policies created: service role bypasses RLS, clients get zero access
