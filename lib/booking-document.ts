/**
 * Draws a booking quote / confirmation sheet ("Báo giá" / "Xác nhận lịch
 * chụp") onto a canvas, so the studio can print it or save it as an image to
 * send to the customer. Drawn directly (no HTML screenshot library) so the
 * result is the same on every device and works offline.
 */

export type BookingDocumentKind = 'booking' | 'confirmation'

export type BookingDocumentData = {
  kind: BookingDocumentKind
  code: string
  issuedAt: Date
  studio: { name: string; phone?: string; email?: string; website?: string }
  customer: { name: string; phone?: string; email?: string; zalo?: string }
  service: string
  packageName: string
  packageDescription?: string
  peopleCount?: number | null
  unitPrice?: number | null
  sessionCount?: number | null
  sessionPercent?: number | null
  basePrice?: number | null
  total: number
  payment: { label: string; amount: number; paid: boolean } | null
  bank?: { bankName: string; accountNumber: string; accountHolder: string; content: string } | null
  eventDate: string | null
  location?: string
  title?: string
  note?: string
  signer: { name: string; role: string; signature?: CanvasImageSource | null }
}

const WIDTH = 1240 // A4 width at 150 dpi
const A4_HEIGHT = 1754
const MARGIN = 96
const INK = '#17231e'
const MUTED = '#5f6f68'
const LINE = '#d9e2dc'
const ACCENT = '#1d6b52'
const SOFT = '#f2f6f1'
const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
const SERIF = 'Georgia, "Times New Roman", serif'

export function formatMoney(value?: number | null) {
  return value ? `${new Intl.NumberFormat('vi-VN').format(value)} ₫` : 'Liên hệ'
}

export function formatShootDate(value?: string | null) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return 'Chưa chọn ngày'
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  const weekday = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'][date.getDay()]
  return `${weekday}, ${match[3]}/${match[2]}/${match[1]}`
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function font(weight: number, size: number, family = SANS) {
  return `${weight} ${size}px ${family}`
}

