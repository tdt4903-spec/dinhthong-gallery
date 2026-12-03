/**
 * Price quote sheet ("Báo giá"), drawn on a portrait A4 canvas so it prints
 * cleanly and reads well when sent as an image to a phone.
 *
 * Layout: studio logo (uploaded image, or the studio name set as a logo) and
 * the quote number / date; "Gửi đến" and "Từ" cards; the intro; a table of
 * items (hạng mục with its note underneath, số lượng, ĐVT, ngày, đơn giá,
 * thành tiền); the total; notes; the studio signature; a footer band.
 * The accent colour comes from the studio's settings.
 */

export type QuoteItem = {
  name: string
  quantity: number
  unit: string
  days: number | null
  unit_price: number
  note: string
}

export type QuoteSheet = {
  code: string
  date: Date
  company: string
  tagline?: string
  phone: string
  email: string
  address?: string
  logo?: CanvasImageSource | null
  accent?: string
  recipient: string
  customerPhone?: string
  intro: string
  items: QuoteItem[]
  notes: string[]
  signer: { name: string; role: string; signature: CanvasImageSource | null }
}

/** Thành tiền = số lượng × đơn giá × số ngày (a blank day count counts as 1). */
export function quoteLineTotal(item: Pick<QuoteItem, 'quantity' | 'unit_price' | 'days'>) {
  const quantity = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0
  const days = item.days && item.days > 0 ? item.days : 1
  const price = Number.isFinite(item.unit_price) && item.unit_price > 0 ? item.unit_price : 0
  return Math.round(quantity * days * price)
}

export function quoteTotal(items: QuoteItem[]) {
  return items.reduce((sum, item) => sum + quoteLineTotal(item), 0)
}

export const QUOTE_ACCENTS = ['#1f4d3d', '#1c1c1c', '#1e3a5f', '#6b2232', '#8a6a2f', '#4b3f72'] as const

const number = (value: number) => new Intl.NumberFormat('vi-VN').format(value)
const pad = (value: number) => String(value).padStart(2, '0')

const WIDTH = 1240 // A4 portrait at 150 dpi
const A4_HEIGHT = 1754
const M = 84
const SANS = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
const SERIF = 'Georgia, "Times New Roman", serif'
const INK = '#1d2421'
const MUTED = '#6b746f'
const LINE = '#e3e7e4'
const ZEBRA = '#f7f8f6'

function validColor(value?: string) {
  return /^#[0-9a-f]{6}$/i.test(value || '') ? (value as string) : QUOTE_ACCENTS[0]
}

/** Mix a #rrggbb colour with white (amount 0..1 of white). */
function tint(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * amount)
  return `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`
}

function font(weight: number, size: number, family = SANS, style = '') {
  return `${style ? `${style} ` : ''}${weight} ${size}px ${family}`
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of String(text || '').split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (!words.length) { if (lines.length) lines.push(''); continue }
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (ctx.measureText(next).width <= maxWidth || !line) line = next
      else { lines.push(line); line = word }
    }
    lines.push(line)
  }
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function size(image: CanvasImageSource) {
  const source = image as HTMLImageElement | HTMLCanvasElement
  return {
    w: 'naturalWidth' in source ? source.naturalWidth : source.width,
    h: 'naturalHeight' in source ? source.naturalHeight : source.height,
  }
}

function drawLogo(ctx: CanvasRenderingContext2D, sheet: QuoteSheet, accent: string, x: number, y: number) {
  const maxW = 420
  const maxH = 150
  if (sheet.logo) {
    const { w, h } = size(sheet.logo)
    if (w && h) {
      const scale = Math.min(maxW / w, maxH / h)
      ctx.drawImage(sheet.logo, x, y + (maxH - h * scale) / 2, w * scale, h * scale)
      return y + maxH
    }
  }
  // No uploaded logo: the studio name set as a wordmark.
  const words = (sheet.company || 'Studio').trim().split(/\s+/)
  const top = words.length > 1 ? words.slice(0, -1).join(' ') : words[0]
  const bottom = words.length > 1 ? words[words.length - 1] : ''
  ctx.fillStyle = accent
  ctx.fillRect(x, y + 20, 8, bottom ? 108 : 70)
  ctx.fillStyle = INK
  ctx.textBaseline = 'alphabetic'
  ctx.font = font(700, 46)
  ctx.letterSpacing = '9px'
  ctx.fillText(top.toUpperCase(), x + 32, y + 72, maxW)
  if (bottom) {
    ctx.fillStyle = accent
    ctx.font = font(500, 24)
    ctx.letterSpacing = '12px'
    ctx.fillText(bottom.toUpperCase(), x + 34, y + 120, maxW)
  }
  ctx.letterSpacing = '0px'
  return y + maxH
}

