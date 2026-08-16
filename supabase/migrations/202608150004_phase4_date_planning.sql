-- Phase 4: Date Planning
--
-- Architecture:
--   conversation (mutual) → date_plan → both submit date_preferences (private)
--   → backend generates date_options (~3) → one proposes → other confirms
--   → completed → private per-user date_feedback
--
-- Privacy invariants:
--   - date_preferences rows are private: RLS only allows the owning user to read them.
--     The backend service role reads both rows to compute overlap; it never returns
--     the other person's raw preferences to a client.
--   - date_feedback rows are private: only the author can ever read their own row.
--     The other participant and strangers cannot access them even via service role —
--     FastAPI enforces this explicitly.
--   - No exact home/residential coordinates are stored. max_travel_km is a radius
--     preference only; the general meeting area is derived from city-level data.
--   - Block/unmatch rules are inherited: the date_plans router checks the same
--     check_pair_not_blocked() and introduction.status == 'mutual' guards.
--
-- NOTE: All tables created first, RLS policies after (avoids forward-reference errors).

-- -----------------------------------------------------------------------
-- Enum types
-- -----------------------------------------------------------------------

do $$ begin
  create type date_plan_status_enum as enum (
    'drafting',
    'preferences_submitted',
    'recommended',
    'proposed',
    'confirmed',
    'completed',
    'cancelled'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type date_activity_enum as enum (
    'dinner', 'lunch', 'coffee', 'drinks',
    'outdoor', 'culture', 'sport', 'entertainment', 'other'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type date_atmosphere_enum as enum (
    'casual', 'cosy', 'upscale', 'lively', 'quiet', 'adventurous'
  );
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Venues (seeded catalog — no real Places API yet)
-- -----------------------------------------------------------------------

create table if not exists public.venues (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null,
  city                    text not null,
  country                 text not null,
  area                    text,                          -- neighbourhood / general area (never exact address)
  activity_type           date_activity_enum not null,
  atmosphere              date_atmosphere_enum[] not null default '{}',
  estimated_cost_min      int,                           -- per person, local currency cents
  estimated_cost_max      int,
  currency                text not null default 'USD',
  tags                    text[] not null default '{}',
  active                  boolean not null default true,
  created_at              timestamptz not null default now()
);

create index if not exists venues_city_idx      on public.venues(city);
create index if not exists venues_activity_idx  on public.venues(activity_type);

-- No RLS on venues — it's a public read-only catalog
alter table public.venues enable row level security;

do $$ begin
  create policy "Anyone can read active venues"
    on public.venues for select
    using (active = true);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Date plans (one per conversation)
-- -----------------------------------------------------------------------

create table if not exists public.date_plans (
  id                  uuid primary key default gen_random_uuid(),
  conversation_id     uuid not null unique references public.conversations(id) on delete cascade,
  initiated_by        uuid not null references auth.users(id),
  status              date_plan_status_enum not null default 'drafting',
  proposed_option_id  uuid,                              -- FK added after date_options created
  proposed_by         uuid references auth.users(id),
  proposed_at         timestamptz,
  confirmed_at        timestamptz,
  scheduled_for       timestamptz,                       -- agreed date/time (UTC)
  completed_at        timestamptz,
  cancelled_at        timestamptz,
  cancel_reason       text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists date_plans_conversation_idx on public.date_plans(conversation_id);
create index if not exists date_plans_status_idx       on public.date_plans(status);

alter table public.date_plans enable row level security;

-- -----------------------------------------------------------------------
-- Date preferences (one per user per plan — private until backend combines)
-- -----------------------------------------------------------------------

create table if not exists public.date_preferences (
  id                  uuid primary key default gen_random_uuid(),
  plan_id             uuid not null references public.date_plans(id) on delete cascade,
  user_id             uuid not null references auth.users(id) on delete cascade,
  activity_types      date_activity_enum[] not null default '{}',
  atmosphere          date_atmosphere_enum[] not null default '{}',
  budget_min          int not null default 0,            -- per person, local currency cents
  budget_max          int not null default 10000,
  currency            text not null default 'USD',
  availability        jsonb not null default '[]',       -- [{date, time_from, time_to}]
  max_travel_km       int not null default 15,
  notes               text,
  submitted_at        timestamptz not null default now(),
  unique (plan_id, user_id)
);

create index if not exists date_preferences_plan_idx on public.date_preferences(plan_id);

alter table public.date_preferences enable row level security;

-- -----------------------------------------------------------------------
-- Date options (backend-generated recommendations, 1-3 per plan)
-- -----------------------------------------------------------------------

create table if not exists public.date_options (
  id                  uuid primary key default gen_random_uuid(),
  plan_id             uuid not null references public.date_plans(id) on delete cascade,
  venue_id            uuid references public.venues(id),
  display_name        text not null,
  area                text not null,                     -- general meeting area, never exact address
  activity_type       date_activity_enum not null,
  atmosphere          date_atmosphere_enum[] not null default '{}',
  estimated_cost_min  int,
  estimated_cost_max  int,
  currency            text not null default 'USD',
  scheduled_for       timestamptz,                       -- suggested slot from overlap
  rationale           text,                              -- why this was recommended (human-readable)
  rank                int not null default 1,
  created_at          timestamptz not null default now()
);

create index if not exists date_options_plan_idx on public.date_options(plan_id);

alter table public.date_options enable row level security;

-- -----------------------------------------------------------------------
-- Date feedback (strictly private — only author can read)
-- -----------------------------------------------------------------------

create table if not exists public.date_feedback (
  id                  uuid primary key default gen_random_uuid(),
  plan_id             uuid not null references public.date_plans(id) on delete cascade,
  user_id             uuid not null references auth.users(id) on delete cascade,
  overall_rating      int not null check (overall_rating between 1 and 5),
  would_meet_again    boolean,
  venue_rating        int check (venue_rating between 1 and 5),
  notes               text check (notes is null or length(notes) <= 2000),
  submitted_at        timestamptz not null default now(),
  unique (plan_id, user_id)
);

create index if not exists date_feedback_plan_idx on public.date_feedback(plan_id);

alter table public.date_feedback enable row level security;

-- -----------------------------------------------------------------------
-- Add proposed_option_id FK now that date_options exists
-- -----------------------------------------------------------------------

do $$ begin
  alter table public.date_plans
    add constraint date_plans_proposed_option_fk
    foreign key (proposed_option_id) references public.date_options(id);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- RLS policies (all after table creation)
-- -----------------------------------------------------------------------

-- date_plans: participants in the linked conversation
do $$ begin
  create policy "Participants read own date plans"
    on public.date_plans for select
    using (
      exists (
        select 1 from public.conversation_members cm
        where cm.conversation_id = date_plans.conversation_id
          and cm.user_id = auth.uid()
      )
    );
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Participants insert date plans"
    on public.date_plans for insert
    with check (
      auth.uid() = initiated_by
      and exists (
        select 1 from public.conversation_members cm
        where cm.conversation_id = date_plans.conversation_id
          and cm.user_id = auth.uid()
      )
    );
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Participants update date plans"
    on public.date_plans for update
    using (
      exists (
        select 1 from public.conversation_members cm
        where cm.conversation_id = date_plans.conversation_id
          and cm.user_id = auth.uid()
      )
    );
exception when duplicate_object then null;
end $$;

-- date_preferences: only the owning user (strictly private)
do $$ begin
  create policy "Users read own preferences"
    on public.date_preferences for select
    using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Users insert own preferences"
    on public.date_preferences for insert
    with check (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Users update own preferences"
    on public.date_preferences for update
    using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

-- date_options: participants in the linked plan's conversation
do $$ begin
  create policy "Participants read date options"
    on public.date_options for select
    using (
      exists (
        select 1 from public.date_plans dp
        join public.conversation_members cm on cm.conversation_id = dp.conversation_id
        where dp.id = date_options.plan_id
          and cm.user_id = auth.uid()
      )
    );
exception when duplicate_object then null;
end $$;

-- date_feedback: strictly author-only (not even the other participant)
do $$ begin
  create policy "Users read own feedback only"
    on public.date_feedback for select
    using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Users insert own feedback"
    on public.date_feedback for insert
    with check (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Trigger: keep date_plans.updated_at current
-- -----------------------------------------------------------------------

create or replace function public.trg_set_date_plan_updated_at()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_date_plans_updated_at on public.date_plans;
create trigger trg_date_plans_updated_at
  before update on public.date_plans
  for each row execute function public.trg_set_date_plan_updated_at();

-- -----------------------------------------------------------------------
-- Seed: venue catalog (Zimbabwe-centric for test accounts, plus generic)
-- -----------------------------------------------------------------------

insert into public.venues (name, city, country, area, activity_type, atmosphere, estimated_cost_min, estimated_cost_max, currency, tags)
values
  ('Amanzi Restaurant',        'Harare',     'Zimbabwe', 'Borrowdale',        'dinner',        '{cosy,upscale}',          3500, 8000,  'ZWL', '{restaurant,african}'),
  ('The Boma',                 'Harare',     'Zimbabwe', 'Newlands',          'dinner',        '{lively,upscale}',        4000, 10000, 'ZWL', '{restaurant,buffet,african}'),
  ('Avondale Flea Market',     'Harare',     'Zimbabwe', 'Avondale',          'outdoor',       '{casual,lively}',         500,  2000,  'ZWL', '{market,outdoor}'),
  ('Greenwood Park Café',      'Harare',     'Zimbabwe', 'Greenwood',         'coffee',        '{casual,quiet}',          800,  2000,  'ZWL', '{cafe,relaxed}'),
  ('Pariah State Bar',         'Harare',     'Zimbabwe', 'Borrowdale Brooke', 'drinks',        '{lively,casual}',         1500, 4000,  'ZWL', '{bar,cocktails}'),
  ('Shearwater Adventures',    'Victoria Falls','Zimbabwe','Victoria Falls',  'outdoor',       '{adventurous,casual}',    8000, 20000, 'ZWL', '{adventure,nature}'),
  ('The Potato Pot',           'Bulawayo',   'Zimbabwe', 'City Centre',       'lunch',         '{casual,cosy}',           1200, 3000,  'ZWL', '{restaurant}'),
  ('Noma Coffee',              'Cape Town',  'South Africa','De Waterkant',   'coffee',        '{quiet,cosy}',            8000, 15000, 'ZAR', '{cafe,specialty-coffee}'),
  ('Harbour House',            'Cape Town',  'South Africa','V&A Waterfront', 'dinner',        '{upscale,cosy}',         30000, 70000, 'ZAR', '{seafood,waterfront}'),
  ('Kirstenbosch Gardens',     'Cape Town',  'South Africa','Newlands',       'outdoor',       '{casual,quiet}',          5000, 5000,  'ZAR', '{nature,gardens}'),
  ('The Rooftop',              'Johannesburg','South Africa','Maboneng',      'drinks',        '{lively,upscale}',       15000, 30000, 'ZAR', '{rooftop,cocktails}'),
  ('Moyo Melrose Arch',        'Johannesburg','South Africa','Melrose Arch',  'dinner',        '{lively,upscale}',       25000, 60000, 'ZAR', '{african,restaurant}'),
  ('Sky Lounge Nairobi',       'Nairobi',    'Kenya',    'Westlands',         'drinks',        '{upscale,lively}',       1500, 3500,  'KES', '{cocktails,rooftop}'),
  ('Talisman Restaurant',      'Nairobi',    'Kenya',    'Karen',             'dinner',        '{cosy,upscale}',         3500, 7000,  'KES', '{restaurant,garden}'),
  ('Karura Forest',            'Nairobi',    'Kenya',    'Muthaiga',          'outdoor',       '{casual,adventurous}',   500,  1000,  'KES', '{nature,walking}'),
  ('Artcaffe',                 'Nairobi',    'Kenya',    'Westgate',          'coffee',        '{casual,cosy}',          800,  2000,  'KES', '{cafe}'),
  ('Terrassen',                'London',     'UK',       'South Bank',        'drinks',        '{casual,lively}',        1200, 2500,  'GBP', '{bar,river-view}'),
  ('Dishoom Shoreditch',       'London',     'UK',       'Shoreditch',        'dinner',        '{lively,cosy}',          3000, 6000,  'GBP', '{indian,restaurant}'),
  ('Hike Hampstead Heath',     'London',     'UK',       'Hampstead',         'outdoor',       '{casual,quiet}',         0,    500,   'GBP', '{nature,walking,free}'),
  ('Monmouth Coffee',          'London',     'UK',       'Borough Market',    'coffee',        '{cosy,casual}',          400,  900,   'GBP', '{cafe,specialty-coffee}'),
  ('Le Marais Walk & Coffee',  'Paris',      'France',   'Le Marais',         'coffee',        '{casual,cosy}',          600,  1400,  'EUR', '{cafe,sightseeing}'),
  ('Septime',                  'Paris',      'France',   '11th Arrondissement','dinner',       '{upscale,cosy}',         6000, 12000, 'EUR', '{french,restaurant}'),
  ('Brooklyn Roasting Co',     'New York',   'USA',      'DUMBO',             'coffee',        '{casual,cosy}',          700,  1500,  'USD', '{cafe}'),
  ('Lilia',                    'New York',   'USA',      'Williamsburg',      'dinner',        '{upscale,cosy}',         5000, 10000, 'USD', '{italian,restaurant}'),
  ('The High Line',            'New York',   'USA',      'Chelsea',           'outdoor',       '{casual,adventurous}',   0,    0,     'USD', '{outdoor,free,walking}'),
  ('Observatory',              'New York',   'USA',      'Brooklyn',          'drinks',        '{lively,upscale}',       2000, 5000,  'USD', '{cocktails,bar}')
on conflict do nothing;
