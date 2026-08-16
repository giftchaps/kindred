-- Phase 5: Membership system
--
-- Architecture:
--   membership_plans  → the three tiers (essential / premier / signature)
--   plan_prices       → per-currency prices (no floats, minor units)
--   plan_entitlements → named capability flags per plan
--   user_memberships  → one row per user, current plan assignment
--   beta_access       → founding-beta override rows (auditable, expiry-aware)
--
-- Design rules:
--   - plan_code is the stable business identifier, never display_name
--   - prices use integer minor units (cents / pence / etc.)
--   - entitlements are named boolean/integer capabilities — not scattered plan checks
--   - beta_access grants temporary Premier entitlements without changing plan
--   - No Stripe columns yet; billing added later maps onto user_memberships
--   - All client reads go through RLS; admin/service role bypasses for management

-- -----------------------------------------------------------------------
-- membership_plans
-- -----------------------------------------------------------------------

create table if not exists public.membership_plans (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,          -- 'essential' | 'premier' | 'signature'
  name            text not null,
  tagline         text not null default '',
  description     text not null default '',
  display_order   int  not null default 0,
  active          boolean not null default true,
  highlighted     boolean not null default false, -- featured/recommended in UI
  badge_text      text,                           -- e.g. "Most popular"
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists membership_plans_code_idx on public.membership_plans(code);

alter table public.membership_plans enable row level security;

do $$ begin
  create policy "Anyone can read active plans"
    on public.membership_plans for select
    using (active = true);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- plan_prices  (multi-currency, integer minor units)
-- -----------------------------------------------------------------------

create table if not exists public.plan_prices (
  id               uuid primary key default gen_random_uuid(),
  plan_id          uuid not null references public.membership_plans(id) on delete cascade,
  currency         char(3) not null,              -- ISO 4217: USD, ZAR, GBP, EUR
  amount_minor     int  not null,                 -- cents/pence/etc. — 0 = free
  billing_interval text not null default 'month', -- 'month' | 'year'
  region_code      text,                          -- ISO 3166-1 alpha-2 or null for default
  active           boolean not null default true,
  created_at       timestamptz not null default now()
);

create unique index if not exists plan_prices_unique_idx
  on public.plan_prices(plan_id, currency, billing_interval, coalesce(region_code, ''));

create index if not exists plan_prices_plan_idx on public.plan_prices(plan_id);
create index if not exists plan_prices_currency_idx on public.plan_prices(currency);

alter table public.plan_prices enable row level security;

do $$ begin
  create policy "Anyone can read active prices"
    on public.plan_prices for select
    using (active = true);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- plan_entitlements  (named capability values per plan)
-- -----------------------------------------------------------------------

create table if not exists public.plan_entitlements (
  id              uuid primary key default gen_random_uuid(),
  plan_id         uuid not null references public.membership_plans(id) on delete cascade,
  key             text not null,     -- e.g. 'introductions_per_week'
  value_int       int,               -- integer value (null if boolean or string)
  value_bool      boolean,           -- boolean value (null if int or string)
  value_text      text,              -- string value  (null if int or bool)
  created_at      timestamptz not null default now(),
  unique (plan_id, key)
);

create index if not exists plan_entitlements_plan_idx on public.plan_entitlements(plan_id);

alter table public.plan_entitlements enable row level security;

do $$ begin
  create policy "Anyone can read entitlements"
    on public.plan_entitlements for select
    using (true);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- user_memberships  (one row per user)
-- -----------------------------------------------------------------------

create table if not exists public.user_memberships (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null unique references auth.users(id) on delete cascade,
  plan_id         uuid not null references public.membership_plans(id),
  status          text not null default 'active',  -- 'active' | 'cancelled' | 'expired'
  -- Future Stripe columns (nullable until billing is activated):
  stripe_customer_id    text,
  stripe_subscription_id text,
  current_period_start  timestamptz,
  current_period_end    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists user_memberships_user_idx on public.user_memberships(user_id);
create index if not exists user_memberships_plan_idx on public.user_memberships(plan_id);

alter table public.user_memberships enable row level security;

do $$ begin
  create policy "Users read own membership"
    on public.user_memberships for select
    using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Users insert own membership"
    on public.user_memberships for insert
    with check (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

-- No update/delete via client — only service role can change membership

-- -----------------------------------------------------------------------
-- beta_access  (founding-beta override, auditable and expiry-aware)
-- -----------------------------------------------------------------------

create table if not exists public.beta_access (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null unique references auth.users(id) on delete cascade,
  -- Grant the named plan's entitlements regardless of user_memberships.plan_id
  granted_plan_code text not null default 'premier',
  granted_by      uuid references auth.users(id),
  note            text,
  expires_at      timestamptz,            -- null = no expiry
  revoked_at      timestamptz,            -- null = still active
  created_at      timestamptz not null default now()
);

create index if not exists beta_access_user_idx on public.beta_access(user_id);

alter table public.beta_access enable row level security;

do $$ begin
  create policy "Users read own beta access"
    on public.beta_access for select
    using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Updated_at trigger for user_memberships
-- -----------------------------------------------------------------------

create or replace function public.trg_set_user_membership_updated_at()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_memberships_updated_at on public.user_memberships;
create trigger trg_user_memberships_updated_at
  before update on public.user_memberships
  for each row execute function public.trg_set_user_membership_updated_at();

-- -----------------------------------------------------------------------
-- Seed: three canonical plans
-- -----------------------------------------------------------------------

insert into public.membership_plans (code, name, tagline, description, display_order, highlighted, badge_text)
values
  (
    'essential',
    'Essential',
    'Start with verified introductions and everything you need to meet safely.',
    'Everything you need to begin your journey: identity verification, one curated introduction per week, secure messaging, date planning, and safety tools.',
    1, false, null
  ),
  (
    'premier',
    'Premier',
    'For members who want more introductions and deeper matchmaking support.',
    'Up to three curated introductions per week, advanced compatibility insights, expanded location preferences, enhanced date planning, and priority support.',
    2, true, 'Most popular'
  ),
  (
    'signature',
    'Signature',
    'High-touch matchmaking for members who want personalized support.',
    'Everything in Premier plus human-assisted matchmaking, hand-selected introductions, profile consultation, concierge date planning, and post-date support.',
    3, false, 'Coming soon'
  )
on conflict (code) do nothing;

-- -----------------------------------------------------------------------
-- Seed: plan prices (multi-currency, monthly billing)
-- -----------------------------------------------------------------------

insert into public.plan_prices (plan_id, currency, amount_minor, billing_interval, region_code)
select p.id, price.currency, price.amount_minor, price.billing_interval, price.region_code
from public.membership_plans p
cross join (values
  -- Essential: free in all currencies
  ('essential', 'USD', 0,     'month', null),
  ('essential', 'ZAR', 0,     'month', null),
  ('essential', 'GBP', 0,     'month', null),
  ('essential', 'EUR', 0,     'month', null),
  -- Premier
  ('premier',   'USD', 2900,  'month', null),
  ('premier',   'ZAR', 49900, 'month', 'ZA'),
  ('premier',   'GBP', 2400,  'month', 'GB'),
  ('premier',   'EUR', 2900,  'month', null),
  -- Signature
  ('signature', 'USD', 9900,  'month', null),
  ('signature', 'ZAR', 179900,'month', 'ZA'),
  ('signature', 'GBP', 8900,  'month', 'GB'),
  ('signature', 'EUR', 9900,  'month', null)
) as price(plan_code, currency, amount_minor, billing_interval, region_code)
where p.code = price.plan_code
on conflict do nothing;

-- -----------------------------------------------------------------------
-- Seed: entitlements
-- -----------------------------------------------------------------------

insert into public.plan_entitlements (plan_id, key, value_int, value_bool, value_text)
select p.id, e.key, e.value_int, e.value_bool, e.value_text
from public.membership_plans p
cross join (values
  -- Essential
  ('essential', 'introductions_per_week',       1,    null,  null),
  ('essential', 'advanced_compatibility',        null, false, null),
  ('essential', 'expanded_location_preferences', null, false, null),
  ('essential', 'enhanced_date_planning',        null, false, null),
  ('essential', 'priority_matching',             null, false, null),
  ('essential', 'priority_support',              null, false, null),
  ('essential', 'human_matchmaking',             null, false, null),
  ('essential', 'concierge_support',             null, false, null),
  -- Premier
  ('premier',   'introductions_per_week',        3,    null,  null),
  ('premier',   'advanced_compatibility',        null, true,  null),
  ('premier',   'expanded_location_preferences', null, true,  null),
  ('premier',   'enhanced_date_planning',        null, true,  null),
  ('premier',   'priority_matching',             null, true,  null),
  ('premier',   'priority_support',              null, true,  null),
  ('premier',   'human_matchmaking',             null, false, null),
  ('premier',   'concierge_support',             null, false, null),
  -- Signature
  ('signature', 'introductions_per_week',        10,   null,  null),
  ('signature', 'advanced_compatibility',        null, true,  null),
  ('signature', 'expanded_location_preferences', null, true,  null),
  ('signature', 'enhanced_date_planning',        null, true,  null),
  ('signature', 'priority_matching',             null, true,  null),
  ('signature', 'priority_support',              null, true,  null),
  ('signature', 'human_matchmaking',             null, true,  null),
  ('signature', 'concierge_support',             null, true,  null)
) as e(plan_code, key, value_int, value_bool, value_text)
where p.code = e.plan_code
on conflict (plan_id, key) do nothing;

-- -----------------------------------------------------------------------
-- Auto-assign essential plan to existing users without a membership row
-- -----------------------------------------------------------------------

insert into public.user_memberships (user_id, plan_id)
select distinct u.id, p.id
from auth.users u
cross join public.membership_plans p
where p.code = 'essential'
  and not exists (
    select 1 from public.user_memberships um where um.user_id = u.id
  )
on conflict (user_id) do nothing;