function draw(ctx: CanvasRenderingContext2D, sheet: QuoteSheet): number {
  const accent = validColor(sheet.accent)
  const left = M
  const right = WIDTH - M
  const inner = right - left
  ctx.textBaseline = 'alphabetic'

  // Accent band across the top
  ctx.fillStyle = accent
  ctx.fillRect(0, 0, WIDTH, 16)

  // Logo + title
  const headTop = 70
  drawLogo(ctx, sheet, accent, left, headTop)
  ctx.textAlign = 'right'
  ctx.fillStyle = accent
  ctx.font = font(800, 76)
  ctx.letterSpacing = '4px'
  ctx.fillText('BÁO GIÁ', right, headTop + 82)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = MUTED
  ctx.font = font(500, 22)
  ctx.fillText('QUOTATION', right, headTop + 116)
  ctx.fillStyle = INK
  ctx.font = font(600, 23)
  ctx.fillText(`Số ${sheet.code}`, right, headTop + 158)
  ctx.fillStyle = MUTED
  ctx.font = font(400, 22)
  ctx.fillText(`Ngày ${pad(sheet.date.getDate())}/${pad(sheet.date.getMonth() + 1)}/${sheet.date.getFullYear()}`, right, headTop + 190)
  ctx.textAlign = 'left'

  // To / From cards
  let y = headTop + 236
  const gap = 28
  const cardW = (inner - gap) / 2
  const fromLines = [sheet.phone && `ĐT: ${sheet.phone}`, sheet.email, sheet.address].filter(Boolean) as string[]
  const toLines = [sheet.customerPhone && `ĐT: ${sheet.customerPhone}`].filter(Boolean) as string[]
  ctx.font = font(400, 21)
  const fromWrapped = fromLines.flatMap(line => wrap(ctx, line, cardW - 56))
  ctx.font = font(700, 27)
  const toName = wrap(ctx, sheet.recipient || 'Quý khách hàng', cardW - 56)
  const fromName = wrap(ctx, sheet.company || '', cardW - 56)
  const cardH = Math.max(150, 92 + Math.max(toName.length * 36 + toLines.length * 32, fromName.length * 36 + fromWrapped.length * 32 + (sheet.tagline ? 32 : 0)))

  const card = (x: number, label: string, names: string[], lines: string[], filled: boolean, tagline?: string) => {
    roundRect(ctx, x, y, cardW, cardH, 18)
    ctx.fillStyle = filled ? tint(accent, 0.92) : '#ffffff'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = filled ? tint(accent, 0.75) : LINE
    ctx.stroke()
    ctx.fillStyle = accent
    ctx.font = font(700, 17)
    ctx.letterSpacing = '3px'
    ctx.fillText(label, x + 28, y + 44)
    ctx.letterSpacing = '0px'
    let ly = y + 84
    ctx.fillStyle = INK
    ctx.font = font(700, 27)
    for (const name of names) { ctx.fillText(name, x + 28, ly); ly += 36 }
    if (tagline) {
      ctx.fillStyle = MUTED
      ctx.font = font(400, 19, SANS, 'italic')
      ctx.fillText(tagline, x + 28, ly - 4, cardW - 56)
      ly += 30
    }
    ctx.fillStyle = MUTED
    ctx.font = font(400, 21)
    for (const line of lines) { ctx.fillText(line, x + 28, ly + 2); ly += 32 }
  }
  card(left, 'GỬI ĐẾN', toName, toLines, true)
  card(left + cardW + gap, 'TỪ', fromName, fromWrapped, false, sheet.tagline)
  y += cardH + 44

  // Intro
  if (sheet.intro.trim()) {
    ctx.fillStyle = INK
    ctx.font = font(400, 22, SANS, 'italic')
    for (const line of wrap(ctx, sheet.intro, inner)) { ctx.fillText(line, left, y); y += 33 }
    y += 22
  }

  // Table
  const cols = [
    { label: '#', w: 56, align: 'center' as const },
    { label: 'HẠNG MỤC', w: 0, align: 'left' as const },
    { label: 'SL', w: 70, align: 'center' as const },
    { label: 'ĐVT', w: 120, align: 'center' as const },
    { label: 'NGÀY', w: 80, align: 'center' as const },
    { label: 'ĐƠN GIÁ', w: 165, align: 'right' as const },
    { label: 'THÀNH TIỀN', w: 175, align: 'right' as const },
  ]
  cols[1].w = inner - cols.reduce((sum, col) => sum + col.w, 0)
  const xs: number[] = []
  cols.reduce((x, col) => { xs.push(x); return x + col.w }, left)
  const cellX = (index: number) => {
    const col = cols[index]
    if (col.align === 'center') return xs[index] + col.w / 2
    if (col.align === 'right') return xs[index] + col.w - 18
    return xs[index] + 18
  }

  const headH = 58
  roundRect(ctx, left, y, inner, headH, 12)
  ctx.fillStyle = accent
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = font(700, 18)
  ctx.letterSpacing = '1.5px'
  cols.forEach((col, index) => {
    ctx.textAlign = col.align
    ctx.fillText(col.label, cellX(index), y + 37)
  })
  ctx.letterSpacing = '0px'
  y += headH

  sheet.items.forEach((item, index) => {
    ctx.font = font(600, 23)
    const nameLines = wrap(ctx, item.name || '—', cols[1].w - 36)
    ctx.font = font(400, 19)
    const noteLines = item.note ? wrap(ctx, item.note, cols[1].w - 36) : []
    const unitLines = (() => { ctx.font = font(400, 21); return wrap(ctx, item.unit, cols[3].w - 16) })()
    const contentH = nameLines.length * 31 + (noteLines.length ? 8 + noteLines.length * 27 : 0)
    const rowH = Math.max(78, contentH + 40, unitLines.length * 28 + 40)
    if (index % 2 === 1) {
      ctx.fillStyle = ZEBRA
      ctx.fillRect(left, y, inner, rowH)
    }
    const mid = y + rowH / 2
    ctx.fillStyle = MUTED
    ctx.font = font(600, 21)
    ctx.textAlign = 'center'
    ctx.fillText(String(index + 1), cellX(0), mid + 7)

    ctx.textAlign = 'left'
    let ty = y + 20 + 24
    ctx.fillStyle = INK
    ctx.font = font(600, 23)
    for (const line of nameLines) { ctx.fillText(line, cellX(1), ty); ty += 31 }
    if (noteLines.length) {
      ty += 4
      ctx.fillStyle = MUTED
      ctx.font = font(400, 19)
      for (const line of noteLines) { ctx.fillText(line, cellX(1), ty); ty += 27 }
    }

    ctx.fillStyle = INK
    ctx.font = font(400, 22)
    ctx.textAlign = 'center'
    ctx.fillText(item.quantity ? number(item.quantity) : '', cellX(2), mid + 8)
    ctx.font = font(400, 21)
    unitLines.forEach((line, i) => ctx.fillText(line, cellX(3), mid + 8 - ((unitLines.length - 1) * 28) / 2 + i * 28))
    ctx.font = font(400, 22)
    ctx.fillText(item.days ? number(item.days) : '—', cellX(4), mid + 8)
    ctx.textAlign = 'right'
    ctx.fillText(item.unit_price ? number(item.unit_price) : '', cellX(5), mid + 8)
    ctx.font = font(700, 22)
    ctx.fillText(quoteLineTotal(item) ? number(quoteLineTotal(item)) : '', cellX(6), mid + 8)

    y += rowH
    ctx.fillStyle = LINE
    ctx.fillRect(left, y - 1, inner, 1.5)
  })

  // Total
  y += 26
  const total = quoteTotal(sheet.items)
  const boxW = 520
  const boxX = right - boxW
  roundRect(ctx, boxX, y, boxW, 84, 14)
  ctx.fillStyle = accent
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'left'
  ctx.font = font(700, 21)
  ctx.letterSpacing = '2px'
  ctx.fillText('TỔNG CỘNG', boxX + 26, y + 51)
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'right'
  ctx.font = font(800, 38)
  ctx.fillText(`${number(total)} ₫`, right - 26, y + 56, boxW - 220)
  y += 84 + 50

  // Notes (left) and signature (right)
  const notes = sheet.notes.map(note => note.trim().replace(/^[-–•]\s*/, '')).filter(Boolean)
  const notesW = inner - 420
  let notesBottom = y
  if (notes.length) {
    ctx.font = font(400, 20)
    const noteLines = notes.map(note => wrap(ctx, note, notesW - 80))
    const notesH = 74 + noteLines.reduce((sum, lines) => sum + lines.length * 29 + 8, 0) + 14
    roundRect(ctx, left, y, notesW, notesH, 16)
    ctx.fillStyle = tint(accent, 0.94)
    ctx.fill()
    ctx.fillStyle = accent
    ctx.fillRect(left, y + 18, 6, notesH - 36)
    ctx.textAlign = 'left'
    ctx.font = font(700, 18)
    ctx.letterSpacing = '3px'
    ctx.fillText('GHI CHÚ', left + 32, y + 46)
    ctx.letterSpacing = '0px'
    let ny = y + 86
    ctx.font = font(400, 20)
    for (const lines of noteLines) {
      ctx.fillStyle = accent
      ctx.beginPath(); ctx.arc(left + 40, ny - 7, 4, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = INK
      for (const line of lines) { ctx.fillText(line, left + 56, ny); ny += 29 }
      ny += 8
    }
    notesBottom = y + notesH
  }

  const signX = notes.length ? right - 190 : right - 230
  ctx.textAlign = 'center'
  ctx.fillStyle = MUTED
  ctx.font = font(400, 20, SANS, 'italic')
  ctx.fillText(`Ngày ${pad(sheet.date.getDate())} tháng ${pad(sheet.date.getMonth() + 1)} năm ${sheet.date.getFullYear()}`, signX, y + 26)
  ctx.fillStyle = INK
  ctx.font = font(700, 21)
  ctx.letterSpacing = '1.5px'
  ctx.fillText((sheet.signer.role || 'Đại diện studio').toUpperCase(), signX, y + 64)
  ctx.letterSpacing = '0px'
  const signTop = y + 82
  const signH = 140
  if (sheet.signer.signature) {
    const { w, h } = size(sheet.signer.signature)
    if (w && h) {
      const scale = Math.min(340 / w, signH / h)
      ctx.drawImage(sheet.signer.signature, signX - (w * scale) / 2, signTop + (signH - h * scale) / 2, w * scale, h * scale)
    }
  }
  ctx.fillStyle = LINE
  ctx.fillRect(signX - 150, signTop + signH + 8, 300, 1.5)
  ctx.fillStyle = INK
  ctx.font = font(700, 23)
  ctx.fillText(sheet.signer.name, signX, signTop + signH + 44)
  ctx.textAlign = 'left'

  return Math.max(notesBottom, signTop + signH + 60) + 40
}

export function renderQuoteDocument(sheet: QuoteSheet): HTMLCanvasElement {
  const scratch = document.createElement('canvas')
  scratch.width = WIDTH
  scratch.height = 6000
  const draft = scratch.getContext('2d')
  if (!draft) throw new Error('Trình duyệt không hỗ trợ tạo ảnh.')
  draft.fillStyle = '#ffffff'
  draft.fillRect(0, 0, WIDTH, scratch.height)
  const used = Math.min(scratch.height, draw(draft, sheet))

  const footerH = 96
  const height = Math.max(A4_HEIGHT, Math.ceil(used + footerH))
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ tạo ảnh.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, WIDTH, height)
  ctx.drawImage(scratch, 0, 0, WIDTH, used, 0, 0, WIDTH, used)

  // Footer band with the studio's contact line.
  const accent = validColor(sheet.accent)
  ctx.fillStyle = accent
  ctx.fillRect(0, height - footerH, WIDTH, footerH)
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.font = font(700, 21)
  ctx.letterSpacing = '2px'
  ctx.fillText('CẢM ƠN QUÝ KHÁCH!', M, height - footerH / 2)
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'right'
  ctx.font = font(400, 20)
  ctx.fillStyle = tint(accent, 0.8)
  const contact = [sheet.company, sheet.phone, sheet.email].filter(Boolean).join('   ·   ')
  ctx.fillText(contact, WIDTH - M, height - footerH / 2, WIDTH - M * 2 - 360)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  return canvas
}
