/**
 * Price quote sheet ("BẢNG BÁO GIÁ") in the studio's own spreadsheet layout:
 * logo block + company line, grey title band, "Kính gửi", a table of items
 * (STT, tên sản phẩm, số lượng, ĐVT, thời gian, đơn giá, thành tiền, ghi chú),
 * the total, a yellow "Ghi chú" block and the studio signature.
 * Drawn on a landscape A4 canvas, taller only when the content needs it.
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
  phone: string
  email: string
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

const number = (value: number) => new Intl.NumberFormat('vi-VN').format(value)
const pad = (value: number) => String(value).padStart(2, '0')

const WIDTH = 1754 // A4 landscape at 150 dpi
const A4_HEIGHT = 1240
const M = 56
const SERIF = '"Times New Roman", Times, serif'
const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif'
const BLACK = '#111111'
const DARK = '#3f3f3f'
const HEAD = '#474747'
const GREY = '#c0c0c0'
const YELLOW = '#ffff4d'

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of String(text || '').split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (!words.length) { lines.push(''); continue }
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (ctx.measureText(next).width <= maxWidth || !line) line = next
      else { lines.push(line); line = word }
    }
    lines.push(line)
  }
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

function draw(ctx: CanvasRenderingContext2D, sheet: QuoteSheet): number {
  const left = M
  const right = WIDTH - M
  const inner = right - left
  ctx.textBaseline = 'middle'
  ctx.strokeStyle = BLACK

  // Header: logo block + company line
  const headerH = 250
  const logoW = 400
  ctx.fillStyle = DARK
  ctx.fillRect(left, M, logoW, headerH)
  const words = (sheet.company || 'DINH THONG').trim().split(/\s+/)
  const top = words.length > 1 ? words.slice(0, -1).join(' ') : words[0]
  const bottom = words.length > 1 ? words[words.length - 1] : ''
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.font = `400 48px ${SANS}`
  ctx.letterSpacing = '8px'
  ctx.fillText(top.toUpperCase(), left + logoW / 2, M + headerH / 2 - (bottom ? 26 : 0), logoW - 30)
  if (bottom) {
    ctx.font = `300 30px ${SANS}`
    ctx.letterSpacing = '2px'
    ctx.fillStyle = '#e6e6e6'
    ctx.fillText(bottom.toUpperCase(), left + logoW / 2, M + headerH / 2 + 34, logoW - 30)
  }
  ctx.letterSpacing = '0px'
  const titleX = left + logoW + (inner - logoW) / 2
  ctx.fillStyle = BLACK
  ctx.font = `700 40px ${SERIF}`
  ctx.fillText((sheet.company || '').toUpperCase(), titleX, M + headerH / 2 - 26, inner - logoW - 40)
  const contact = [sheet.phone && `ĐT : ${sheet.phone}`, sheet.email && `EMAIL : ${sheet.email}`].filter(Boolean).join(' - ')
  ctx.font = `400 34px ${SERIF}`
  if (contact) ctx.fillText(contact, titleX, M + headerH / 2 + 26, inner - logoW - 40)

  // Title band
  let y = M + headerH
  ctx.fillStyle = GREY
  ctx.fillRect(left, y, inner, 92)
  ctx.fillStyle = BLACK
  ctx.font = `700 50px ${SERIF}`
  ctx.fillText('BẢNG BÁO GIÁ', WIDTH / 2, y + 48)
  ctx.lineWidth = 1.5
  ctx.strokeRect(left, y, inner, 92)
  y += 92

  // Kính gửi + number/date
  ctx.textAlign = 'left'
  ctx.font = `700 27px ${SERIF}`
  const to = `Kính gửi: ${sheet.recipient || 'Quý khách hàng'}${sheet.customerPhone ? ` – ĐT: ${sheet.customerPhone}` : ''}`
  ctx.fillText(to, left + 10, y + 30, inner - 520)
  ctx.textAlign = 'right'
  ctx.font = `italic 400 24px ${SERIF}`
  ctx.fillText(`Số: ${sheet.code}  ·  Ngày ${pad(sheet.date.getDate())}/${pad(sheet.date.getMonth() + 1)}/${sheet.date.getFullYear()}`, right - 12, y + 30)
  ctx.strokeRect(left, y, inner, 60)
  y += 60

  // Intro
  ctx.textAlign = 'left'
  ctx.font = `italic 400 27px ${SERIF}`
  const introLines = wrap(ctx, sheet.intro, inner - 24)
  const introH = Math.max(96, introLines.length * 38 + 40)
  introLines.forEach((line, index) => ctx.fillText(line, left + 10, y + introH / 2 - ((introLines.length - 1) * 38) / 2 + index * 38))
  ctx.strokeRect(left, y, inner, introH)
  y += introH

  // Table
  const fixed = [70, 300, 140, 200, 170, 180, 180]
  const columns = [...fixed, inner - fixed.reduce((a, b) => a + b, 0)]
  const xs = columns.reduce<number[]>((acc, width, index) => [...acc, acc[index] + width], [left])
  const headers = ['STT', 'TÊN SẢN PHẨM', 'SỐ LƯỢNG', 'ĐVT', 'THỜI GIAN\n(NGÀY)', 'ĐƠN GIÁ', 'THÀNH TIỀN', 'GHI CHÚ']
  const headH = 74
  ctx.fillStyle = HEAD
  ctx.fillRect(left, y, inner, headH)
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 24px ${SERIF}`
  ctx.textAlign = 'center'
  headers.forEach((label, index) => {
    const lines = label.split('\n')
    lines.forEach((line, row) => ctx.fillText(line, xs[index] + columns[index] / 2, y + headH / 2 - ((lines.length - 1) * 26) / 2 + row * 26, columns[index] - 10))
  })
  ctx.strokeStyle = BLACK
  for (let index = 1; index < columns.length; index++) {
    ctx.beginPath(); ctx.moveTo(xs[index], y); ctx.lineTo(xs[index], y + headH); ctx.stroke()
  }
  ctx.strokeRect(left, y, inner, headH)
  y += headH

  ctx.fillStyle = BLACK
  ctx.font = `400 26px ${SERIF}`
  sheet.items.forEach((item, rowIndex) => {
    const cells = [
      String(rowIndex + 1),
      item.name,
      item.quantity ? number(item.quantity) : '',
      item.unit,
      item.days ? number(item.days) : '',
      item.unit_price ? number(item.unit_price) : '',
      quoteLineTotal(item) ? number(quoteLineTotal(item)) : '',
      item.note,
    ]
    const wrapped = cells.map((cell, index) => wrap(ctx, cell, columns[index] - 24))
    const lineH = 34
    const rowH = Math.max(96, Math.max(...wrapped.map(lines => lines.length)) * lineH + 34)
    wrapped.forEach((lines, index) => {
      lines.forEach((line, row) => ctx.fillText(line, xs[index] + columns[index] / 2, y + rowH / 2 - ((lines.length - 1) * lineH) / 2 + row * lineH, columns[index] - 16))
    })
    for (let index = 1; index < columns.length; index++) {
      ctx.beginPath(); ctx.moveTo(xs[index], y); ctx.lineTo(xs[index], y + rowH); ctx.stroke()
    }
    ctx.strokeRect(left, y, inner, rowH)
    y += rowH
  })

  // Total
  const totalH = 62
  ctx.font = `700 30px ${SERIF}`
  ctx.fillText('TỔNG CỘNG:', (left + xs[6]) / 2, y + totalH / 2)
  ctx.fillText(number(quoteTotal(sheet.items)), xs[6] + columns[6] / 2, y + totalH / 2, columns[6] - 10)
  ctx.beginPath(); ctx.moveTo(xs[6], y); ctx.lineTo(xs[6], y + totalH); ctx.moveTo(xs[7], y); ctx.lineTo(xs[7], y + totalH); ctx.stroke()
  ctx.strokeRect(left, y, inner, totalH)
  y += totalH

  // Notes
  const notes = sheet.notes.map(note => note.trim()).filter(Boolean)
  if (notes.length) {
    y += 36
    const noteX = left + columns[0]
    ctx.fillStyle = YELLOW
    ctx.fillRect(noteX, y, right - noteX, 50)
    ctx.strokeRect(noteX, y, right - noteX, 50)
    ctx.fillStyle = BLACK
    ctx.textAlign = 'left'
    ctx.font = `700 30px ${SERIF}`
    ctx.fillText('Ghi chú:', noteX + 8, y + 27)
    y += 50
    ctx.font = `400 25px ${SERIF}`
    for (const note of notes) {
      const lines = wrap(ctx, `- ${note.replace(/^[-–•]\s*/, '')}`, right - noteX - 20)
      const h = lines.length * 32 + 8
      lines.forEach((line, index) => ctx.fillText(line, noteX + 8, y + 20 + index * 32))
      ctx.strokeRect(noteX, y, right - noteX, h)
      y += h
    }
  }

  // Signature (studio)
  y += 50
  const centerX = right - 330
  ctx.textAlign = 'center'
  ctx.fillStyle = BLACK
  ctx.font = `italic 400 25px ${SERIF}`
  ctx.fillText(`Ngày ${pad(sheet.date.getDate())} tháng ${pad(sheet.date.getMonth() + 1)} năm ${sheet.date.getFullYear()}`, centerX, y)
  ctx.font = `700 27px ${SERIF}`
  ctx.fillText((sheet.signer.role || 'Đại diện').toUpperCase(), centerX, y + 44)
  const signTop = y + 72
  const signH = 150
  const signature = sheet.signer.signature as HTMLImageElement | HTMLCanvasElement | null
  if (signature) {
    const w0 = 'naturalWidth' in signature ? signature.naturalWidth : signature.width
    const h0 = 'naturalHeight' in signature ? signature.naturalHeight : signature.height
    if (w0 && h0) {
      const scale = Math.min(380 / w0, signH / h0)
      ctx.drawImage(signature, centerX - (w0 * scale) / 2, signTop + (signH - h0 * scale) / 2, w0 * scale, h0 * scale)
    }
  }
  ctx.font = `700 28px ${SERIF}`
  ctx.fillText(sheet.signer.name, centerX, signTop + signH + 30)
  ctx.textAlign = 'left'
  return signTop + signH + 80
}

export function renderQuoteDocument(sheet: QuoteSheet): HTMLCanvasElement {
  const scratch = document.createElement('canvas')
  scratch.width = WIDTH
  scratch.height = 5000
  const draft = scratch.getContext('2d')
  if (!draft) throw new Error('Trình duyệt không hỗ trợ tạo ảnh.')
  draft.fillStyle = '#ffffff'
  draft.fillRect(0, 0, WIDTH, scratch.height)
  const used = Math.min(scratch.height, draw(draft, sheet))
  const height = Math.max(A4_HEIGHT, Math.ceil(used + M))
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ tạo ảnh.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, WIDTH, height)
  ctx.drawImage(scratch, 0, 0, WIDTH, used, 0, 0, WIDTH, used)
  return canvas
}
