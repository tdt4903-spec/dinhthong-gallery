// What the studio's Telegram bot says: new bookings, shoot schedule, album
// activity and the money ledger (sổ thu chi, table "transactions").
import type { SupabaseClient } from '@supabase/supabase-js'
import { getAdminClient } from '@/lib/admin-auth'
import { claimOnce, notifyAdmins, readValue, rememberValue, tgEscape as e, type InlineKeyboard } from '@/lib/telegram'

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://dinhthongphotos.io.vn').replace(/\/$/, '')

type Booking = {
  id: string
  full_name?: string | null
  phone?: string | null
  zalo?: string | null
  service_name?: string | null
  package_name?: string | null
  event_date?: string | null
  location?: string | null
  people_count?: number | null
  package_price?: number | null
  note?: string | null
  status?: string | null
}

const STATUS_LABEL: Record<string, string> = {
  new: '🆕 Mới', contacted: '📞 Đã liên hệ', confirmed: '✅ Đã xác nhận', done: '🏁 Đã chụp', cancelled: '❌ Đã hủy',
}
const WEEKDAYS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7']

export const money = (value: unknown) => `${new Intl.NumberFormat('vi-VN').format(Number(value || 0))} đ`

/** Today in Vietnam as YYYY-MM-DD, shifted by a number of days. */
export function vnDate(offsetDays = 0) {
  return new Date(Date.now() + 7 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10)
}

export function formatDay(iso: string | null | undefined) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return 'Chưa có ngày'
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${weekday}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

export function bookingText(b: Booking, heading: string) {
  const lines = [
    `<b>${heading}</b>`,
    `👤 <b>${e(b.full_name || 'Khách')}</b>`,
    b.phone ? `📞 ${e(b.phone)}${b.zalo && b.zalo !== b.phone ? ` · Zalo ${e(b.zalo)}` : ''}` : '',
    `📸 ${e([b.service_name, b.package_name].filter(Boolean).join(' · ') || 'Chưa chọn gói')}`,
    `📅 ${formatDay(b.event_date)}${b.location ? ` · 📍 ${e(b.location)}` : ''}`,
    b.people_count ? `👥 ${e(b.people_count)} người` : '',
    Number(b.package_price) ? `💰 ${money(b.package_price)}` : '',
    b.note ? `📝 ${e(String(b.note).slice(0, 400))}` : '',
    b.status && b.status !== 'new' ? `Trạng thái: ${STATUS_LABEL[b.status] || e(b.status)}` : '',
  ]
  return lines.filter(Boolean).join('\n')
}

export function bookingKeyboard(b: Booking): InlineKeyboard {
  const rows: InlineKeyboard['inline_keyboard'] = []
  const actions = []
  if (b.status !== 'confirmed' && b.status !== 'done') actions.push({ text: '✅ Xác nhận lịch', callback_data: `c:${b.id}` })
  if (b.status === 'new') actions.push({ text: '📞 Đã liên hệ', callback_data: `k:${b.id}` })
  if (actions.length) rows.push(actions)
  rows.push([{ text: '🔗 Mở quản lý booking', url: `${SITE_URL}/dashboardsp/booking` }])
  return { inline_keyboard: rows }
}

/** New booking from the public form. Sent once per booking. */
export async function notifyNewBooking(booking: Booking) {
  try {
    if (!(await claimOnce(`booking:${booking.id}`, 0))) return
    await notifyAdmins(bookingText(booking, '🔔 Có khách đặt lịch mới'), bookingKeyboard(booking))
  } catch (error) {
    console.error('[TELEGRAM BOOKING]', error)
  }
}

