import { NextRequest, NextResponse } from 'next/server'
import { isTelegramConfigured } from '@/lib/telegram'
import { notifyActivity, type ActivityKind } from '@/lib/telegram-notify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const KINDS: ActivityKind[] = ['selection', 'download', 'overload']

/** Guest album activity -> Telegram. Throttled server-side per album/guest. */
export async function POST(request: NextRequest) {
  if (!isTelegramConfigured()) return NextResponse.json({ ok: true, sent: false })
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  const kind = String(body?.kind || '') as ActivityKind
  if (!KINDS.includes(kind)) return NextResponse.json({ ok: false }, { status: 400 })
  const result = await notifyActivity({
    kind,
    albumId: String(body?.albumId || ''),
    albumTitle: String(body?.albumTitle || ''),
    actorKey: String(body?.actorKey || ''),
    guestName: String(body?.guestName || ''),
    detail: String(body?.detail || ''),
  })
  return NextResponse.json({ ok: true, ...result })
}
