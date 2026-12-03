-- Price quotes the studio writes for customers ("Báo giá" tab). Kept apart
-- from booking_requests: a quote is only stored here, never becomes a booking.
create table if not exists public.booking_quotes (
  id uuid primary key default gen_random_uuid(),
  code text not null default '',
  recipient text not null default 'Quý khách hàng',
  customer_phone text not null default '',
  intro text not null default '',
  items jsonb not null default '[]'::jsonb,
  notes text not null default '',
  total bigint not null default 0,
  quote_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_quotes_items_array check (jsonb_typeof(items) = 'array'),
  constraint booking_quotes_items_size check (jsonb_array_length(items) <= 100),
  constraint booking_quotes_total_valid check (total >= 0 and total <= 9007199254740991),
  constraint booking_quotes_text_size check (
    length(code) <= 40 and length(recipient) <= 300 and length(customer_phone) <= 40
    and length(intro) <= 2000 and length(notes) <= 4000
  )
);

create index if not exists booking_quotes_created_idx on public.booking_quotes (created_at desc);

alter table public.booking_quotes enable row level security;

drop policy if exists "admin manage booking quotes" on public.booking_quotes;
create policy "admin manage booking quotes"
on public.booking_quotes
for all
to authenticated
using (public.is_gallery_admin())
with check (public.is_gallery_admin());

revoke all on public.booking_quotes from anon;

-- Company block printed at the top of every quote.
alter table public.booking_document_settings
  add column if not exists quote_company text not null default 'DINH THONG PRODUCTIONS',
  add column if not exists quote_phone text not null default '',
  add column if not exists quote_email text not null default '',
  add column if not exists quote_intro text not null default '',
  add column if not exists quote_notes text not null default '';
