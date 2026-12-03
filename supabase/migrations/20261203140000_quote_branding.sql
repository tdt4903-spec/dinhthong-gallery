-- Branding for the quote sheet: uploaded logo, accent colour, tagline, address.
alter table public.booking_document_settings
  add column if not exists quote_logo text not null default '',
  add column if not exists quote_accent text not null default '#1f4d3d',
  add column if not exists quote_tagline text not null default '',
  add column if not exists quote_address text not null default '';

alter table public.booking_document_settings
  drop constraint if exists booking_document_quote_logo_image,
  add constraint booking_document_quote_logo_image check (
    quote_logo = '' or (quote_logo like 'data:image/png;base64,%' and length(quote_logo) <= 700000)
  ),
  drop constraint if exists booking_document_quote_accent_hex,
  add constraint booking_document_quote_accent_hex check (quote_accent ~ '^#[0-9a-fA-F]{6}$'),
  drop constraint if exists booking_document_quote_text_size,
  add constraint booking_document_quote_text_size check (length(quote_tagline) <= 200 and length(quote_address) <= 300);
