// Minimal Telegram Bot API client for the studio's notification bot.
// Env: TELEGRAM_BOT_TOKEN (from @BotFather) and TELEGRAM_CHAT_ID (comma list
// of chats allowed to receive alerts and use commands).
import { createHash } from 'node:crypto'
import { getAdminClient } from '@/lib/admin-auth'

export type InlineButton = { text: string; callback_data?: string; url?: string }
export type InlineKeyboard = { inline_keyboard: InlineButton[][] }

export const telegramToken = () => (process.env.TELEGRAM_BOT_TOKEN || '').trim()

export const telegramChatIds = () =>
  (process.env.TELEGRAM_CHAT_ID || '')
    .split(/[\s,]+/)
    .map((id) => id.trim())
    .filter(Boolean)

export const isTelegramConfigured = () => Boolean(telegramToken() && telegramChatIds().length)

export const isAllowedChat = (chatId: number | string) => telegramChatIds().includes(String(chatId))

/** Secret Telegram echoes on every webhook call; derived so no extra env var is needed. */
export const telegramWebhookSecret = () => {
  const token = telegramToken()
  return token ? createHash('sha256').update(`dt-webhook:${token}`).digest('hex').slice(0, 48) : ''
}

export const tgEscape = (value: unknown) =>
  String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export async function telegramApi<T = unknown>(method: string, body: Record<string, unknown>): Promise<T | null> {
  const token = telegramToken()
  if (!token) return null
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
    const json = await res.json().catch(() => null) as { ok?: boolean; result?: T; description?: string } | null
    if (!json?.ok) {
      console.error('[TELEGRAM]', method, json?.description || res.status)
      return null
    }
    return json.result ?? null
  } catch (error) {
    console.error('[TELEGRAM]', method, error)
    return null
  }
}

export function sendTelegram(chatId: number | string, text: string, keyboard?: InlineKeyboard) {
  return telegramApi('sendMessage', {
    chat_id: chatId,
    text: text.slice(0, 4000),
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(keyboard ? { reply_markup: keyboard } : {}),
  })
}

/** Sends to every configured admin chat. Never throws. */
export async function notifyAdmins(text: string, keyboard?: InlineKeyboard) {
  const chats = telegramChatIds()
  if (!telegramToken() || chats.length === 0) return false
  const results = await Promise.all(chats.map((chat) => sendTelegram(chat, text, keyboard)))
  return results.some(Boolean)
}

/**
 * True at most once per window for a key (claims it at the same time), so a
 * notification is not repeated. windowMinutes = 0 means only ever once.
 */
export async function claimOnce(key: string, windowMinutes: number) {
  const admin = getAdminClient()
  if (!admin) return false
  const { data, error } = await admin.from('telegram_notify_log').select('sent_at').eq('key', key).maybeSingle()
  if (error) {
    console.error('[TELEGRAM LOG]', error.message)
    return false
  }
  if (data) {
    if (windowMinutes <= 0) return false
    if (Date.now() - new Date(data.sent_at).getTime() < windowMinutes * 60_000) return false
  }
  const { error: writeError } = await admin
    .from('telegram_notify_log')
    .upsert({ key, sent_at: new Date().toISOString() }, { onConflict: 'key' })
  return !writeError
}

export async function rememberValue(key: string, value: string) {
  const admin = getAdminClient()
  if (!admin) return
  await admin.from('telegram_notify_log').upsert({ key, value, sent_at: new Date().toISOString() }, { onConflict: 'key' })
}

export async function readValue(key: string) {
  const admin = getAdminClient()
  if (!admin) return null
  const { data } = await admin.from('telegram_notify_log').select('value,sent_at').eq('key', key).maybeSingle()
  return data as { value: string; sent_at: string } | null
}
