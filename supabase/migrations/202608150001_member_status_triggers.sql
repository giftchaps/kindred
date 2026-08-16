-- Phase 2 follow-up: auto-maintain member_status rows
--
-- member_status must be populated for eligibility checks to return anything
-- other than STATUS_NOT_INITIALIZED. This migration adds triggers on profiles,
-- preferences, and verification_records so the row is created/updated
-- automatically whenever those tables change.
--
-- Trigger function logic mirrors is_eligible_for_matching() in eligibility.py:
--   - profile_complete      : profiles row exists (completeness computed by backend upsert)
--   - preferences_complete  : preferences row exists
--   - email_verified        : verification_records has email + verified
--   - identity_verified     : verification_records has identity + verified
--   - professional_verified : verification_records has professional + verified

-- -----------------------------------------------------------------------
-- Core upsert function — called by all three triggers
-- -----------------------------------------------------------------------

create or replace function public.refresh_member_status(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile_exists      boolean;
  v_prefs_exists        boolean;
  v_email_verified      boolean;
  v_identity_verified   boolean;
  v_professional_verified boolean;
begin
  -- Has a profile row?
  select exists(select 1 from public.profiles where user_id = p_user_id)
    into v_profile_exists;

  -- Has a preferences row?
  select exists(select 1 from public.preferences where user_id = p_user_id)
    into v_prefs_exists;

  -- Verification flags
  select
    coalesce(bool_or(status = 'verified' and verification_type = 'email'),        false),
    coalesce(bool_or(status = 'verified' and verification_type = 'identity'),      false),
    coalesce(bool_or(status = 'verified' and verification_type = 'professional'),  false)
  into v_email_verified, v_identity_verified, v_professional_verified
  from public.verification_records
  where user_id = p_user_id;

  insert into public.member_status (
    user_id,
    account_status,
    profile_complete,
    preferences_complete,
    email_verified,
    identity_verified,
    professional_verified,
    updated_at
  )
  values (
    p_user_id,
    'active',
    v_profile_exists,
    v_prefs_exists,
    coalesce(v_email_verified, false),
    coalesce(v_identity_verified, false),
    coalesce(v_professional_verified, false),
    now()
  )
  on conflict (user_id) do update set
    profile_complete      = excluded.profile_complete,
    preferences_complete  = excluded.preferences_complete,
    email_verified        = excluded.email_verified,
    identity_verified     = excluded.identity_verified,
    professional_verified = excluded.professional_verified,
    updated_at            = excluded.updated_at;
end;
$$;

-- -----------------------------------------------------------------------
-- Trigger functions (thin wrappers around refresh_member_status)
-- -----------------------------------------------------------------------

create or replace function public.trg_refresh_member_status_from_profiles()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.refresh_member_status(coalesce(new.user_id, old.user_id));
  return coalesce(new, old);
end;
$$;

create or replace function public.trg_refresh_member_status_from_preferences()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.refresh_member_status(coalesce(new.user_id, old.user_id));
  return coalesce(new, old);
end;
$$;

create or replace function public.trg_refresh_member_status_from_verifications()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.refresh_member_status(coalesce(new.user_id, old.user_id));
  return coalesce(new, old);
end;
$$;

-- -----------------------------------------------------------------------
-- Attach triggers
-- -----------------------------------------------------------------------

-- profiles
drop trigger if exists trg_member_status_on_profiles on public.profiles;
create trigger trg_member_status_on_profiles
  after insert or update or delete on public.profiles
  for each row execute function public.trg_refresh_member_status_from_profiles();

-- preferences
drop trigger if exists trg_member_status_on_preferences on public.preferences;
create trigger trg_member_status_on_preferences
  after insert or update or delete on public.preferences
  for each row execute function public.trg_refresh_member_status_from_preferences();

-- verification_records
drop trigger if exists trg_member_status_on_verifications on public.verification_records;
create trigger trg_member_status_on_verifications
  after insert or update or delete on public.verification_records
  for each row execute function public.trg_refresh_member_status_from_verifications();

-- -----------------------------------------------------------------------
-- Back-fill: populate member_status for all existing users
-- -----------------------------------------------------------------------

do $$
declare
  r record;
begin
  -- Collect every user_id that appears in any of the three source tables
  for r in
    select distinct user_id from (
      select user_id from public.profiles
      union
      select user_id from public.preferences
      union
      select user_id from public.verification_records
    ) as all_users
  loop
    perform public.refresh_member_status(r.user_id);
  end loop;
end;
$$;
