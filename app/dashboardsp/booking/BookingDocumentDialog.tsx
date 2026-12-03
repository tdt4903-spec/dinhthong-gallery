'use client'

import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { renderBookingDocument } from '@/lib/booking-document'
import DocumentDialog, { type Signer, slugName, titleCase } from './DocumentDialog'

export type DocumentBooking = {
  id: string
  full_name: string
  phone: string
  email: string
  zalo: string
  service_name: string
  package_name: string
  package_id?: string | null
  package_price: number
  service_price: number
  base_price: number | null
  people_count: number | null
  unit_price: number | null
  session_count: number
  session_percent: number
  event_date: string | null
  location: string
  title: string
  note: string
  payment_option: string
  payment_percent: number
  payment_amount: number
  transferred: boolean
  status: string
  created_at: string
}

type Studio = {
  phone: string
  email: string
  bankName: string
  accountNumber: string
  accountHolder: string
  transferContent: string
}

/** Booking sheet for the customer: "Xác nhận lịch chụp" once confirmed, otherwise "Phiếu đặt lịch". */
export default function BookingDocumentDialog({
  booking,
  packageDescription,
  studio,
  supabase,
  dark,
  onClose,
}: {
  booking: DocumentBooking
  packageDescription: string
  studio: Studio
  supabase: SupabaseClient
  dark: boolean
  onClose: () => void
}) {
  const confirmed = booking.status === 'confirmed' || booking.status === 'done'

  const build = useCallback((signer: Signer) => {
    const total = booking.package_price || booking.service_price || 0
    const paymentLabel = booking.payment_option === 'deposit'
      ? `Đặt cọc ${booking.payment_percent || 0}%`
      : booking.payment_option === 'full' ? 'Thanh toán toàn bộ trước' : ''
    return renderBookingDocument({
      kind: confirmed ? 'confirmation' : 'booking',
      code: `DT-${booking.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
      issuedAt: new Date(),
      studio: { name: 'Dinh Thong Gallery', phone: studio.phone, email: studio.email, website: 'dinhthongphotos.io.vn' },
      customer: { name: booking.full_name, phone: booking.phone, email: booking.email, zalo: booking.zalo },
      service: booking.service_name,
      packageName: booking.package_name,
      packageDescription,
      peopleCount: booking.people_count,
      unitPrice: booking.unit_price,
      sessionCount: booking.session_count,
      sessionPercent: booking.session_percent,
      basePrice: booking.base_price,
      total,
      payment: paymentLabel && booking.payment_amount > 0 ? { label: paymentLabel, amount: booking.payment_amount, paid: booking.transferred } : null,
      bank: studio.bankName && studio.accountNumber
        ? { bankName: studio.bankName, accountNumber: studio.accountNumber, accountHolder: studio.accountHolder, content: studio.transferContent.replace(/\{PHONE\}/gi, booking.phone).replace(/\{NAME\}/gi, booking.full_name) }
        : null,
      eventDate: booking.event_date,
      location: booking.location,
      title: booking.title,
      note: booking.note,
      signer,
    })
  }, [booking, confirmed, packageDescription, studio])

  const name = slugName(booking.full_name) || 'khach-hang'
  return (
    <DocumentDialog
      heading={`${confirmed ? 'Xác nhận lịch' : 'Phiếu đặt lịch'} · ${booking.full_name}`}
      fileName={`${confirmed ? 'xac-nhan-lich' : 'phieu-dat-lich'}-${name}-${(booking.event_date || '').slice(0, 10) || 'chua-chon-ngay'}.png`}
      printTitle={confirmed ? 'Xác nhận lịch chụp' : 'Phiếu đặt lịch'}
      fallbackSignerName={studio.accountHolder ? titleCase(studio.accountHolder) : ''}
      build={build}
      controls={!confirmed && (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] leading-5 text-amber-700">
          Lịch này chưa “Đã xác nhận”, nên phiếu ghi “Chờ xác nhận”. Xác nhận lịch để in phiếu “Xác nhận lịch chụp”.
        </p>
      )}
      supabase={supabase}
      dark={dark}
      onClose={onClose}
    />
  )
}
