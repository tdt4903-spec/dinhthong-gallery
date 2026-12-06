// Telegram bot: issue and manage licence keys for SnapSelect Pro, DriveTurbo
// (shared licence server) and Key Panel (panel_licenses).
import type { SupabaseClient } from '@supabase/supabase-js'
import { LicenseError, PRODUCTS, type LicenseRecord, type Plan, type ProductId } from '@/lib/snapselect-license/core'
import { getLicenseService } from '@/lib/snapselect-license/server'
import { makePanelKey } from '@/lib/panel-license'
import { tgEscape as e, type InlineKeyboard } from '@/lib/telegram'
import { plain } from '@/lib/telegram-notify'

type Reply = { text: string; keyboard?: InlineKeyboard; followUp?: string }

const PRODUCT_ALIASES: Record<string, ProductId | 'panel'> = {
  snap: 'snapselect', snapselect: 'snapselect', ss: 'snapselect', loc: 'snapselect',
  drive: 'driveturbo', driveturbo: 'driveturbo', dt: 'driveturbo',
  panel: 'panel', keypanel: 'panel', kp: 'panel',
}
const PLAN_ALIASES: Record<string, Plan> = {
  thang: 'monthly', '1thang': 'monthly', monthly: 'monthly', '1m': 'monthly',
  nam: 'yearly', '1nam': 'yearly', yearly: 'yearly', '1y': 'yearly',
  vinhvien: 'lifetime', lifetime: 'lifetime', life: 'lifetime', vv: 'lifetime',
}
const PANEL_ALIASES: Record<string, string> = {
  '10p': '10m', '10m': '10m', '10phut': '10m',
  '7d': '7d', '7ngay': '7d', '1tuan': '7d',
  '1m': '1M', '1thang': '1M', thang: '1M',
  '3m': '3M', '3thang': '3M',
  '6m': '6M', '6thang': '6M',
  '1y': '1Y', '1nam': '1Y', nam: '1Y',
  life: 'LIFE', vinhvien: 'LIFE', vv: 'LIFE', lifetime: 'LIFE',
}
const PLAN_LABEL: Record<Plan, string> = { monthly: '1 tháng', yearly: '1 năm', lifetime: 'Vĩnh viễn' }
const SHORT: Record<ProductId, string> = { snapselect: 's', driveturbo: 'd' }
const FROM_SHORT: Record<string, ProductId> = { s: 'snapselect', d: 'driveturbo' }

