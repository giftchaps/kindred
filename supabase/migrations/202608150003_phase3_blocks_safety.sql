-- Phase 3 safety: user blocks
--
-- Design:
--   blocker_id blocks target_id.
--   Either direction of a block prevents messaging between the pair.
--   RLS: users can only see their own block rows (both directions checked in FastAPI).
--   FastAPI is the enforcement boundary for the "blocked pair cannot message" rule;
--   RLS provides defence-in-depth on the blocks table itself.
--
-- Unmatch = flip introduction.status to 'declined'; the existing mutual guard in
-- send_message already handles that case (status != 'mutual' → 409).
--
-- Suspended users: member_status.account_status = 'suspended' already exists in the
-- enum. FastAPI checks this in send_message before allowing inserts.

create table if not exists public.user_blocks (
  id          uuid primary key default gen_random_uuid(),
  blocker_id  uuid not null references auth.users(id) on delete cascade,
  target_id   uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (blocker_id, target_id)
);

create index if not exists user_blocks_blocker_idx on public.user_blocks(blocker_id);
create index if not exists user_blocks_target_idx  on public.user_blocks(target_id);

alter table public.user_blocks enable row level security;

-- Users see only blocks they created (not blocks others placed on them)
do $$ begin
  create policy "Users manage own blocks"
    on public.user_blocks for all
    using  (auth.uid() = blocker_id)
    with check (auth.uid() = blocker_id);
exception when duplicate_object then null;
end $$;
