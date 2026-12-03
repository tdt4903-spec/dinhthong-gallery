'use client'

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Copy, FileText, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { type QuoteItem, quoteLineTotal, quoteTotal, renderQuoteDocument } from '@/lib/quote-document'
import DocumentDialog, { type Signer, slugName } from './DocumentDialog'

type Quote = {
  id: string
  code: string
  recipient: string
  customer_phone: string
  intro: string
  items: QuoteItem[]
  notes: string
  total: number
  quote_date: string
  created_at: string
  updated_at: string
}

type Header = { quote_company: string; quote_phone: string; quote_email: string; quote_intro: string; quote_notes: string }
type Draft = Omit<Quote, 'id' | 'created_at' | 'updated_at' | 'total'> & { id: string | null }

const DEFAULT_INTRO = 'Lời đầu tiên, xin trân trọng cảm ơn quý khách hàng đã quan tâm đến dịch vụ của chúng tôi. Chúng tôi xin gửi đến quý khách hàng bảng báo giá như sau:'
const DEFAULT_NOTES = [
  'Giá trên đã bao gồm phí di chuyển trong nội thành, địa điểm quay',
  'Giá trên chưa bao gồm VAT 8% và mua hoá đơn 7%',
  'Chất lượng sản phẩm video 4k',
  'Tất cả các tài nguyên được sử dụng đều được mua bản quyền',
].join('\n')

const emptyItem = (): QuoteItem => ({ name: '', quantity: 1, unit: '', days: 1, unit_price: 0, note: '' })
const money = (value: number) => `${new Intl.NumberFormat('vi-VN').format(value)} ₫`
const today = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
const dateLabel = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}
const toDate = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date()
}
function newCode() {
  const now = new Date()
  const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  return `BG-${stamp}-${Math.floor(Math.random() * 900 + 100)}`
}
function cleanItems(items: unknown): QuoteItem[] {
  if (!Array.isArray(items)) return []
  return items.map(raw => {
    const item = (raw || {}) as Partial<QuoteItem>
    return {
      name: String(item.name || ''),
      quantity: Number(item.quantity) || 0,
      unit: String(item.unit || ''),
      days: item.days === null || item.days === undefined || item.days === ('' as unknown) ? null : Number(item.days) || null,
      unit_price: Number(item.unit_price) || 0,
      note: String(item.note || ''),
    }
  })
}

/**
 * "Báo giá" tab: quotes written for customers, kept only here (they never
 * become bookings). Each one opens as the studio's quote sheet to print or
 * send as an image.
 */