const day = (seconds: number | null) => {
  if (seconds === null) return 'không hết hạn'
  const d = new Date((seconds + 7 * 3600) * 1000)
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`
}

/** " · hết hạn dd/mm/yyyy", or nothing for lifetime keys (the plan already says Vĩnh viễn). */
const expiry = (seconds: number | null) => (seconds === null ? '' : ` · hết hạn ${day(seconds)}`)

export const KEY_HELP = [
  '<b>Cấp key</b>',
  '<code>/key snap nam Tên khách</code> — SnapSelect Pro 1 năm',
  '<code>/key drive thang Tên khách</code> — DriveTurbo 1 tháng',
  'Gói: <code>thang</code> · <code>nam</code> · <code>vinhvien</code>. Thêm tuỳ chọn: email, mã máy (32 ký tự), <code>x2</code> = 2 máy.',
  '<code>/key panel SERI 1nam Tên khách</code> — Key Panel',
  'Hạn Key Panel: <code>10p</code> · <code>7ngay</code> · <code>1thang</code> · <code>3thang</code> · <code>6thang</code> · <code>1nam</code> · <code>vinhvien</code>',
  '',
  '<code>/keys snap</code> · <code>/keys drive</code> · <code>/keys panel</code> — 10 key mới nhất (thêm từ khoá để tìm)',
].join('\n')

const friendly = (error: unknown) => {
  if (error instanceof LicenseError) return error.message
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('SNAPSELECT_LICENSE_PRIVATE_KEY')) return 'Server chưa có SNAPSELECT_LICENSE_PRIVATE_KEY.'
  console.error('[TELEGRAM KEYS]', error)
  return 'Không thực hiện được, xem log server.'
}

function licenseKeyboard(product: ProductId, record: LicenseRecord): InlineKeyboard {
  const id = `${SHORT[product]}:${record.lid}`
  const row = []
  if (record.status === 'active' && record.exp !== null) {
    row.push({ text: '➕ 1 tháng', callback_data: `lic:m:${id}` }, { text: '➕ 1 năm', callback_data: `lic:y:${id}` })
  }
  row.push(record.status === 'active'
    ? { text: '🔒 Khoá', callback_data: `lic:r:${id}` }
    : { text: '🔓 Mở khoá', callback_data: `lic:a:${id}` })
  return { inline_keyboard: [row] }
}

function licenseText(product: ProductId, record: LicenseRecord, key: string, heading: string) {
  return [
    `<b>${heading}</b> · ${e(PRODUCTS[product].label)}`,
    `👤 ${e(record.customer || record.email || 'Khách')}${record.email && record.customer ? ` · ${e(record.email)}` : ''}`,
    `📦 ${PLAN_LABEL[record.plan]}${expiry(record.exp)} · ${record.seats} máy${record.machine ? ' · theo mã máy' : ''}`,
    `${record.status === 'active' ? '🟢 Đang hoạt động' : '🔴 Đã khoá'} · ${record.activations.length}/${record.seats} máy đã kích hoạt`,
    '',
    `🔑 <code>${e(key)}</code>`,
    '<i>Chạm vào key để copy.</i>',
  ].join('\n')
}

function customerMessage(product: ProductId, record: LicenseRecord, key: string) {
  return [
    `Key bản quyền ${PRODUCTS[product].label} của bạn:`,
    `<code>${e(key)}</code>`,
    `Gói: ${PLAN_LABEL[record.plan]}${record.exp !== null ? ` (hết hạn ${day(record.exp)})` : ''} · dùng cho ${record.seats} máy.`,
    'Mở ứng dụng → Nhập key bản quyền → dán key trên để kích hoạt. Cảm ơn bạn đã ủng hộ!',
  ].join('\n')
}

/** "/key ..." */
export async function issueKeyCommand(admin: SupabaseClient, args: string[]): Promise<Reply> {
  const product = PRODUCT_ALIASES[plain(args[0] || '')]
  if (!product) return { text: KEY_HELP }

  if (product === 'panel') {
    const serial = (args[1] || '').trim()
    const duration = PANEL_ALIASES[plain(args[2] || '')]
    const customer = args.slice(3).join(' ').trim()
    if (!serial || !duration || !customer) return { text: `Thiếu thông tin. Ví dụ: <code>/key panel SERI 1nam Tên khách</code>\n\n${KEY_HELP}` }
    const made = makePanelKey(serial, duration)
    const record = { id: Date.now().toString(), customer_name: customer.slice(0, 120), serial: made.serial, duration_label: made.label, license_key: made.key, status: 'active' }
    const { error } = await admin.from('panel_licenses').upsert(record, { onConflict: 'serial' })
    if (error) return { text: `⚠️ Không lưu được key: ${e(error.message)}` }
    return {
      text: [
        '<b>🔑 Đã cấp Key Panel</b>',
        `👤 ${e(customer)} · Seri <code>${e(made.serial)}</code>`,
        `⏳ ${e(made.label)}${duration === 'LIFE' ? '' : ` · hết hạn ${day(Math.floor(made.expireTimestamp / 1000))}`}`,
        '',
        `🔑 <code>${e(made.key)}</code>`,
        '<i>Chạm vào key để copy. Seri này đã có key cũ thì key cũ được thay.</i>',
      ].join('\n'),
      keyboard: { inline_keyboard: [[{ text: '🔒 Khoá máy', callback_data: `lic:pr:${record.id}` }]] },
    }
  }

  const plan = PLAN_ALIASES[plain(args[1] || '')]
  if (!plan) return { text: `Chưa có gói (thang · nam · vinhvien). Ví dụ: <code>/key ${args[0]} nam Tên khách</code>\n\n${KEY_HELP}` }
  let email = ''
  let machineId = ''
  let seats = 1
  const nameParts: string[] = []
  for (const token of args.slice(2)) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(token)) email = token
    else if (/^[0-9a-f-]{32,40}$/i.test(token) && token.replace(/-/g, '').length === 32) machineId = token
    else if (/^x\d{1,2}$/i.test(token)) seats = Number(token.slice(1))
    else nameParts.push(token)
  }
  const customer = nameParts.join(' ').trim()
  if (!customer && !email) return { text: 'Nhập tên khách hoặc email sau gói. Ví dụ: <code>/key snap nam Nguyễn Văn A</code>' }
  try {
    const { record, key } = await getLicenseService(product).issue({ customer, email, plan, seats, note: 'Cấp qua Telegram', machineId: machineId || undefined })
    return {
      text: licenseText(product, record, key, '🔑 Đã cấp key'),
      keyboard: licenseKeyboard(product, record),
      followUp: `👇 Tin nhắn gửi khách (giữ để chuyển tiếp):\n\n${customerMessage(product, record, key)}`,
    }
  } catch (error) {
    return { text: `⚠️ ${e(friendly(error))}` }
  }
}

/** "/keys snap [từ khoá]" */
export async function listKeysCommand(admin: SupabaseClient, args: string[]): Promise<Reply> {
  const product = PRODUCT_ALIASES[plain(args[0] || '')]
  if (!product) return { text: KEY_HELP }
  const query = plain(args.slice(1).join(' '))

  if (product === 'panel') {
    const { data, error } = await admin.from('panel_licenses').select('*').order('id', { ascending: false }).limit(200)
    if (error) return { text: `⚠️ ${e(error.message)}` }
    const rows = (data || []).filter((row) => !query || plain(`${row.customer_name} ${row.serial} ${row.license_key}`).includes(query)).slice(0, 10)
    if (!rows.length) return { text: 'Không có Key Panel nào khớp.' }
    return { text: ['<b>Key Panel</b>', ...rows.map((row) => `${row.status === 'revoked' ? '🔴' : '🟢'} ${e(row.customer_name)} · ${e(row.duration_label)} · seri <code>${e(row.serial)}</code>\n   <code>${e(row.license_key)}</code>`)].join('\n') }
  }

  try {
    const service = getLicenseService(product)
    const records = (await service.list())
      .filter((record) => !query || plain(`${record.customer} ${record.email} ${record.shortKey} ${record.order}`).includes(query))
      .sort((a, b) => b.iat - a.iat)
      .slice(0, 10)
    if (!records.length) return { text: `Không có key ${e(PRODUCTS[product].label)} nào khớp.` }
    return {
      text: [`<b>${e(PRODUCTS[product].label)}</b> — ${records.length} key mới nhất`, ...records.map((record) =>
        `${record.status === 'active' ? '🟢' : '🔴'} ${e(record.customer || record.email || '—')} · ${PLAN_LABEL[record.plan]}${expiry(record.exp)} · ${record.activations.length}/${record.seats} máy\n   <code>${e(service.customerKey(record))}</code>`)].join('\n'),
    }
  } catch (error) {
    return { text: `⚠️ ${e(friendly(error))}` }
  }
}

/** Buttons under a key message: lic:<m|y|r|a>:<s|d>:<lid> or lic:<pr|pa>:<panel id>. */
export async function handleKeyCallback(admin: SupabaseClient, data: string): Promise<{ toast: string; text?: string; keyboard?: InlineKeyboard }> {
  const [, action, a, b] = data.split(':')
  if (action === 'pr' || action === 'pa') {
    const status = action === 'pr' ? 'revoked' : 'active'
    const { data: row, error } = await admin.from('panel_licenses').update({ status }).eq('id', a).select('*').maybeSingle()
    if (error || !row) return { toast: 'Không cập nhật được key.' }
    return {
      toast: status === 'revoked' ? 'Đã khoá máy.' : 'Đã mở khoá.',
      text: [
        `<b>🔑 Key Panel</b> · ${status === 'revoked' ? '🔴 Đã khoá' : '🟢 Đang hoạt động'}`,
        `👤 ${e(row.customer_name)} · Seri <code>${e(row.serial)}</code> · ${e(row.duration_label)}`,
        '',
        `🔑 <code>${e(row.license_key)}</code>`,
      ].join('\n'),
      keyboard: { inline_keyboard: [[status === 'revoked'
        ? { text: '🔓 Mở khoá', callback_data: `lic:pa:${row.id}` }
        : { text: '🔒 Khoá máy', callback_data: `lic:pr:${row.id}` }]] },
    }
  }

  const product = FROM_SHORT[a]
  if (!product || !b) return { toast: 'Thao tác không hợp lệ.' }
  try {
    const service = getLicenseService(product)
    let toast = ''
    if (action === 'm' || action === 'y') {
      await service.extend(b, action === 'm' ? { months: 1 } : { years: 1 })
      toast = action === 'm' ? 'Đã gia hạn thêm 1 tháng.' : 'Đã gia hạn thêm 1 năm.'
    } else if (action === 'r' || action === 'a') {
      await service.setStatus(b, action === 'r' ? 'revoked' : 'active', 'Telegram')
      toast = action === 'r' ? 'Đã khoá key.' : 'Đã mở khoá key.'
    } else {
      return { toast: 'Thao tác không hợp lệ.' }
    }
    const record = await service.load(b)
    return { toast, text: licenseText(product, record, service.customerKey(record), '🔑 Key'), keyboard: licenseKeyboard(product, record) }
  } catch (error) {
    return { toast: friendly(error).slice(0, 190) }
  }
}
