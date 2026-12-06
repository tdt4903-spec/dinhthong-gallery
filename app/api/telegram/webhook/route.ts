import { NextRequest, NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/admin-auth'
import { confirmBooking } from '@/lib/booking-confirm'
import { handleKeyCallback, issueKeyCommand, listKeysCommand } from '@/lib/telegram-keys'
import { isAllowedChat, sendTelegram, telegramApi, telegramWebhookSecret, tgEscape } from '@/lib/telegram'
import {
  HELP_TEXT, addLedgerEntry, categoriesText, ledgerCategories, bookingKeyboard, bookingText, monthSummary, parseLedgerEntry,
  pendingBookings, plain, scheduleText, undoLastEntry, vnDate,
} from '@/lib/telegram-notify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type TgMessage = { message_id: number; chat: { id: number }; text?: string }
type TgCallback = { id: string; data?: string; message?: TgMessage }

const ok = () => NextResponse.json({ ok: true })

export async function POST(request: NextRequest) {
  const secret = telegramWebhookSecret()
  if (!secret || request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  const update = await request.json().catch(() => null) as { message?: TgMessage; callback_query?: TgCallback } | null
  if (!update) return ok()
  try {
    if (update.callback_query) await handleCallback(update.callback_query)
    else if (update.message?.text) await handleMessage(update.message)
  } catch (error) {
    console.error('[TELEGRAM WEBHOOK]', error)
  }
  // Always 200, or Telegram keeps retrying the same update.
  return ok()
}

async function handleMessage(message: TgMessage) {
  const chatId = message.chat.id
  const text = message.text!.trim()
  const [rawCommand = '', ...args] = text.split(/\s+/)
  const command = rawCommand.toLowerCase().replace(/@.*$/, '')

  if (!isAllowedChat(chatId)) {
    if (command === '/start' || command === '/id') {
      await sendTelegram(chatId, `Chat ID của bạn: <code>${chatId}</code>\nGửi mã này cho quản trị web để bật thông báo.`)
    }
    return
  }

  const admin = getAdminClient()
  if (!admin) {
    await sendTelegram(chatId, '⚠️ Server thiếu cấu hình Supabase.')
    return
  }
  const rest = args.join(' ')

  switch (command) {
    case '/start':
    case '/help':
    case '/trogiup':
      await sendTelegram(chatId, HELP_TEXT)
      return
    case '/id':
      await sendTelegram(chatId, `Chat ID: <code>${chatId}</code>`)
      return
    case '/homnay':
      await sendTelegram(chatId, await scheduleText(admin, vnDate(), vnDate(), '📸 Lịch chụp hôm nay'))
      return
    case '/mai':
      await sendTelegram(chatId, await scheduleText(admin, vnDate(1), vnDate(1), '📸 Lịch chụp ngày mai'))
      return
    case '/tuan':
      await sendTelegram(chatId, await scheduleText(admin, vnDate(), vnDate(6), '🗓 Lịch chụp 7 ngày tới'))
      return
    case '/choxacnhan': {
      const list = await pendingBookings(admin)
      if (!list.length) {
        await sendTelegram(chatId, '👍 Không có yêu cầu nào đang chờ xác nhận.')
        return
      }
      for (const b of list) await sendTelegram(chatId, bookingText(b, b.status === 'new' ? '🆕 Chưa liên hệ' : '📞 Đã liên hệ, chờ xác nhận'), bookingKeyboard(b))
      return
    }
    case '/danhmuc':
      await sendTelegram(chatId, categoriesText(await ledgerCategories(admin)))
      return
    case '/key':
    case '/keys': {
      const reply = command === '/key' ? await issueKeyCommand(admin, args) : await listKeysCommand(admin, args)
      await sendTelegram(chatId, reply.text, reply.keyboard)
      if (reply.followUp) await sendTelegram(chatId, reply.followUp)
      return
    }
    case '/so':
      await sendTelegram(chatId, await monthSummary(admin))
      return
    case '/hoantac':
      await sendTelegram(chatId, await undoLastEntry(admin, chatId))
      return
    case '/thu':
    case '/chi':
      await ledger(chatId, command === '/thu' ? 'income' : 'expense', rest)
      return
  }

  // Quick entries: "+2tr chụp ảnh", "-50k ăn sáng", "chi 50k ...", "thu 2tr ...".
  const quick = text.match(/^([+-])\s*(.+)$/)
  if (quick) return ledger(chatId, quick[1] === '+' ? 'income' : 'expense', quick[2])
  const word = plain(rawCommand)
  if ((word === 'thu' || word === 'chi') && args.length) return ledger(chatId, word === 'thu' ? 'income' : 'expense', rest)

  await sendTelegram(chatId, 'Mình chưa hiểu tin này. Gửi /help để xem các lệnh.')
}

async function ledger(chatId: number, type: 'income' | 'expense', text: string) {
  const admin = getAdminClient()!
  const entry = parseLedgerEntry(type, text, await ledgerCategories(admin))
  if (!entry) {
    await sendTelegram(chatId, `Chưa đọc được số tiền. Ví dụ: <code>/${type === 'income' ? 'thu 2tr thu nhập phụ chụp kỷ yếu' : 'chi 50k ăn uống bún bò'}</code>`)
    return
  }
  await sendTelegram(chatId, await addLedgerEntry(admin, chatId, entry))
}

async function handleCallback(callback: TgCallback) {
  const chatId = callback.message?.chat.id
  const answer = (text: string) => telegramApi('answerCallbackQuery', { callback_query_id: callback.id, text, show_alert: false })
  if (!chatId || !isAllowedChat(chatId)) {
    await answer('Không có quyền.')
    return
  }
  const admin = getAdminClient()
  if (admin && String(callback.data || '').startsWith('lic:')) {
    const result = await handleKeyCallback(admin, String(callback.data))
    await answer(result.toast)
    if (result.text && callback.message) {
      await telegramApi('editMessageText', {
        chat_id: chatId, message_id: callback.message.message_id, text: result.text,
        parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: result.keyboard,
      })
    }
    return
  }
  const [action, bookingId] = String(callback.data || '').split(':')
  if (!admin || !bookingId) {
    await answer('Thao tác không hợp lệ.')
    return
  }
  const { data: booking } = await admin.from('booking_requests').select('*').eq('id', bookingId).maybeSingle()
  if (!booking) {
    await answer('Không tìm thấy lịch này (có thể đã bị xóa).')
    return
  }

  let note = ''
  if (action === 'c') {
    if (booking.status === 'confirmed' || booking.status === 'done') {
      note = 'Lịch này đã được xác nhận trước đó.'
    } else {
      const result = await confirmBooking(admin, booking).catch((error: Error) => ({ error: error.message }))
      if ('error' in result) note = `✅ Đã xác nhận, nhưng lỗi gửi email: ${tgEscape(result.error)}`
      else {
        const calendarOk = result.calendar?.ok
        note = [
          '✅ Đã xác nhận lịch.',
          result.emailSent ? (result.alreadySent ? '📧 Email xác nhận đã gửi khách trước đó.' : '📧 Đã gửi email xác nhận cho khách.') : `📧 ${tgEscape(result.warning || 'Chưa gửi email.')}`,
          calendarOk ? '🗓 Đã thêm vào Google Lịch.' : '',
        ].filter(Boolean).join('\n')
      }
    }
  } else if (action === 'k') {
    if (booking.status === 'new') {
      await admin.from('booking_requests').update({ status: 'contacted', updated_at: new Date().toISOString() }).eq('id', bookingId)
    }
    note = '📞 Đã đánh dấu: đã liên hệ.'
  } else {
    await answer('Thao tác không hợp lệ.')
    return
  }

  const { data: fresh } = await admin.from('booking_requests').select('*').eq('id', bookingId).maybeSingle()
  await answer(note.split('\n')[0].slice(0, 190))
  if (callback.message && fresh) {
    await telegramApi('editMessageText', {
      chat_id: chatId,
      message_id: callback.message.message_id,
      text: `${bookingText(fresh, 'Lịch khách')}\n\n${note}`,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: bookingKeyboard(fresh),
    })
  }
}
