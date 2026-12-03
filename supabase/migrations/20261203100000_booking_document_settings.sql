-- Studio signature and signer name printed on booking quotes / confirmations.
-- Admin only: unlike booking_payment_settings this is never readable by guests.
create table if not exists public.booking_document_settings (
  id text primary key default 'main',
  signer_name text not null default '',
  signer_role text not null default 'Đại diện studio',
  signature_data text not null default '',
  updated_at timestamptz not null default now(),
  constraint booking_document_settings_single check (id = 'main'),
  constraint booking_document_signature_image check (
    signature_data = '' or signature_data like 'data:image/png;base64,%'
  ),
  constraint booking_document_signature_size check (length(signature_data) <= 600000),
  constraint booking_document_signer_length check (length(signer_name) <= 120 and length(signer_role) <= 120)
);

alter table public.booking_document_settings enable row level security;

drop policy if exists "admin manage booking document settings" on public.booking_document_settings;
create policy "admin manage booking document settings"
on public.booking_document_settings
for all
to authenticated
using (public.is_gallery_admin())
with check (public.is_gallery_admin());

revoke all on public.booking_document_settings from anon;