/** Shoots between two dates (inclusive), skipping cancelled ones. */
export async function scheduleText(admin: SupabaseClient, from: string, to: string, title: string) {
  const { data, error } = await admin
    .from('booking_requests')
    .select('id,full_name,phone,service_name,package_name,event_date,location,status,people_count')
    .gte('event_date', from)
    .lte('event_date', to)
    .neq('status', 'cancelled')
    .order('event_date', { ascending: true })
    .limit(40)
  if (error) return `⚠️ Không đọc được lịch: ${e(error.message)}`
  if (!data?.length) return `<b>${title}</b>\nKhông có lịch chụp nào.`
  const groups = new Map<string, typeof data>()
  for (const b of data) groups.set(b.event_date, [...(groups.get(b.event_date) || []), b])
  const parts = [`<b>${title}</b> — ${data.length} lịch`]
  for (const [day, items] of groups) {
    parts.push(`\n📅 <b>${formatDay(day)}</b>`)
    for (const b of items) {
      parts.push(`• ${e(b.full_name)}${b.phone ? ` (${e(b.phone)})` : ''} — ${e([b.service_name, b.package_name].filter(Boolean).join(' · '))}${b.location ? ` · ${e(b.location)}` : ''} ${b.status === 'confirmed' ? '✅' : b.status === 'done' ? '🏁' : '⏳'}`)
    }
  }
  return parts.join('\n')
}

export async function pendingBookings(admin: SupabaseClient) {
  const { data } = await admin
    .from('booking_requests')
    .select('*')
    .in('status', ['new', 'contacted'])
    .order('created_at', { ascending: false })
    .limit(8)
  return (data || []) as Booking[]
}

/* ---------------- Album activity (from guests) ---------------- */

export type ActivityKind = 'selection' | 'download' | 'overload'

/** Caps guest-triggered messages per hour, whatever the throttle keys. */
async function underHourlyCap(kind: ActivityKind, cap: number) {
  const key = `rate:${kind}:${vnDate().slice(0, 10)}T${new Date().getUTCHours()}`
  const current = Number((await readValue(key))?.value || 0)
  if (current >= cap) return false
  await rememberValue(key, String(current + 1))
  return true
}

const clip = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export async function notifyActivity(input: {
  kind: ActivityKind
  albumId?: string
  albumTitle?: string
  actorKey?: string
  guestName?: string
  detail?: string
}) {
  const admin = getAdminClient()
  if (!admin) return { sent: false, reason: 'no-server' }
  const albumId = clip(input.albumId, 80)
  const actor = clip(input.actorKey, 80)
  const title = e(clip(input.albumTitle, 120) || 'Album')
  const name = e(clip(input.guestName, 60) || 'Một khách')

  if (input.kind === 'overload') {
    if (!(await claimOnce('activity:overload', 30))) return { sent: false, reason: 'throttled' }
    await notifyAdmins('⚠️ <b>Máy chủ ảnh (Cloudflare) đang quá tải hoặc lỗi.</b>\nKhách đang thấy thông báo "Hệ thống đang quá tải". Kiểm tra Worker nếu tình trạng kéo dài.')
    return { sent: true }
  }

  if (!albumId || !actor) return { sent: false, reason: 'missing' }

  if (input.kind === 'selection') {
    // Count what the guest really saved, so a fake ping says nothing.
    const { count } = await admin
      .from('gallery_photo_selections')
      .select('item_id', { count: 'exact', head: true })
      .eq('album_id', albumId)
      .eq('scope', 'guest')
      .eq('actor_key', actor)
      .gt('stars', 0)
    if (!count) return { sent: false, reason: 'no-selection' }
    if (!(await claimOnce(`activity:selection:${albumId}:${actor}`, 20))) return { sent: false, reason: 'throttled' }
    if (!(await underHourlyCap('selection', 40))) return { sent: false, reason: 'cap' }
    await notifyAdmins(`⭐ <b>${name}</b> đang chọn ảnh trong <b>${title}</b>\nĐã chọn <b>${count}</b> ảnh.`, {
      inline_keyboard: [[{ text: '🔗 Mở quản lý album', url: `${SITE_URL}/dashboardadmin` }]],
    })
    return { sent: true }
  }

  if (input.kind === 'download') {
    if (!(await claimOnce(`activity:download:${albumId}:${actor}`, 30))) return { sent: false, reason: 'throttled' }
    if (!(await underHourlyCap('download', 40))) return { sent: false, reason: 'cap' }
    const detail = e(clip(input.detail, 80))
    await notifyAdmins(`⬇️ <b>${name}</b> đang tải ảnh từ <b>${title}</b>${detail ? `\n${detail}` : ''}`)
    return { sent: true }
  }
  return { sent: false, reason: 'kind' }
}

/* ---------------- Sổ thu chi ---------------- */

