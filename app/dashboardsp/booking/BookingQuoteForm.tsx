'use client'

import { useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { FileSignature, Loader2, X } from 'lucide-react'
import { type PeoplePriceTier, quotePeople, quoteSessions } from '@/lib/booking-pricing'

type Service = {
  id: string
  name: string
  active: boolean
  collect_people: boolean
  people_price_tiers: PeoplePriceTier[]
  collect_sessions: boolean
  session_percentages: number[]
}

type Package = {
  id: string
  service_type_id: string
  name: string
  price: number
  active: boolean
  position: number
}

export type CreatedBooking = { id: string; confirmed: boolean }

const money = (value?: number | null) => (value ? `${new Intl.NumberFormat('vi-VN').format(value)} ₫` : '—')

/**
 * The studio adds a customer's booking or a price quote itself (phone call,
 * Zalo chat…). Saved like a booking from the website, so the list, calendar
 * and Google Calendar all treat it the same; then the sheet for the customer
 * opens.
 */
export default function BookingQuoteForm({
  services,
  packages,
  depositPercent,
  supabase,
  dark,
  onClose,
  onCreated,
}: {
  services: Service[]
  packages: Package[]
  depositPercent: number
  supabase: SupabaseClient
  dark: boolean
  onClose: () => void
  onCreated: (created: CreatedBooking) => void | Promise<void>
}) {
  const activeServices = services.filter(service => service.active)
  const [serviceId, setServiceId] = useState(activeServices[0]?.id || '')
  const [packageId, setPackageId] = useState('')
  const [peopleCount, setPeopleCount] = useState('')
  const [sessionCount, setSessionCount] = useState(1)
  const [paymentOption, setPaymentOption] = useState<'later' | 'deposit' | 'full'>('later')
  const [customPrice, setCustomPrice] = useState('')
  const [confirmNow, setConfirmNow] = useState(true)
  const [form, setForm] = useState({ full_name: '', phone: '', email: '', zalo: '', event_date: '', location: '', title: '', note: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const service = activeServices.find(item => item.id === serviceId) || null
  const servicePackages = useMemo(
    () => packages.filter(item => item.service_type_id === serviceId && item.active).sort((a, b) => a.position - b.position),
    [packages, serviceId]
  )
  const selectedPackage = servicePackages.find(item => item.id === packageId) || null
  const peopleQuote = service?.collect_people ? quotePeople(service.people_price_tiers || [], Number(peopleCount)) : null
  const basePrice = service?.collect_people ? peopleQuote?.total || 0 : selectedPackage?.price || 0
  const percentages = service?.collect_sessions ? service.session_percentages || [] : []
  const sessionQuote = quoteSessions(basePrice, percentages, sessionCount)
  const listPrice = sessionQuote?.total || 0
  const finalPrice = customPrice.trim() ? Number(customPrice.replace(/\D/g, '')) : listPrice
  const paymentAmount = paymentOption === 'deposit' ? Math.ceil(finalPrice * depositPercent / 100) : paymentOption === 'full' ? finalPrice : 0

  const update = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!service) return setError('Chọn thể loại chụp.')
    if (!selectedPackage) return setError('Chọn gói chụp.')
    if (service.collect_people && !peopleQuote) return setError('Số người chưa có trong bảng giá của thể loại này.')
    if (!sessionQuote) return setError('Số buổi chưa hợp lệ.')
    if (!form.full_name.trim() || !form.phone.trim()) return setError('Nhập họ tên và số điện thoại khách.')
    if (!form.event_date) return setError('Chọn ngày chụp.')
    if (!form.location.trim()) return setError('Nhập địa điểm / địa chỉ.')
    if (customPrice.trim() && (!Number.isSafeInteger(finalPrice) || finalPrice <= 0)) return setError('Giá chốt chưa hợp lệ.')

    setSaving(true)
    try {
      const id = crypto.randomUUID()
      // Same insert as the website: the database fills names and prices from the package.
      const { error: insertError } = await supabase.from('booking_requests').insert({
        id,
        session_count: sessionCount,
        ...(service.collect_people ? { people_count: Number(peopleCount) } : {}),
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        zalo: form.zalo.trim(),
        service_type_id: service.id,
        package_id: selectedPackage.id,
        event_date: form.event_date,
        location: form.location.trim(),
        title: form.title.trim(),
        note: form.note.trim(),
        payment_option: paymentOption,
        status: 'new',
        transferred: false,
      })
      if (insertError) throw insertError

      // Then the studio's own choices: an agreed price, and the status.
      const now = new Date().toISOString()
      const patch: Record<string, unknown> = {
        status: confirmNow ? 'confirmed' : 'contacted',
        updated_at: now,
        ...(confirmNow ? { confirmed_at: now } : {}),
      }
      if (customPrice.trim() && finalPrice !== listPrice) {
        patch.package_price = finalPrice
        patch.service_price = finalPrice
        patch.payment_amount = paymentAmount
      }
      const { error: updateError } = await supabase.from('booking_requests').update(patch).eq('id', id)
      if (updateError) throw updateError

      await onCreated({ id, confirmed: confirmNow })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : (caught as { message?: string })?.message || 'Không lưu được lịch.')
    } finally {
      setSaving(false)
    }
  }

  const input = `h-11 w-full rounded-xl border px-3 text-sm outline-none focus:border-emerald-600 ${dark ? 'border-white/10 bg-white/[0.04]' : 'border-black/[0.08] bg-[#f3f5f3]'}`
  const chip = (active: boolean) => `min-h-10 rounded-xl border px-3 text-xs font-semibold ${active ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-current/15'}`

  return (
    <div className="fixed inset-0 z-[9998] flex items-end justify-center sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="booking-quote-title">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-[#02110b]/72 backdrop-blur-[6px]" />
      <form onSubmit={submit} className={`relative flex max-h-[96dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[24px] border shadow-2xl sm:rounded-[24px] ${dark ? 'border-white/10 bg-[#081710] text-white' : 'border-black/10 bg-[#fbfcf7] text-[#10261d]'}`}>
        <div className="flex items-center gap-3 border-b border-current/10 px-4 py-3 sm:px-5">
          <div className="flex-1">
            <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-700/70">Studio tự thêm</p>
            <h3 id="booking-quote-title" className="font-serif text-lg font-semibold sm:text-xl">Thêm lịch khách / báo giá</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/5"><X className="h-5 w-5" /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          <Group title="Dịch vụ">
            <div className="grid gap-3 sm:grid-cols-2">
              <Labeled label="Thể loại">
                <select value={serviceId} onChange={event => { setServiceId(event.target.value); setPackageId(''); setPeopleCount(''); setSessionCount(1); setCustomPrice('') }} className={input}>
                  {activeServices.length === 0 && <option value="">Chưa có thể loại</option>}
                  {activeServices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Labeled>
              <Labeled label="Gói chụp">
                <select value={packageId} onChange={event => { setPackageId(event.target.value); setCustomPrice('') }} className={input}>
                  <option value="">Chọn gói…</option>
                  {servicePackages.map(item => <option key={item.id} value={item.id}>{item.name}{service?.collect_people ? '' : ` · ${money(item.price)}`}</option>)}
                </select>
              </Labeled>
              {service?.collect_people && (
                <Labeled label="Số người">
                  <input type="number" inputMode="numeric" min={1} value={peopleCount} onChange={event => { setPeopleCount(event.target.value); setCustomPrice('') }} className={input} placeholder="Ví dụ: 4" />
                </Labeled>
              )}
              {service?.collect_sessions && (
                <Labeled label="Số buổi" group>
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: percentages.length + 1 }, (_, index) => (
                      <button key={index} type="button" aria-pressed={sessionCount === index + 1} onClick={() => { setSessionCount(index + 1); setCustomPrice('') }} className={chip(sessionCount === index + 1)}>{index + 1} buổi</button>
                    ))}
                  </div>
                </Labeled>
              )}
            </div>
            <div className={`mt-3 grid gap-3 rounded-2xl border p-3 sm:grid-cols-2 ${dark ? 'border-white/10' : 'border-black/[0.08] bg-white'}`}>
              <div>
                <div className="text-[10px] font-semibold opacity-60">Giá theo bảng giá</div>
                <div className="mt-1 font-serif text-xl text-emerald-700">{money(listPrice)}</div>
                {peopleQuote && <div className="text-[11px] opacity-60">{peopleCount} người × {money(peopleQuote.unitPrice)}</div>}
              </div>
              <Labeled label="Giá chốt với khách (bỏ trống = theo bảng giá)">
                <input inputMode="numeric" value={customPrice ? new Intl.NumberFormat('vi-VN').format(Number(customPrice.replace(/\D/g, '')) || 0) : ''}
                  onChange={event => setCustomPrice(event.target.value.replace(/\D/g, ''))} placeholder={listPrice ? new Intl.NumberFormat('vi-VN').format(listPrice) : 'Ví dụ: 5.000.000'} className={input} />
              </Labeled>
            </div>
          </Group>

          <Group title="Khách hàng">
            <div className="grid gap-3 sm:grid-cols-2">
              <Labeled label="Họ và tên *"><input value={form.full_name} onChange={event => update('full_name', event.target.value)} className={input} autoComplete="off" /></Labeled>
              <Labeled label="Số điện thoại *"><input type="tel" inputMode="tel" value={form.phone} onChange={event => update('phone', event.target.value)} className={input} autoComplete="off" /></Labeled>
              <Labeled label="Email"><input type="email" inputMode="email" value={form.email} onChange={event => update('email', event.target.value)} className={input} autoComplete="off" /></Labeled>
              <Labeled label="Zalo"><input value={form.zalo} onChange={event => update('zalo', event.target.value)} className={input} autoComplete="off" /></Labeled>
            </div>
          </Group>

          <Group title="Buổi chụp">
            <div className="grid gap-3 sm:grid-cols-2">
              <Labeled label="Ngày chụp *"><input type="date" value={form.event_date} onChange={event => update('event_date', event.target.value)} className={input} /></Labeled>
              <Labeled label="Địa điểm / địa chỉ *"><input value={form.location} onChange={event => update('location', event.target.value)} className={input} /></Labeled>
              <Labeled label="Nội dung buổi chụp"><input value={form.title} onChange={event => update('title', event.target.value)} className={input} placeholder="Ví dụ: Kỷ yếu lớp 12A1" /></Labeled>
              <Labeled label="Ghi chú cho khách"><input value={form.note} onChange={event => update('note', event.target.value)} className={input} /></Labeled>
            </div>
          </Group>

          <Group title="Thanh toán & xác nhận">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Thanh toán">
              {([['later', 'Thanh toán sau'], ['deposit', `Cọc ${depositPercent}%`], ['full', 'Toàn bộ trước']] as const).map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={paymentOption === value} onClick={() => setPaymentOption(value)} className={chip(paymentOption === value)}>{label}</button>
              ))}
            </div>
            {paymentAmount > 0 && <p className="mt-2 text-xs opacity-70">Số tiền cần chuyển: <b className="text-emerald-700">{money(paymentAmount)}</b></p>}
            <label className={`mt-3 flex cursor-pointer items-start gap-3 rounded-2xl border p-3 ${confirmNow ? 'border-emerald-600 bg-emerald-600/10' : 'border-current/15'}`}>
              <input type="checkbox" checked={confirmNow} onChange={event => setConfirmNow(event.target.checked)} className="mt-0.5 h-5 w-5 accent-emerald-700" />
              <span>
                <span className="block text-sm font-semibold">Xác nhận ngày chụp luôn</span>
                <span className="block text-xs opacity-60">Ghi vào Google Lịch và in phiếu “Xác nhận lịch chụp”. Bỏ chọn để gửi phiếu “Báo giá”.</span>
              </span>
            </label>
          </Group>
        </div>

        <div className="border-t border-current/10 p-4 sm:px-5">
          {error && <p role="alert" className="mb-2 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-600">{error}</p>}
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[10px] opacity-60">Tổng chi phí</div>
              <div className="truncate font-serif text-xl text-emerald-700">{money(finalPrice)}</div>
            </div>
            <button type="submit" disabled={saving || !activeServices.length} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSignature className="h-4 w-4" />} Lưu & tạo phiếu
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] opacity-50">{title}</h4>
      {children}
    </section>
  )
}

function Labeled({ label, children, group = false }: { label: string; children: ReactNode; group?: boolean }) {
  const content = <><span className="mb-1 block text-[11px] font-semibold opacity-60">{label}</span>{children}</>
  // A group of buttons must not sit inside <label> (a click on the text would press the first one).
  return group
    ? <div role="group" aria-label={label} className="block min-w-0">{content}</div>
    : <label className="block min-w-0">{content}</label>
}