/** Break text into lines that fit `maxWidth`, keeping the author's own line breaks. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of String(text || '').split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (!words.length) { lines.push(''); continue }
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (ctx.measureText(next).width <= maxWidth || !line) {
        // A single word longer than the line is cut by characters.
        if (!line && ctx.measureText(word).width > maxWidth) {
          let piece = ''
          for (const char of word) {
            if (ctx.measureText(piece + char).width > maxWidth && piece) { lines.push(piece); piece = '' }
            piece += char
          }
          line = piece
        } else line = next
      } else {
        lines.push(line)
        line = word
      }
    }
    lines.push(line)
  }
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** Draw wrapped text; returns the y below the last line. */
function paragraph(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const lines = wrap(ctx, text, maxWidth)
  lines.forEach((line, index) => ctx.fillText(line, x, y + index * lineHeight))
  return y + lines.length * lineHeight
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

function sectionTitle(ctx: CanvasRenderingContext2D, label: string, y: number) {
  ctx.fillStyle = ACCENT
  ctx.font = font(700, 17)
  ctx.letterSpacing = '3px'
  ctx.fillText(label.toUpperCase(), MARGIN, y)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = LINE
  ctx.fillRect(MARGIN, y + 14, WIDTH - MARGIN * 2, 2)
  return y + 52
}

/** Label/value pairs laid out in two columns; returns the y below them. */
function infoGrid(ctx: CanvasRenderingContext2D, rows: [string, string][], y: number) {
  const columnWidth = (WIDTH - MARGIN * 2 - 40) / 2
  let rowTop = y
  for (let index = 0; index < rows.length; index += 2) {
    let rowBottom = rowTop
    for (let column = 0; column < 2; column++) {
      const row = rows[index + column]
      if (!row) continue
      const x = MARGIN + column * (columnWidth + 40)
      ctx.fillStyle = MUTED
      ctx.font = font(500, 18)
      ctx.fillText(row[0], x, rowTop)
      ctx.fillStyle = INK
      ctx.font = font(600, 24)
      rowBottom = Math.max(rowBottom, paragraph(ctx, row[1] || '—', x, rowTop + 34, columnWidth, 32))
    }
    rowTop = rowBottom + 18
  }
  return rowTop
}

/** One line of the price table: label left, value right. */
function priceRow(ctx: CanvasRenderingContext2D, label: string, value: string, y: number, detail?: string) {
  const right = WIDTH - MARGIN
  ctx.fillStyle = INK
  ctx.font = font(600, 24)
  ctx.textAlign = 'right'
  ctx.fillText(value, right - 24, y)
  const valueWidth = ctx.measureText(value).width
  ctx.textAlign = 'left'
  ctx.fillStyle = MUTED
  ctx.font = font(500, 21)
  let bottom = paragraph(ctx, label, MARGIN + 24, y, right - MARGIN - 96 - valueWidth, 30)
  if (detail) {
    ctx.fillStyle = MUTED
    ctx.font = font(400, 18)
    bottom = paragraph(ctx, detail, MARGIN + 24, bottom + 4, right - MARGIN - 120 - valueWidth, 27)
  }
  ctx.fillStyle = LINE
  ctx.fillRect(MARGIN + 24, bottom + 4, WIDTH - MARGIN * 2 - 48, 1)
  return bottom + 34
}

function drawBody(ctx: CanvasRenderingContext2D, data: BookingDocumentData): number {
  const right = WIDTH - MARGIN
  const confirmed = data.kind === 'confirmation'

  // Header band
  ctx.fillStyle = ACCENT
  ctx.fillRect(0, 0, WIDTH, 14)
  ctx.fillStyle = INK
  ctx.font = font(400, 40, SERIF)
  ctx.fillText(data.studio.name, MARGIN, 112)
  ctx.fillStyle = MUTED
  ctx.font = font(400, 19)
  const contact = [data.studio.phone, data.studio.email, data.studio.website].filter(Boolean).join('  ·  ')
  if (contact) paragraph(ctx, contact, MARGIN, 150, 560, 28)

  ctx.textAlign = 'right'
  ctx.fillStyle = ACCENT
  ctx.font = font(700, 38)
  ctx.fillText(confirmed ? 'XÁC NHẬN LỊCH CHỤP' : 'PHIẾU ĐẶT LỊCH CHỤP', right, 108)
  ctx.fillStyle = MUTED
  ctx.font = font(500, 19)
  const issued = data.issuedAt
  ctx.fillText(`Số: ${data.code}`, right, 146)
  ctx.fillText(`Ngày lập: ${pad(issued.getDate())}/${pad(issued.getMonth() + 1)}/${issued.getFullYear()}`, right, 174)
  ctx.textAlign = 'left'

  ctx.fillStyle = INK
  ctx.fillRect(MARGIN, 214, WIDTH - MARGIN * 2, 2)

  // Customer
  let y = sectionTitle(ctx, 'Thông tin khách hàng', 282)
  const customerRows: [string, string][] = [['Họ và tên', data.customer.name], ['Số điện thoại', data.customer.phone || '—']]
  if (data.customer.email) customerRows.push(['Email', data.customer.email])
  if (data.customer.zalo) customerRows.push(['Zalo', data.customer.zalo])
  y = infoGrid(ctx, customerRows, y)

  // Shoot date + place
  y = sectionTitle(ctx, 'Buổi chụp', y + 26)
  const boxTop = y - 8
  const dateText = formatShootDate(data.eventDate)
  ctx.font = font(400, 40, SERIF)
  const boxHeight = 132
  roundRect(ctx, MARGIN, boxTop, WIDTH - MARGIN * 2, boxHeight, 18)
  ctx.fillStyle = confirmed ? '#e8f3ec' : SOFT
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = confirmed ? ACCENT : LINE
  ctx.stroke()
  ctx.fillStyle = MUTED
  ctx.font = font(500, 18)
  ctx.fillText(confirmed ? 'Ngày chụp đã xác nhận' : 'Ngày chụp dự kiến', MARGIN + 30, boxTop + 44)
  ctx.fillStyle = INK
  ctx.font = font(400, 40, SERIF)
  ctx.fillText(dateText, MARGIN + 30, boxTop + 98)

  // Stamp on the right of the date box.
  const stampWidth = 290
  const stampX = right - stampWidth - 26
  const stampY = boxTop + 30
  ctx.save()
  roundRect(ctx, stampX, stampY, stampWidth, 72, 12)
  ctx.lineWidth = 3
  ctx.strokeStyle = confirmed ? ACCENT : '#b7791f'
  ctx.setLineDash(confirmed ? [] : [10, 7])
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = confirmed ? ACCENT : '#b7791f'
  ctx.font = font(800, 22)
  ctx.textAlign = 'center'
  ctx.fillText(confirmed ? '✓ ĐÃ XÁC NHẬN NGÀY' : 'CHỜ XÁC NHẬN', stampX + stampWidth / 2, stampY + 45)
  ctx.restore()

  y = boxTop + boxHeight + 40
  const placeRows: [string, string][] = [['Địa điểm', data.location || '—']]
  if (data.title) placeRows.push(['Nội dung buổi chụp', data.title])
  y = infoGrid(ctx, placeRows, y)
  if (data.note) {
    ctx.fillStyle = MUTED
    ctx.font = font(500, 18)
    ctx.fillText('Ghi chú', MARGIN, y)
    ctx.fillStyle = INK
    ctx.font = font(400, 21)
    y = paragraph(ctx, data.note, MARGIN, y + 32, WIDTH - MARGIN * 2, 30) + 14
  }

  // Service + price
  y = sectionTitle(ctx, 'Dịch vụ & chi phí', y + 26)
  y = priceRow(ctx, `Thể loại: ${data.service || '—'}`, '', y)
  y = priceRow(ctx, `Gói chụp: ${data.packageName || '—'}`, data.peopleCount ? '' : formatMoney(data.basePrice || data.total), y, data.packageDescription)
  if (data.peopleCount) {
    y = priceRow(ctx, `Số người: ${data.peopleCount} × ${formatMoney(data.unitPrice)}`, formatMoney(data.basePrice || data.total), y)
  }
  if (data.sessionCount && data.sessionCount > 1) {
    const extra = Math.max(0, data.total - (data.basePrice || 0))
    y = priceRow(ctx, `Số buổi: ${data.sessionCount} buổi`, `+ ${formatMoney(extra)}`, y)
  }

  // Total band
  roundRect(ctx, MARGIN, y - 10, WIDTH - MARGIN * 2, 84, 16)
  ctx.fillStyle = ACCENT
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = font(600, 24)
  ctx.fillText('TỔNG CHI PHÍ', MARGIN + 28, y + 42)
  ctx.textAlign = 'right'
  ctx.font = font(700, 40, SERIF)
  ctx.fillText(formatMoney(data.total), right - 28, y + 46)
  ctx.textAlign = 'left'
  y += 116

  if (data.payment && data.payment.amount > 0) {
    y = priceRow(ctx, `${data.payment.label}${data.payment.paid ? ' (đã nhận)' : ''}`, formatMoney(data.payment.amount), y)
    const rest = Math.max(0, data.total - (data.payment.paid ? data.payment.amount : 0))
    if (data.payment.paid && rest > 0) y = priceRow(ctx, 'Còn lại thanh toán sau buổi chụp', formatMoney(rest), y)
  }

  if (data.bank && data.payment && data.payment.amount > 0 && !data.payment.paid) {
    const bankTop = y + 6
    const rows: [string, string][] = [
      ['Ngân hàng', data.bank.bankName],
      ['Số tài khoản', data.bank.accountNumber],
      ['Chủ tài khoản', data.bank.accountHolder],
      ['Nội dung chuyển khoản', data.bank.content],
    ]
    roundRect(ctx, MARGIN, bankTop, WIDTH - MARGIN * 2, 250, 16)
    ctx.fillStyle = SOFT
    ctx.fill()
    ctx.fillStyle = ACCENT
    ctx.font = font(700, 17)
    ctx.letterSpacing = '2px'
    ctx.fillText('THÔNG TIN CHUYỂN KHOẢN', MARGIN + 28, bankTop + 42)
    ctx.letterSpacing = '0px'
    const columnWidth = (WIDTH - MARGIN * 2 - 56 - 40) / 2
    rows.forEach((row, index) => {
      const x = MARGIN + 28 + (index % 2) * (columnWidth + 40)
      const rowY = bankTop + 92 + Math.floor(index / 2) * 82
      ctx.fillStyle = MUTED
      ctx.font = font(500, 17)
      ctx.fillText(row[0], x, rowY)
      ctx.fillStyle = INK
      ctx.font = font(600, 22)
      ctx.fillText(row[1] || '—', x, rowY + 32, columnWidth)
    })
    y = bankTop + 250 + 40
  }

  // Signatures
  y = Math.max(y + 30, 0)
  const half = (WIDTH - MARGIN * 2) / 2
  ctx.fillStyle = MUTED
  ctx.font = font(400, 19)
  ctx.textAlign = 'center'
  ctx.fillText(`Ngày ${pad(issued.getDate())} tháng ${pad(issued.getMonth() + 1)} năm ${issued.getFullYear()}`, MARGIN + half * 1.5, y)
  y += 44
  ctx.fillStyle = INK
  ctx.font = font(700, 21)
  ctx.fillText('KHÁCH HÀNG', MARGIN + half * 0.5, y)
  ctx.fillText(data.signer.role.toUpperCase(), MARGIN + half * 1.5, y)
  ctx.fillStyle = MUTED
  ctx.font = font(400, 17)
  ctx.fillText('(Ký, ghi rõ họ tên)', MARGIN + half * 0.5, y + 30)
  ctx.fillText('(Ký, ghi rõ họ tên)', MARGIN + half * 1.5, y + 30)

  const signTop = y + 46
  const signBoxHeight = 150
  const signature = data.signer.signature
  if (signature) {
    const source = signature as HTMLImageElement | HTMLCanvasElement
    const naturalWidth = 'naturalWidth' in source ? source.naturalWidth : source.width
    const naturalHeight = 'naturalHeight' in source ? source.naturalHeight : source.height
    if (naturalWidth && naturalHeight) {
      const scale = Math.min(360 / naturalWidth, signBoxHeight / naturalHeight)
      const w = naturalWidth * scale
      const h = naturalHeight * scale
      ctx.drawImage(signature, MARGIN + half * 1.5 - w / 2, signTop + (signBoxHeight - h) / 2, w, h)
    }
  }
  ctx.fillStyle = INK
  ctx.font = font(600, 23)
  ctx.fillText(data.customer.name, MARGIN + half * 0.5, signTop + signBoxHeight + 40)
  ctx.fillText(data.signer.name, MARGIN + half * 1.5, signTop + signBoxHeight + 40)
  ctx.textAlign = 'left'

  return signTop + signBoxHeight + 70
}

/** Render the sheet. The canvas is A4-shaped, and taller only if the content needs it. */
export function renderBookingDocument(data: BookingDocumentData): HTMLCanvasElement {
  const scratch = document.createElement('canvas')
  scratch.width = WIDTH
  scratch.height = 4000
  const draft = scratch.getContext('2d')
  if (!draft) throw new Error('Trình duyệt không hỗ trợ tạo ảnh.')
  draft.fillStyle = '#ffffff'
  draft.fillRect(0, 0, WIDTH, scratch.height)
  draft.textBaseline = 'alphabetic'
  const used = drawBody(draft, data)

  const footerHeight = 90
  const height = Math.max(A4_HEIGHT, Math.ceil(used + footerHeight))
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ tạo ảnh.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, WIDTH, height)
  ctx.drawImage(scratch, 0, 0, WIDTH, used, 0, 0, WIDTH, used)

  ctx.fillStyle = LINE
  ctx.fillRect(MARGIN, height - footerHeight, WIDTH - MARGIN * 2, 1)
  ctx.fillStyle = MUTED
  ctx.font = font(400, 17)
  ctx.textAlign = 'center'
  ctx.fillText(
    data.kind === 'confirmation'
      ? 'Lịch chụp đã được studio xác nhận. Vui lòng liên hệ studio nếu cần thay đổi ngày.'
      : 'Lịch chụp được giữ sau khi studio xác nhận ngày.',
    WIDTH / 2,
    height - footerHeight + 44,
  )
  ctx.textAlign = 'left'
  return canvas
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Không tạo được ảnh.'))), 'image/png')
  })
}

/** Print the sheet on A4 through a hidden frame (no pop-up window needed). */
export function printBookingDocument(canvas: HTMLCanvasElement, title: string, landscape = false) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  const win = frame.contentWindow
  if (!doc || !win) { frame.remove(); throw new Error('Trình duyệt không cho in.') }
  doc.open()
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/[<&>"]/g, '')}</title>
<style>@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:0}html,body{margin:0;padding:0;background:#fff}img{display:block;width:100%;height:auto}</style>
</head><body><img alt=""></body></html>`)
  doc.close()
  const image = doc.querySelector('img') as HTMLImageElement
  image.onload = () => {
    win.focus()
    win.print()
    window.setTimeout(() => frame.remove(), 60_000)
  }
  image.src = canvas.toDataURL('image/png')
}