const EXPENSE_CATEGORIES = ['Ăn uống', 'Chi tiêu hàng ngày', 'Quần áo', 'Mỹ phẩm', 'Phí giao lưu', 'Y tế', 'Giáo dục', 'Tiền điện', 'Đi lại', 'Phí liên lạc', 'Tiền nhà', 'Cho vay', 'Công việc', 'Quà cáp', 'Đặt mb hộ', 'Mua sắm', 'Bể cá', 'Xe', 'Du lịch', 'Film', 'Tết']
const INCOME_CATEGORIES = ['Tiền lương', 'Tiền thưởng', 'Thu nhập phụ', 'Được tặng', 'Thu nợ']
const DEFAULT_CATEGORY = { expense: 'Chi tiêu hàng ngày', income: 'Thu nhập phụ' } as const

export const plain = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim()

/** "50k", "1tr2", "1.5tr", "250.000", "2m" -> number of đồng. */
export function parseAmount(raw: string) {
  const s = plain(raw).replace(/\s+/g, '').replace(/(vnd|dong|d)$/, '')
  const unit = s.match(/^(\d+(?:[.,]\d+)?)(k|nghin|ngan|tr|trieu|m|cu)(\d{1,3})?$/)
  let value: number
  if (unit) {
    const mult = unit[2] === 'k' || unit[2] === 'nghin' || unit[2] === 'ngan' ? 1_000 : 1_000_000
    value = parseFloat(unit[1].replace(',', '.')) * mult
    if (unit[3]) value += Number(`0.${unit[3]}`) * mult
  } else if (/^\d{1,3}([.,]\d{3})+$/.test(s) || /^\d+$/.test(s)) {
    value = Number(s.replace(/[.,]/g, ''))
  } else {
    return null
  }
  value = Math.round(value)
  return value > 0 && value <= 100_000_000_000 ? value : null
}

export type LedgerCategories = { income: string[]; expense: string[] }

/**
 * Categories the bot recognises: the web's defaults plus every category
 * already used in the ledger (custom ones added on the Thu chi page).
 */
export async function ledgerCategories(admin: SupabaseClient): Promise<LedgerCategories> {
  const result: LedgerCategories = { income: [...INCOME_CATEGORIES], expense: [...EXPENSE_CATEGORIES] }
  const { data } = await admin.from('transactions').select('type,category').order('date', { ascending: false }).limit(5000)
  for (const row of data || []) {
    const name = String(row.category || '').trim()
    if (!name || name.length > 60) continue
    const list = row.type === 'income' ? result.income : result.expense
    if (!list.some((item) => plain(item) === plain(name))) list.push(name)
  }
  return result
}

/** Splits "50k ăn uống bún bò" into amount, category and note. */
export function parseLedgerEntry(type: 'income' | 'expense', text: string, known?: LedgerCategories) {
  const [first = '', ...rest] = text.trim().split(/\s+/)
  const amount = parseAmount(first)
  if (!amount) return null
  const remainder = rest.join(' ')
  const plainRest = plain(remainder)
  const lists = known || { income: INCOME_CATEGORIES, expense: EXPENSE_CATEGORIES }
  // Same-type categories first; the other type only as a fallback.
  const ordered = (names: string[]) => [...names].sort((a, b) => b.length - a.length)
  const categories = [...ordered(type === 'income' ? lists.income : lists.expense), ...ordered(type === 'income' ? lists.expense : lists.income)]
  const match = categories.find((name) => {
    const p = plain(name)
    return plainRest === p || plainRest.startsWith(`${p} `)
  })
  const category = match || DEFAULT_CATEGORY[type]
  const note = match ? remainder.split(/\s+/).slice(match.split(/\s+/).length).join(' ') : remainder
  return { type, amount, category, note: note.slice(0, 300) }
}

export async function addLedgerEntry(admin: SupabaseClient, chatId: number | string, entry: NonNullable<ReturnType<typeof parseLedgerEntry>>) {
  const payload = { ...entry, date: vnDate() }
  const { data, error } = await admin.from('transactions').insert([payload]).select('id').single()
  if (error) return `⚠️ Không lưu được: ${e(error.message)}`
  await rememberValue(`last-tx:${chatId}`, String(data.id))
  const month = await monthSummary(admin)
  return [
    `${entry.type === 'income' ? '💵 Đã ghi <b>THU</b>' : '💸 Đã ghi <b>CHI</b>'} ${money(entry.amount)}`,
    `Danh mục: ${e(entry.category)}${entry.note ? `\nGhi chú: ${e(entry.note)}` : ''}`,
    `Ngày: ${formatDay(payload.date)}`,
    '',
    month,
    '<i>Ghi nhầm? Gửi /hoantac để xóa.</i>',
  ].join('\n')
}

