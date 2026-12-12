-- SmartDine Voice — Initial Supabase PostgreSQL Schema
-- Matches Section 3 of SMARTDINE_SPEC.md with RLS & Supabase Realtime enabled

create extension if not exists pgcrypto;

-- 1. Menu items table
create table if not exists public.menu_items (
  id text primary key,
  name text not null,
  aliases text[] not null default '{}',
  price double precision not null check (price >= 0),
  category text not null,
  contains text[] not null default '{}',
  valid_modifiers text[] not null default '{}',
  available boolean not null default true
);

-- 2. Tickets table
create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  table_number integer not null check (table_number > 0),
  status text not null check (status in ('draft', 'sent', 'in_progress', 'ready', 'closed')),
  waiter_name text not null,
  raw_transcript text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision >= 1)
);

-- 3. Ticket items table
create table if not exists public.ticket_items (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  menu_item_id text not null references public.menu_items(id),
  quantity integer not null check (quantity > 0),
  modifiers text[] not null default '{}',
  item_status text not null check (
    item_status in ('new', 'acknowledged', 'preparing', 'ready', 'removed', 'cannot_make')
  ),
  is_changed boolean not null default false,
  change_note text
);

-- 4. Ticket events table
create table if not exists public.ticket_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  ticket_item_id uuid references public.ticket_items(id) on delete set null,
  type text not null check (
    type in ('sent', 'edited', 'acknowledged', 'cannot_make', 'already_started', 'ready', 'removed')
  ),
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_tickets_status on public.tickets(status);
create unique index if not exists idx_tickets_one_active_per_table
  on public.tickets(table_number)
  where status in ('sent', 'in_progress', 'ready');
create index if not exists idx_ticket_items_ticket_id on public.ticket_items(ticket_id);
create index if not exists idx_ticket_events_ticket_id on public.ticket_events(ticket_id);

-- Automatic updated_at timestamp on tickets
create or replace function public.set_tickets_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_tickets_updated_at on public.tickets;
create trigger trg_tickets_updated_at
  before update on public.tickets
  for each row
  execute function public.set_tickets_updated_at();

-- Role grants required alongside RLS policies
-- (PostgreSQL checks table GRANTs before evaluating RLS policies)
grant usage on schema public to anon, authenticated, service_role;

grant select on public.menu_items, public.tickets, public.ticket_items, public.ticket_events
  to anon, authenticated;

grant all on public.menu_items, public.tickets, public.ticket_items, public.ticket_events
  to service_role;

-- Row Level Security (RLS)
-- Frontend uses the publishable/anon key for read + Realtime subscriptions only.
-- All mutations (writes) go through the Express backend using SUPABASE_SERVICE_ROLE_KEY.
alter table public.menu_items enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_items enable row level security;
alter table public.ticket_events enable row level security;

drop policy if exists "Allow public read of menu_items" on public.menu_items;
create policy "Allow public read of menu_items"
  on public.menu_items
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow public read of tickets" on public.tickets;
create policy "Allow public read of tickets"
  on public.tickets
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow public read of ticket_items" on public.ticket_items;
create policy "Allow public read of ticket_items"
  on public.ticket_items
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow public read of ticket_events" on public.ticket_events;
create policy "Allow public read of ticket_events"
  on public.ticket_events
  for select
  to anon, authenticated
  using (true);

-- Full replica identity ensures UPDATE/DELETE Realtime payloads include full row data
alter table public.menu_items replica identity full;
alter table public.tickets replica identity full;
alter table public.ticket_items replica identity full;

-- Add tables to Supabase Realtime publication idempotently
do $$
declare
  tbl text;
begin
  foreach tbl in array array['menu_items', 'tickets', 'ticket_items', 'ticket_events']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end
$$;
