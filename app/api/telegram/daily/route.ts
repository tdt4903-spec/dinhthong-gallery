import { NextRequest, NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/admin-auth'
import { claimOnce, isTelegramConfigured, notifyAdmins } from '@/lib/telegram'
import { pendingBookings, scheduleText, vnDate } from '@/lib/telegram-notify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Vercel Cron, 00:00 UTC = 7:00 Vietnam: today's and tomorrow's shoots. */
export async function GET(request: NextRequest) {
  // With CRON_SECRET set, Vercel sends it; without one, only Vercel's cron
  // user agent is accepted and the digest goes out at most once a day.
  const cronSecret = process.env.CRON_SECRET || ''
  const allowed = cronSecret
    ? request.headers.get('authorization') === `Bearer ${cronSecret}`
    : (request.headers.get('user-agent') || '').startsWith('vercel-cron/')
  if (!allowed) return NextResponse.json({ ok: false, error: 'Không có quyền.' }, { status: 401 })
  if (!isTelegramConfigured()) return NextResponse.json({ ok: true, skipped: 'telegram-not-configured' })
  if (!(await claimOnce(`daily:${vnDate()}`, 0))) return NextResponse.json({ ok: true, skipped: 'already-sent' })
  const admin = getAdminClient()
  if (!admin) return NextResponse.json({ ok: false, error: 'Thiếu cấu hình Supabase server.' }, { status: 500 })

  const today = await scheduleText(admin, vnDate(), vnDate(), '☀️ Chào buổi sáng! Lịch chụp hôm nay')
  const tomorrow = await scheduleText(admin, vnDate(1), vnDate(1), '📸 Ngày mai')
  const pending = (await pendingBookings(admin)).filter((b) => b.status === 'new').length
  const footer = pending ? `\n\n🔔 Có <b>${pending}</b> yêu cầu mới chưa liên hệ. Gửi /choxacnhan để xem.` : ''
  const sent = await notifyAdmins(`${today}\n\n${tomorrow}${footer}`)
  return NextResponse.json({ ok: true, sent })
}
