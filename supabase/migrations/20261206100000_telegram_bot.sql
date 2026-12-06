-- Telegram bot: remembers which notifications were already sent (so guests
-- cannot flood the chat) and small per-chat state such as the last ledger
-- entry, for "/hoantac". Only the server (service role) touches it.
create table if not exists public.telegram_notify_log (
  key text primary key,
  value text not null default '',
  sent_at timestamptz not null default now(),
  constraint telegram_notify_log_size check (length(key) <= 200 and length(value) <= 500)
);

alter table public.telegram_notify_log enable row level security;
revoke all on public.telegram_notify_log from anon, authenticated;
