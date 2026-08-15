-- Phase 2: Verification, Matching Eligibility, Introductions, Decisions
-- All tables use RLS. Two-user rows require OR policies on introductions.
-- Uses DO-block guards for enum types (compatible with Supabase managed Postgres).

-- -----------------------------------------------------------------------
-- Enum types (idempotent: silently skip if already exists)
-- -----------------------------------------------------------------------

do $$ begin
  create type verification_type_enum as enum (
    'email', 'phone', 'identity', 'professional'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type verification_status_enum as enum (
    'not_started', 'pending', 'verified', 'rejected', 'requires_action', 'expired'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type professional_verification_method_enum as enum (
    'work_email', 'linkedin', 'professional_registration', 'document'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type account_status_enum as enum (
    'active', 'paused', 'taking_break', 'dating_someone',
    'in_relationship', 'suspended', 'banned'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type introduction_status_enum as enum (
    'active', 'mutual', 'declined', 'expired'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type introduction_decision_enum as enum (
    'interested', 'not_interested', 'later'
  );
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Verification records
-- -----------------------------------------------------------------------

create table if not exists public.verification_records (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users(id) on delete cascade,
  verification_type    verification_type_enum not null,
  status               verification_status_enum not null default 'not_started',
  method               professional_verification_method_enum,
  provider             text,
  provider_reference   text,
  submitted_at         timestamptz,
  reviewed_at          timestamptz,
  reviewed_by          uuid references auth.users(id),
  failure_reason_code  text,
  notes                text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (user_id, verification_type)
);

create index if not exists verification_records_user_id_idx on public.verification_records(user_id);
create index if not exists verification_records_status_idx  on public.verification_records(status);

alter table public.verification_records enable row level security;

do $$ begin
  create policy "Members read own verifications"
    on public.verification_records for select
    using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Members insert own verifications"
    on public.verification_records for insert
    with check (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Members update pending own verifications"
    on public.verification_records for update
    using (auth.uid() = user_id and status in ('not_started', 'requires_action'))
    with check (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Member status / eligibility tracking
-- -----------------------------------------------------------------------

create table if not exists public.member_status (
  user_id               uuid primary key references auth.users(id) on delete cascade,
  account_status        account_status_enum not null default 'active',
  profile_complete      boolean not null default false,
  preferences_complete  boolean not null default false,
  email_verified        boolean not null default false,
  identity_verified     boolean not null default false,
  professional_verified boolean not null default false,
  eligible_for_matching boolean generated always as (
    account_status = 'active'
    and profile_complete
    and preferences_complete
    and email_verified
  ) stored,
  updated_at            timestamptz not null default now()
);

create index if not exists member_status_eligible_idx
  on public.member_status(eligible_for_matching)
  where eligible_for_matching = true;

alter table public.member_status enable row level security;

do $$ begin
  create policy "Members read own status"
    on public.member_status for select
    using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Introductions (curated matches)
-- -----------------------------------------------------------------------

create table if not exists public.introductions (
  id               uuid primary key default gen_random_uuid(),
  user_a_id        uuid not null references auth.users(id) on delete cascade,
  user_b_id        uuid not null references auth.users(id) on delete cascade,
  compatibility    jsonb not null default '{}'::jsonb,
  overall_score    int not null check (overall_score between 0 and 100),
  status           introduction_status_enum not null default 'active',
  decision_a       introduction_decision_enum,
  decision_b       introduction_decision_enum,
  decided_by_a_at  timestamptz,
  decided_by_b_at  timestamptz,
  introduced_at    timestamptz not null default now(),
  mutual_at        timestamptz,
  expires_at       timestamptz not null default (now() + interval '7 days'),
  constraint no_self_introduction check (user_a_id <> user_b_id),
  unique (user_a_id, user_b_id)
);

create index if not exists introductions_user_a_idx on public.introductions(user_a_id, status);
create index if not exists introductions_user_b_idx on public.introductions(user_b_id, status);
create index if not exists introductions_mutual_idx  on public.introductions(mutual_at) where mutual_at is not null;

alter table public.introductions enable row level security;

do $$ begin
  create policy "Participants read own introductions"
    on public.introductions for select
    using (auth.uid() = user_a_id or auth.uid() = user_b_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Participants update own introductions"
    on public.introductions for update
    using (auth.uid() = user_a_id or auth.uid() = user_b_id);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Compatibility score breakdown
-- -----------------------------------------------------------------------

create table if not exists public.compatibility_scores (
  introduction_id          uuid primary key references public.introductions(id) on delete cascade,
  overall_score            int not null check (overall_score between 0 and 100),
  values_score             int check (values_score between 0 and 100),
  relationship_goals_score int check (relationship_goals_score between 0 and 100),
  family_intentions_score  int check (family_intentions_score between 0 and 100),
  lifestyle_score          int check (lifestyle_score between 0 and 100),
  location_score           int check (location_score between 0 and 100),
  interests_score          int check (interests_score between 0 and 100),
  strong_alignments        text[] not null default '{}',
  weak_alignments          text[] not null default '{}',
  calculated_at            timestamptz not null default now()
);

alter table public.compatibility_scores enable row level security;

do $$ begin
  create policy "Participants read own compatibility scores"
    on public.compatibility_scores for select
    using (
      exists (
        select 1 from public.introductions i
        where i.id = introduction_id
          and (i.user_a_id = auth.uid() or i.user_b_id = auth.uid())
      )
    );
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Introduction generation history (prevents re-introduction)
-- -----------------------------------------------------------------------

create table if not exists public.introduction_history (
  id               uuid primary key default gen_random_uuid(),
  user_a_id        uuid not null references auth.users(id) on delete cascade,
  user_b_id        uuid not null references auth.users(id) on delete cascade,
  introduction_id  uuid references public.introductions(id) on delete set null,
  recorded_at      timestamptz not null default now(),
  constraint canonical_pair_order check (user_a_id < user_b_id),
  unique (user_a_id, user_b_id)
);

create index if not exists introduction_history_pair_idx
  on public.introduction_history(user_a_id, user_b_id);

alter table public.introduction_history enable row level security;
-- History is system-managed only — no member-facing policies needed
