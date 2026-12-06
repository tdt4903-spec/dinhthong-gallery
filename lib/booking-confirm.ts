// Confirms a booking: status -> confirmed, Google Calendar event, and the
// "Xác nhận đã nhận lịch" email to the customer. Shared by the dashboard
// (api/booking/email) and the Telegram bot.
import type { SupabaseClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'
import { syncBookingToCalendar } from '@/lib/google-calendar'

type BookingRow = Parameters<typeof syncBookingToCalendar>[0] & {
  id: string
  full_name?: string | null
  email?: string | null
  customer_confirmed_email_at?: string | null
}

function esc(value: unknown) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

export async function confirmBooking(admin: SupabaseClient, booking: BookingRow) {
  const now = new Date().toISOString()
  await admin
    .from('booking_requests')
    .update({ status: 'confirmed', confirmed_at: now, updated_at: now })
    .eq('id', booking.id)

  // A calendar failure never blocks the confirmation or the email.
  const calendar = await syncBookingToCalendar(booking)
  if (!calendar.ok && !('skipped' in calendar && calendar.skipped)) {
    console.error('[BOOKING CALENDAR]', { bookingId: booking.id, error: calendar.error })
  }

  const customerEmail = String(booking.email || '').trim()
  if (!customerEmail) {
    return { emailSent: false, calendar, warning: 'Đã xác nhận lịch nhưng khách không nhập Email.' }
  }
  if (booking.customer_confirmed_email_at) {
    return { emailSent: true, alreadySent: true, calendar }
  }

  const gmailUser = process.env.GMAIL_USER || ''
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD || ''
  if (!gmailUser || !gmailAppPassword) throw new Error('Thiếu cấu hình Gmail SMTP.')
  const transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: gmailUser, pass: gmailAppPassword } })

  await transporter.sendMail({
    from: `Dinh Thong Gallery <${gmailUser}>`,
    to: customerEmail,
    subject: 'Xác nhận đã nhận lịch',
    html: `
          <div style="
            font-family:Arial,sans-serif;
            max-width:680px;
            margin:auto;
            line-height:1.8;
            color:#222;
            font-size:16px;
          ">

            <p>
              Kính gửi Anh/Chị,
              <b>${esc(booking.full_name)}</b>
            </p>

            <p>
              Dinh Thong Gallery cảm ơn Anh/Chị
              <b>${esc(booking.full_name)}</b>
              đã tin tưởng và đặt lịch bên chúng tôi.
            </p>

            <p>
              Tôi xin xác nhận đã nhận được thông tin
              lịch hẹn của Anh/Chị và đã lưu lịch theo
              nội dung đã đăng ký.
            </p>

            <p>
              Tôi sẽ chủ động chuẩn bị và sắp xếp công
              việc để đảm bảo đúng thời gian đã thống nhất.
              Trường hợp Anh/Chị cần thay đổi thời gian
              hoặc bổ sung thêm yêu cầu, vui lòng thông báo
              sớm để tôi hỗ trợ và điều chỉnh lịch phù hợp.
            </p>

            <p>
              Hẹn gặp Anh/Chị theo lịch đã đặt.
            </p>

            <p style="margin-top:30px">
              Trân trọng,<br>
              <b>Đình Thông</b>
            </p>

          </div>
        `,
  })

  await admin.from('booking_requests').update({ customer_confirmed_email_at: now }).eq('id', booking.id)
  return { emailSent: true, calendar }
}