export default function QuotesPanel({
  supabase,
  dark,
  contactPhone,
  contactEmail,
  fallbackSignerName,
  confirm,
  alert,
}: {
  supabase: SupabaseClient
  dark: boolean
  contactPhone: string
  contactEmail: string
  fallbackSignerName: string
  confirm: (message: string, options: { title: string; detail: string }) => Promise<boolean>
  alert: (message: string) => void
}) {
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [loading, setLoading] = useState(true)
  const [tableMissing, setTableMissing] = useState(false)
  const [header, setHeader] = useState<Header>({ quote_company: 'DINH THONG PRODUCTIONS', quote_phone: contactPhone, quote_email: contactEmail, quote_intro: '', quote_notes: '' })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [viewing, setViewing] = useState<Quote | null>(null)

  const load = useCallback(async () => {
    const [quoteResult, headerResult] = await Promise.all([
      supabase.from('booking_quotes').select('*').order('created_at', { ascending: false }),
      supabase.from('booking_document_settings').select('quote_company,quote_phone,quote_email,quote_intro,quote_notes').eq('id', 'main').maybeSingle(),
    ])
    setTableMissing(Boolean(quoteResult.error))
    setQuotes(((quoteResult.data || []) as Quote[]).map(quote => ({ ...quote, items: cleanItems(quote.items) })))
    if (headerResult.data) {
      const data = headerResult.data as Partial<Header>
      setHeader(current => ({
        quote_company: data.quote_company || current.quote_company,
        quote_phone: data.quote_phone || current.quote_phone,
        quote_email: data.quote_email || current.quote_email,
        quote_intro: data.quote_intro || '',
        quote_notes: data.quote_notes || '',
      }))
    }
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => { if (active) return load() })
    return () => { active = false }
  }, [load])

  function startNew() {
    setDraft({
      id: null,
      code: newCode(),
      recipient: 'Quý khách hàng',
      customer_phone: '',
      intro: header.quote_intro || DEFAULT_INTRO,
      items: [emptyItem()],
      notes: header.quote_notes || DEFAULT_NOTES,
      quote_date: today(),
    })
  }

  function edit(quote: Quote, copy = false) {
    setDraft({
      id: copy ? null : quote.id,
      code: copy ? newCode() : quote.code,
      recipient: quote.recipient,
      customer_phone: quote.customer_phone,
      intro: quote.intro,
      items: quote.items.length ? quote.items.map(item => ({ ...item })) : [emptyItem()],
      notes: quote.notes,
      quote_date: copy ? today() : quote.quote_date,
    })
  }

  async function remove(quote: Quote) {
    if (!await confirm(`Xóa báo giá ${quote.code}?`, { title: 'Xóa báo giá?', detail: `Báo giá gửi ${quote.recipient} sẽ bị xóa.` })) return
    const { error } = await supabase.from('booking_quotes').delete().eq('id', quote.id)
    if (error) return alert(error.message)
    setQuotes(current => current.filter(item => item.id !== quote.id))
  }

  async function save(next: Draft, nextHeader: Header): Promise<Quote | null> {
    const items = next.items
      .map(item => ({ ...item, name: item.name.trim(), unit: item.unit.trim(), note: item.note.trim() }))
      .filter(item => item.name || item.unit_price)
    if (!items.length) { alert('Thêm ít nhất một dòng sản phẩm.'); return null }
    const row = {
      code: next.code,
      recipient: next.recipient.trim() || 'Quý khách hàng',
      customer_phone: next.customer_phone.trim(),
      intro: next.intro.trim(),
      items,
      notes: next.notes.trim(),
      total: quoteTotal(items),
      quote_date: next.quote_date || today(),
      updated_at: new Date().toISOString(),
    }
    const result = next.id
      ? await supabase.from('booking_quotes').update(row).eq('id', next.id).select('*').maybeSingle()
      : await supabase.from('booking_quotes').insert(row).select('*').maybeSingle()
    if (result.error || !result.data) { alert(result.error?.message || 'Không lưu được báo giá.'); return null }

    // The company block, intro and notes become the defaults for the next quote.
    const headerRow = { ...nextHeader, quote_intro: row.intro, quote_notes: row.notes }
    setHeader(headerRow)
    await supabase.from('booking_document_settings').upsert({ id: 'main', ...headerRow, updated_at: row.updated_at })

    const saved = { ...(result.data as Quote), items: cleanItems((result.data as Quote).items) }
    setQuotes(current => [saved, ...current.filter(item => item.id !== saved.id)])
    return saved
  }

  const build = useCallback((signer: Signer) => {
    const quote = viewing
    if (!quote) return document.createElement('canvas')
    return renderQuoteDocument({
      code: quote.code,
      date: toDate(quote.quote_date),
      company: header.quote_company,
      phone: header.quote_phone,
      email: header.quote_email,
      recipient: quote.recipient,
      customerPhone: quote.customer_phone,
      intro: quote.intro,
      items: quote.items,
      notes: quote.notes.split(/\r?\n/),
      signer,
    })
  }, [header.quote_company, header.quote_email, header.quote_phone, viewing])

  const card = dark ? 'border-white/10 bg-white/[0.025]' : 'border-black/[0.07] bg-white'

  return (
    <section className={`mt-4 overflow-hidden rounded-[20px] border sm:mt-5 ${card}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/10 p-3 sm:p-4">
        <div>
          <h2 className="font-serif text-lg sm:text-xl">Báo giá</h2>
          <p className="mt-0.5 text-[11px] opacity-40 sm:mt-1 sm:text-xs">Báo giá lưu riêng tại đây, không thêm vào yêu cầu đặt lịch.</p>
        </div>
        <button type="button" onClick={startNew} disabled={tableMissing} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40">
          <Plus className="h-4 w-4" /> Tạo báo giá
        </button>
      </div>

      {loading ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin opacity-30" /></div>
      ) : tableMissing ? (
        <p className="p-5 text-sm text-amber-700">Chưa tạo bảng lưu báo giá trên Supabase (booking_quotes).</p>
      ) : quotes.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-10 text-center">
          <FileText className="h-8 w-8 opacity-40" />
          <h3 className="font-semibold">Chưa có báo giá</h3>
          <p className="max-w-sm text-xs opacity-60">Tạo báo giá theo mẫu bảng (tên sản phẩm, số lượng, đơn giá, ghi chú), rồi in hoặc tải ảnh gửi khách.</p>
        </div>
      ) : (
        <div className="divide-y divide-current/10">
          {quotes.map(quote => (
            <article key={quote.id} className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
              <button type="button" onClick={() => setViewing(quote)} className="min-w-0 flex-1 text-left">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] opacity-45">{quote.code} · {dateLabel(quote.quote_date)}</div>
                <div className="mt-1 truncate font-semibold">{quote.recipient}{quote.customer_phone ? ` · ${quote.customer_phone}` : ''}</div>
                <div className="mt-0.5 truncate text-xs opacity-55">{quote.items.map(item => item.name).filter(Boolean).join(', ')}</div>
              </button>
              <div className="font-serif text-lg text-emerald-700">{money(quote.total)}</div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setViewing(quote)} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white"><FileText className="h-4 w-4" /> In / tải ảnh</button>
                <button type="button" aria-label={`Sửa báo giá ${quote.code}`} onClick={() => edit(quote)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-current/10"><Pencil className="h-4 w-4" /></button>
                <button type="button" aria-label={`Nhân bản báo giá ${quote.code}`} title="Nhân bản" onClick={() => edit(quote, true)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-current/10"><Copy className="h-4 w-4" /></button>
                <button type="button" aria-label={`Xóa báo giá ${quote.code}`} onClick={() => void remove(quote)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-500/20 text-red-500"><Trash2 className="h-4 w-4" /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      {draft && (
        <QuoteEditor
          draft={draft}
          header={header}
          dark={dark}
          onClose={() => setDraft(null)}
          onSave={async (next, nextHeader) => {
            const saved = await save(next, nextHeader)
            if (saved) { setDraft(null); setViewing(saved) }
          }}
        />
      )}

      {viewing && (
        <DocumentDialog
          heading={`Báo giá ${viewing.code} · ${viewing.recipient}`}
          fileName={`bao-gia-${slugName(viewing.recipient) || 'khach-hang'}-${viewing.quote_date}.png`}
          printTitle={`Báo giá ${viewing.code}`}
          landscape
          fallbackSignerName={fallbackSignerName}
          build={build}
          controls={<button type="button" onClick={() => { const quote = viewing; setViewing(null); edit(quote) }} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-current/15 text-sm font-semibold"><Pencil className="h-4 w-4" /> Sửa báo giá</button>}
          supabase={supabase}
          dark={dark}
          onClose={() => setViewing(null)}
        />
      )}
    </section>
  )
}

function QuoteEditor({
  draft: initial,
  header: initialHeader,
  dark,
  onClose,
  onSave,
}: {
  draft: Draft
  header: Header
  dark: boolean
  onClose: () => void
  onSave: (draft: Draft, header: Header) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [header, setHeader] = useState(initialHeader)
  const [saving, setSaving] = useState(false)
  const input = `h-11 w-full min-w-0 rounded-xl border px-3 text-sm outline-none focus:border-emerald-600 ${dark ? 'border-white/10 bg-white/[0.04]' : 'border-black/[0.08] bg-[#f3f5f3]'}`
  const area = `w-full rounded-xl border px-3 py-2.5 text-sm leading-6 outline-none focus:border-emerald-600 ${dark ? 'border-white/10 bg-white/[0.04]' : 'border-black/[0.08] bg-[#f3f5f3]'}`
  const total = quoteTotal(draft.items)

  const setItem = (index: number, patch: Partial<QuoteItem>) =>
    setDraft(current => ({ ...current, items: current.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) }))
  const digits = (value: string) => Number(value.replace(/\D/g, '')) || 0
  const grouped = (value: number) => (value ? new Intl.NumberFormat('vi-VN').format(value) : '')

  async function submit() {
    setSaving(true)
    try { await onSave(draft, header) } finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-[9998] flex items-end justify-center sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="quote-editor-title">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-[#02110b]/72 backdrop-blur-[6px]" />
      <div className={`relative flex max-h-[96dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-[24px] border shadow-2xl sm:rounded-[24px] ${dark ? 'border-white/10 bg-[#081710] text-white' : 'border-black/10 bg-[#fbfcf7] text-[#10261d]'}`}>
        <div className="flex items-center gap-3 border-b border-current/10 px-4 py-3 sm:px-5">
          <div className="flex-1">
            <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-700/70">{draft.code}</p>
            <h3 id="quote-editor-title" className="font-serif text-lg font-semibold sm:text-xl">{draft.id ? 'Sửa báo giá' : 'Tạo báo giá'}</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/5"><X className="h-5 w-5" /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          <details className="rounded-2xl border border-current/10 p-3">
            <summary className="cursor-pointer text-xs font-semibold">Thông tin studio trên báo giá: <span className="opacity-60">{header.quote_company} · {header.quote_phone || 'chưa có ĐT'} · {header.quote_email || 'chưa có email'}</span></summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field label="Tên studio / công ty"><input value={header.quote_company} onChange={event => setHeader({ ...header, quote_company: event.target.value })} className={input} /></Field>
              <Field label="Điện thoại"><input value={header.quote_phone} onChange={event => setHeader({ ...header, quote_phone: event.target.value })} className={input} inputMode="tel" /></Field>
              <Field label="Email"><input value={header.quote_email} onChange={event => setHeader({ ...header, quote_email: event.target.value })} className={input} inputMode="email" /></Field>
            </div>
          </details>

          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <Field label="Kính gửi"><input value={draft.recipient} onChange={event => setDraft({ ...draft, recipient: event.target.value })} className={input} placeholder="Quý khách hàng" /></Field>
            <Field label="SĐT khách (không bắt buộc)"><input value={draft.customer_phone} onChange={event => setDraft({ ...draft, customer_phone: event.target.value })} className={input} inputMode="tel" /></Field>
            <Field label="Ngày báo giá"><input type="date" value={draft.quote_date} onChange={event => setDraft({ ...draft, quote_date: event.target.value })} className={input} /></Field>
          </div>
          <Field label="Lời mở đầu"><textarea rows={2} value={draft.intro} onChange={event => setDraft({ ...draft, intro: event.target.value })} className={area} /></Field>

          <div>
            <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] opacity-50">Sản phẩm / dịch vụ</div>
            <div className="hidden grid-cols-[34px_minmax(0,2fr)_72px_110px_84px_130px_120px_minmax(0,2fr)_40px] gap-2 px-1 pb-1 text-[10px] font-bold uppercase tracking-[0.08em] opacity-50 lg:grid">
              <span>STT</span><span>Tên sản phẩm</span><span>Số lượng</span><span>ĐVT</span><span>Thời gian (ngày)</span><span>Đơn giá</span><span>Thành tiền</span><span>Ghi chú</span><span />
            </div>
            <div className="space-y-2">
              {draft.items.map((item, index) => (
                <div key={index} className="grid grid-cols-2 gap-2 rounded-2xl border border-current/10 p-2 sm:grid-cols-4 lg:grid-cols-[34px_minmax(0,2fr)_72px_110px_84px_130px_120px_minmax(0,2fr)_40px] lg:items-center lg:rounded-xl lg:border-0 lg:p-1">
                  <div className="col-span-2 flex items-center justify-between text-xs font-bold opacity-60 sm:col-span-4 lg:col-span-1 lg:justify-center">
                    <span>{index + 1}</span>
                    <button type="button" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) })} disabled={draft.items.length === 1} aria-label={`Xóa dòng ${index + 1}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-red-500 disabled:opacity-30 lg:hidden"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <Cell label="Tên sản phẩm" wide><input value={item.name} onChange={event => setItem(index, { name: event.target.value })} className={input} placeholder="Ví dụ: Máy quay rộng" /></Cell>
                  <Cell label="Số lượng"><input inputMode="decimal" value={item.quantity || ''} onChange={event => setItem(index, { quantity: Number(event.target.value.replace(',', '.')) || 0 })} className={`${input} text-center`} /></Cell>
                  <Cell label="ĐVT"><input value={item.unit} onChange={event => setItem(index, { unit: event.target.value })} className={`${input} text-center`} placeholder="Máy" /></Cell>
                  <Cell label="Thời gian (ngày)"><input inputMode="decimal" value={item.days ?? ''} onChange={event => setItem(index, { days: event.target.value.trim() ? Number(event.target.value.replace(',', '.')) || null : null })} className={`${input} text-center`} placeholder="—" /></Cell>
                  <Cell label="Đơn giá"><input inputMode="numeric" value={grouped(item.unit_price)} onChange={event => setItem(index, { unit_price: digits(event.target.value) })} className={`${input} text-right`} placeholder="0" /></Cell>
                  <Cell label="Thành tiền"><div className="flex h-11 items-center justify-end px-1 text-sm font-semibold text-emerald-700">{grouped(quoteLineTotal(item)) || '—'}</div></Cell>
                  <Cell label="Ghi chú" wide><textarea rows={1} value={item.note} onChange={event => setItem(index, { note: event.target.value })} className={`${area} min-h-11 resize-y py-2`} placeholder="Ví dụ: Quay chất lượng 4k" /></Cell>
                  <button type="button" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) })} disabled={draft.items.length === 1} aria-label={`Xóa dòng ${index + 1}`} className="hidden h-10 w-10 items-center justify-center rounded-lg text-red-500 disabled:opacity-30 lg:flex"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setDraft({ ...draft, items: [...draft.items, emptyItem()] })} disabled={draft.items.length >= 100} className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-dashed border-emerald-600/50 px-4 text-xs font-semibold text-emerald-700"><Plus className="h-4 w-4" /> Thêm dòng</button>
            <p className="mt-1 text-[11px] opacity-50">Thành tiền = số lượng × đơn giá × số ngày (bỏ trống số ngày = 1).</p>
          </div>

          <Field label="Ghi chú (mỗi dòng một ý)"><textarea rows={4} value={draft.notes} onChange={event => setDraft({ ...draft, notes: event.target.value })} className={area} /></Field>
        </div>

        <div className="flex items-center gap-3 border-t border-current/10 p-4 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] opacity-60">Tổng cộng</div>
            <div className="truncate font-serif text-xl text-emerald-700">{money(total)}</div>
          </div>
          <button type="button" onClick={() => void submit()} disabled={saving} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} Lưu & xem phiếu
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[11px] font-semibold opacity-60">{label}</span>
      {children}
    </label>
  )
}

/** A table cell on large screens; a labelled field in the stacked card on phones. */
function Cell({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`block min-w-0 ${wide ? 'col-span-2 sm:col-span-4 lg:col-span-1' : ''}`}>
      <span className="mb-1 block text-[10px] font-semibold opacity-55 lg:sr-only">{label}</span>
      {children}
    </label>
  )
}
