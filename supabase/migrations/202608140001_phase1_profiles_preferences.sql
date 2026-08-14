create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  first_name text not null,
  last_name text,
  date_of_birth date,
  gender text check (gender in ('woman','man','non_binary')),
  nationality text,
  country text,
  city text,
  suburb text,
  languages text[] not null default '{}',
  about text,
  relationship_intention text check (relationship_intention in ('serious','marriage','open_to_marriage','companionship','undecided')),
  family jsonb not null default '{}'::jsonb,
  lifestyle jsonb not null default '{}'::jsonb,
  values text[] not null default '{}',
  interests text[] not null default '{}',
  personality jsonb not null default '{}'::jsonb,
  photos text[] not null default '{}',
  professional jsonb not null default '{}'::jsonb,
  completeness int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.professional_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  profession text,
  industry text,
  education text,
  qualification text,
  career_level text,
  employer text,
  employer_public boolean not null default false,
  linkedin_url text,
  years_experience int check (years_experience >= 0 and years_experience <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  age_range int[] not null default '{18,45}',
  gender_preference text[] not null default '{}',
  relationship_intention text[] not null default '{}',
  max_distance_km int not null default 100,
  geographic_mode text not null default 'local' check (geographic_mode in ('local','countrywide','diaspora','relocation')),
  nationality jsonb,
  religion jsonb,
  education jsonb,
  profession jsonb,
  lifestyle jsonb,
  family_plans jsonb,
  children jsonb,
  smoking jsonb,
  drinking jsonb,
  values jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_user_id_idx on public.profiles(user_id);
create index if not exists professional_profiles_user_id_idx on public.professional_profiles(user_id);
create index if not exists preferences_user_id_idx on public.preferences(user_id);

alter table public.profiles enable row level security;
alter table public.professional_profiles enable row level security;
alter table public.preferences enable row level security;

create policy "Profiles are readable by owner only"
on public.profiles
for select
using (auth.uid() = user_id);

create policy "Profiles are writable by owner only"
on public.profiles
for insert with check (auth.uid() = user_id);

create policy "Profiles can be updated by owner only"
on public.profiles
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Professional profiles are readable by owner only"
on public.professional_profiles
for select
using (auth.uid() = user_id);

create policy "Professional profiles are writable by owner only"
on public.professional_profiles
for insert with check (auth.uid() = user_id);

create policy "Professional profiles can be updated by owner only"
on public.professional_profiles
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Preferences are readable by owner only"
on public.preferences
for select
using (auth.uid() = user_id);

create policy "Preferences are writable by owner only"
on public.preferences
for insert with check (auth.uid() = user_id);

create policy "Preferences can be updated by owner only"
on public.preferences
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