export async function monthSummary(admin: SupabaseClient) {
  const today = vnDate()
  const first = `${today.slice(0, 7)}-01`
  const { data, error } = await admin.from('transactions').select('type,amount').gte('date', first).lte('date', `${today.slice(0, 7)}-31`)
  if (error) return `⚠️ Không đọc được sổ: ${e(error.message)}`
  let income = 0
  let expense = 0
  for (const t of data || []) {
    if (t.type === 'income') income += Number(t.amount || 0)
    else expense += Number(t.amount || 0)
  }
  return `📒 Tháng ${today.slice(5, 7)}/${today.slice(0, 4)}: thu ${money(income)} · chi ${money(expense)} · còn <b>${money(income - expense)}</b>`
}

export async function undoLastEntry(admin: SupabaseClient, chatId: number | string) {
  const last = await readValue(`last-tx:${chatId}`)
  if (!last?.value) return 'Không có khoản nào vừa ghi để xóa.'
  if (Date.now() - new Date(last.sent_at).getTime() > 24 * 3_600_000) return 'Chỉ hoàn tác được khoản ghi trong 24 giờ qua. Hãy sửa trong trang Sổ thu chi.'
  const { data } = await admin.from('transactions').select('type,amount,category').eq('id', last.value).maybeSingle()
  if (!data) return 'Khoản đó đã bị xóa rồi.'
  const { error } = await admin.from('transactions').delete().eq('id', last.value)
  if (error) return `⚠️ Không xóa được: ${e(error.message)}`
  await rememberValue(`last-tx:${chatId}`, '')
  return `🗑 Đã xóa khoản ${data.type === 'income' ? 'thu' : 'chi'} ${money(data.amount)} (${e(data.category)}).`
}

export const HELP_TEXT = [
  '<b>Bot Dinh Thong Gallery</b>',
  '',
  '<b>Lịch chụp</b>',
  '/homnay — lịch chụp hôm nay',
  '/mai — lịch chụp ngày mai',
  '/tuan — lịch 7 ngày tới',
  '/choxacnhan — yêu cầu chưa xác nhận (có nút xác nhận)',
  '',
  '<b>Sổ thu chi</b>',
  '/chi 50k ăn uống bún bò — ghi khoản chi',
  '/thu 2tr thu nhập phụ chụp kỷ yếu — ghi khoản thu',
  'Gõ nhanh: <code>-50k ăn sáng</code> hoặc <code>+2tr chụp ảnh</code>',
  'Số tiền: 50k · 1tr2 · 1.5tr · 250000',
  '/danhmuc — xem các danh mục bot nhận được',
  '/so — tổng thu chi tháng này',
  '/hoantac — xóa khoản vừa ghi',
  '',
  '<b>Bản quyền</b>',
  '/key — cấp key SnapSelect Pro, DriveTurbo, Key Panel',
  '/keys snap · /keys drive · /keys panel — xem key gần đây',
  '',
  'Bot tự báo: khách đặt lịch mới, khách chọn/tải ảnh, máy chủ ảnh quá tải, và gửi lịch chụp lúc 7h sáng mỗi ngày.',
].join('\n')

export function categoriesText(lists: LedgerCategories) {
  return [
    '<b>Danh mục chi</b>',
    lists.expense.map(e).join(' · '),
    '',
    '<b>Danh mục thu</b>',
    lists.income.map(e).join(' · '),
    '',
    `Viết tên danh mục ngay sau số tiền, ví dụ <code>/chi 50k ${e(lists.expense[0] || 'Ăn uống')} bún bò</code>. Không cần dấu, không phân biệt hoa thường.`,
    'Danh mục mới bạn tạo trên web sẽ được bot nhận sau khi có ít nhất một khoản dùng nó.',
  ].join('\n')
}
