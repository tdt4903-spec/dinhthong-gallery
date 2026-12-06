import { verifyAdmin, jsonNoStore } from '@/lib/admin-auth'
import { isTelegramConfigured, notifyAdmins, telegramApi, telegramChatIds, telegramToken, telegramWebhookSecret } from '@/lib/telegram'
import { SITE_URL } from '@/lib/telegram-notify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const COMMANDS = [
  { command: 'homnay', description: 'Lịch chụp hôm nay' },
  { command: 'mai', description: 'Lịch chụp ngày mai' },
  { command: 'tuan', description: 'Lịch 7 ngày tới' },
  { command: 'choxacnhan', description: 'Yêu cầu chưa xác nhận' },
  { command: 'chi', description: 'Ghi khoản chi: /chi 50k ăn uống' },
  { command: 'thu', description: 'Ghi khoản thu: /thu 2tr chụp ảnh' },
  { command: 'so', description: 'Tổng thu chi tháng này' },
  { command: 'danhmuc', description: 'Danh mục thu chi' },
  { command: 'hoantac', description: 'Xóa khoản vừa ghi' },
  { command: 'key', description: 'Cấp key: /key snap nam Tên khách' },
  { command: 'keys', description: 'Xem key: /keys snap | drive | panel' },
  { command: 'help', description: 'Hướng dẫn' },
]

/** Admin: bot status. */
export async function GET(request: Request) {
  const auth = await verifyAdmin(request)
  if (!auth.ok) return auth.response
  if (!telegramToken()) return jsonNoStore({ ok: true, hasToken: false, chats: 0 })
  const [me, webhook] = await Promise.all([
    telegramApi<{ username: string }>('getMe', {}),
    telegramApi<{ url: string; last_error_message?: string; pending_update_count?: number }>('getWebhookInfo', {}),
  ])
  return jsonNoStore({
    ok: true,
    hasToken: true,
    tokenValid: Boolean(me),
    username: me?.username || '',
    chats: telegramChatIds().length,
    webhookUrl: webhook?.url || '',
    webhookReady: webhook?.url === `${SITE_URL}/api/telegram/webhook`,
    lastError: webhook?.last_error_message || '',
  })
}

/** Admin: { action: 'connect' } registers the webhook and menu; 'test' sends a message. */
export async function POST(request: Request) {
  const auth = await verifyAdmin(request)
  if (!auth.ok) return auth.response
  if (!telegramToken()) return jsonNoStore({ ok: false, error: 'Chưa có TELEGRAM_BOT_TOKEN trên Vercel.' }, 400)
  const body = await request.json().catch(() => ({})) as { action?: string }

  if (body.action === 'connect') {
    const hooked = await telegramApi('setWebhook', {
      url: `${SITE_URL}/api/telegram/webhook`,
      secret_token: telegramWebhookSecret(),
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: true,
    })
    await telegramApi('setMyCommands', { commands: COMMANDS })
    return jsonNoStore({ ok: Boolean(hooked), error: hooked ? '' : 'Telegram từ chối đăng ký webhook. Kiểm tra lại token.' })
  }

  if (body.action === 'test') {
    if (!isTelegramConfigured()) return jsonNoStore({ ok: false, error: 'Chưa có TELEGRAM_CHAT_ID trên Vercel.' }, 400)
    const sent = await notifyAdmins('✅ Kết nối thành công! Bot Dinh Thong Gallery sẽ báo lịch mới, hoạt động album và lịch chụp mỗi sáng.\nGửi /help để xem các lệnh.')
    return jsonNoStore({ ok: sent, error: sent ? '' : 'Không gửi được. Hãy nhắn /start cho bot trước, rồi kiểm tra TELEGRAM_CHAT_ID.' })
  }
  return jsonNoStore({ ok: false, error: 'Thao tác không hợp lệ.' }, 400)
}
