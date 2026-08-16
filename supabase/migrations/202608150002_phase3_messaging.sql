-- Phase 3: Messaging
--
-- Architecture:
--   introductions (mutual_at set) → one conversation (idempotent) → messages
--
-- Authorization model:
--   - A conversation ONLY exists when the linked introduction has status='mutual'
--   - Only the two participants may read/send messages
--   - RLS enforces this independently of the FastAPI layer
--   - Service role used only for conversation creation (system op on mutual match)
--   - All message reads/writes use user-scoped client (RLS enforced)
--
-- NOTE: All RLS policies are defined AFTER all tables are created to avoid
-- forward-reference errors in DO blocks.

-- -----------------------------------------------------------------------
-- Conversations
-- -----------------------------------------------------------------------

create table if not exists public.conversations (
  id               uuid primary key default gen_random_uuid(),
  introduction_id  uuid not null unique references public.introductions(id) on delete cascade,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz
);

create index if not exists conversations_last_message_idx
  on public.conversations(last_message_at desc);

alter table public.conversations enable row level security;

-- -----------------------------------------------------------------------
-- Conversation members
-- -----------------------------------------------------------------------

create table if not exists public.conversation_members (
  conversation_id  uuid not null references public.conversations(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  joined_at        timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists conversation_members_user_idx
  on public.conversation_members(user_id);
create index if not exists conversation_members_conv_idx
  on public.conversation_members(conversation_id);

alter table public.conversation_members enable row level security;

-- -----------------------------------------------------------------------
-- Messages
-- -----------------------------------------------------------------------

create table if not exists public.messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.conversations(id) on delete cascade,
  sender_id        uuid not null references auth.users(id) on delete cascade,
  body             text not null check (length(body) between 1 and 4000),
  image_url        text check (image_url is null or length(image_url) <= 2000),
  sent_at          timestamptz not null default now(),
  deleted_by_sender boolean not null default false
);

create index if not exists messages_conversation_idx
  on public.messages(conversation_id, sent_at desc);
create index if not exists messages_sender_idx
  on public.messages(sender_id);

alter table public.messages enable row level security;

-- -----------------------------------------------------------------------
-- Message reads (read receipts)
-- -----------------------------------------------------------------------

create table if not exists public.message_reads (
  message_id  uuid not null references public.messages(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  read_at     timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists message_reads_user_idx
  on public.message_reads(user_id);

alter table public.message_reads enable row level security;

-- -----------------------------------------------------------------------
-- RLS policies (defined after all tables exist to avoid forward refs)
-- -----------------------------------------------------------------------

-- conversations: participants only
do $$ begin
  create policy "Participants read own conversations"
    on public.conversations for select
    using (
      exists (
        select 1 from public.conversation_members cm
        where cm.conversation_id = conversations.id
          and cm.user_id = auth.uid()
      )
    );
exception when duplicate_object then null;
end $$;

-- conversation_members: own rows only
do $$ begin
  create policy "Members read own memberships"
    on public.conversation_members for select
    using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

-- messages: participants read
do $$ begin
  create policy "Participants read conversation messages"
    on public.messages for select
    using (
      exists (
        select 1 from public.conversation_members cm
        where cm.conversation_id = messages.conversation_id
          and cm.user_id = auth.uid()
      )
    );
exception when duplicate_object then null;
end $$;

-- messages: participants insert as themselves only
do $$ begin
  create policy "Participants insert own messages"
    on public.messages for insert
    with check (
      auth.uid() = sender_id
      and exists (
        select 1 from public.conversation_members cm
        where cm.conversation_id = messages.conversation_id
          and cm.user_id = auth.uid()
      )
    );
exception when duplicate_object then null;
end $$;

-- message_reads: own receipts only
do $$ begin
  create policy "Members read own receipts"
    on public.message_reads for select
    using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  create policy "Members insert own receipts"
    on public.message_reads for insert
    with check (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

-- -----------------------------------------------------------------------
-- Function: ensure_conversation(introduction_id)
--
-- Idempotent — returns existing or creates new conversation.
-- Validates introduction is mutual before creating.
-- Called by FastAPI via service role.
-- -----------------------------------------------------------------------

create or replace function public.ensure_conversation(p_introduction_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conversation_id uuid;
  v_user_a_id uuid;
  v_user_b_id uuid;
  v_status text;
begin
  select user_a_id, user_b_id, status::text
    into v_user_a_id, v_user_b_id, v_status
    from public.introductions
   where id = p_introduction_id;

  if not found then
    raise exception 'Introduction % not found', p_introduction_id;
  end if;

  if v_status != 'mutual' then
    raise exception 'Introduction % is not mutual (status: %)', p_introduction_id, v_status;
  end if;

  -- Idempotent: return existing conversation if any
  select id into v_conversation_id
    from public.conversations
   where introduction_id = p_introduction_id;

  if found then
    return v_conversation_id;
  end if;

  insert into public.conversations (introduction_id)
  values (p_introduction_id)
  returning id into v_conversation_id;

  insert into public.conversation_members (conversation_id, user_id)
  values
    (v_conversation_id, v_user_a_id),
    (v_conversation_id, v_user_b_id);

  return v_conversation_id;
end;
$$;

-- -----------------------------------------------------------------------
-- Trigger: keep conversations.last_message_at current
-- -----------------------------------------------------------------------

create or replace function public.trg_update_last_message_at()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.conversations
     set last_message_at = new.sent_at
   where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists trg_messages_update_conversation on public.messages;
create trigger trg_messages_update_conversation
  after insert on public.messages
  for each row execute function public.trg_update_last_message_at();

-- -----------------------------------------------------------------------
-- Enable Supabase Realtime for messages
-- -----------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
exception when others then null;
end;
$$;
