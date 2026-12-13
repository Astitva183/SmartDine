-- SmartDine: diner-facing AI ordering
--
-- The waiter is replaced by an AI food assistant on the diner's own phone:
-- scan the table QR -> pick a language -> ask the assistant -> build a cart -> place
-- the order -> the kitchen display gets the ticket -> track it -> digital bill ->
-- feedback -> optional WhatsApp loyalty. Staff are called in for anything the
-- assistant should not handle (severe allergies, payment, help at the table).
--
-- Safe to run more than once. Run it in the Supabase SQL editor after 001.

-- 1. Menu: what a diner needs to understand a dish
alter table public.menu_items add column if not exists description text not null default '';
alter table public.menu_items add column if not exists ingredients text[] not null default '{}';
alter table public.menu_items add column if not exists preparation text not null default '';
alter table public.menu_items add column if not exists spice_level smallint not null default 1
  check (spice_level between 0 and 2);            -- 0 mild, 1 medium, 2 hot
alter table public.menu_items add column if not exists is_veg boolean not null default true;
alter table public.menu_items add column if not exists protein_level smallint not null default 1
  check (protein_level between 0 and 3);
alter table public.menu_items add column if not exists tags text[] not null default '{}';  -- e.g. karnataka, breakfast, light

-- 2. Tables and their QR codes
create table if not exists public.dining_tables (
  table_number integer primary key check (table_number > 0),
  label text not null default '',
  qr_token text not null unique default encode(gen_random_bytes(9), 'hex'),
  active boolean not null default true
);

insert into public.dining_tables (table_number, label)
select n, 'Table ' || n from generate_series(1, 12) as n
on conflict (table_number) do nothing;

-- 3. A table session: everyone at the table shares one cart until the bill is settled
create table if not exists public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  table_number integer not null references public.dining_tables(table_number),
  language text not null default 'en' check (language in ('en', 'hi', 'kn', 'ta', 'te', 'ml')),
  status text not null default 'open' check (status in ('open', 'ordered', 'closed')),
  cart jsonb not null default '[]'::jsonb,          -- [{line_id, menu_item_id, quantity, modifiers}]
  order_note text not null default '',
  preferences jsonb not null default '{}'::jsonb,   -- {veg_only, avoid[], max_spice, budget}
  ticket_id uuid references public.tickets(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);

create unique index if not exists idx_table_sessions_one_live_per_table
  on public.table_sessions(table_number)
  where status in ('open', 'ordered');

drop trigger if exists trg_table_sessions_updated_at on public.table_sessions;
create trigger trg_table_sessions_updated_at
  before update on public.table_sessions
  for each row
  execute function public.set_tickets_updated_at();

-- 4. The assistant conversation (also feeds the restaurant's insights)
create table if not exists public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.table_sessions(id) on delete cascade,
  role text not null check (role in ('diner', 'assistant')),
  content text not null,
  language text not null default 'en',
  intent text,
  recommended text[] not null default '{}',
  via text not null default 'text' check (via in ('text', 'voice', 'chip')),
  created_at timestamptz not null default now()
);
create index if not exists idx_assistant_messages_session on public.assistant_messages(session_id, created_at);

-- 5. Tickets now come from diners as well as staff
alter table public.tickets add column if not exists source text not null default 'staff'
  check (source in ('staff', 'diner_ai'));
alter table public.tickets add column if not exists session_id uuid references public.table_sessions(id) on delete set null;
alter table public.tickets add column if not exists order_code text;
alter table public.tickets add column if not exists order_note text not null default '';
alter table public.tickets add column if not exists served_at timestamptz;   -- staff brought it to the table
alter table public.tickets add column if not exists closed_at timestamptz;

-- 6. Feedback after the meal
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  session_id uuid references public.table_sessions(id) on delete set null,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '',
  language text not null default 'en',
  created_at timestamptz not null default now()
);
create unique index if not exists idx_feedback_one_per_ticket on public.feedback(ticket_id);

-- 7. Calling a person: water, the bill, help, or an allergy check
create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  table_number integer not null,
  session_id uuid references public.table_sessions(id) on delete set null,
  kind text not null check (kind in ('call_staff', 'water', 'bill', 'allergy_check', 'cutlery', 'other')),
  note text not null default '',
  status text not null default 'open' check (status in ('open', 'acknowledged', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_service_requests_status on public.service_requests(status, created_at);

drop trigger if exists trg_service_requests_updated_at on public.service_requests;
create trigger trg_service_requests_updated_at
  before update on public.service_requests
  for each row
  execute function public.set_tickets_updated_at();

-- 8. Voluntary WhatsApp loyalty: only with explicit consent, one row per phone
create table if not exists public.loyalty_members (
  phone text primary key check (phone ~ '^\+[1-9][0-9]{7,14}$'),   -- E.164
  name text not null default '',
  whatsapp_opt_in boolean not null default false,
  consent_at timestamptz,
  points integer not null default 0 check (points >= 0),
  visits integer not null default 0 check (visits >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.loyalty_links (
  ticket_id uuid primary key references public.tickets(id) on delete cascade,
  phone text not null references public.loyalty_members(phone) on delete cascade,
  points_awarded integer not null default 0,
  created_at timestamptz not null default now()
);

-- Grants and RLS.
-- The browser may read the menu, tickets and service requests (for the kitchen and
-- staff screens' realtime feeds). Sessions, conversations, feedback and loyalty hold
-- diner data: no browser access at all, only through the Express API.
grant select on public.service_requests to anon, authenticated;
grant all on public.dining_tables, public.table_sessions, public.assistant_messages,
  public.feedback, public.service_requests, public.loyalty_members, public.loyalty_links
  to service_role;

alter table public.dining_tables enable row level security;
alter table public.table_sessions enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.feedback enable row level security;
alter table public.service_requests enable row level security;
alter table public.loyalty_members enable row level security;
alter table public.loyalty_links enable row level security;

-- dining_tables has RLS on and no policy: the QR tokens printed on tables are never
-- readable from the browser.

drop policy if exists "Allow public read of service_requests" on public.service_requests;
create policy "Allow public read of service_requests"
  on public.service_requests for select to anon, authenticated using (true);

alter table public.service_requests replica identity full;
alter table public.table_sessions replica identity full;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['service_requests']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end
$$;
