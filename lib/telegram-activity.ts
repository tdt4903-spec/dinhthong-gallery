// Browser side: tells the server about guest album activity so the studio's
// Telegram bot can report it. Fire-and-forget; the server throttles.
type Activity = {
  kind: 'selection' | 'download' | 'overload'
  albumId?: string
  albumTitle?: string
  actorKey?: string
  guestName?: string
  detail?: string
}

const lastSent = new Map<string, number>()

export function reportGuestActivity(activity: Activity, minGapMs = 60_000) {
  if (typeof window === 'undefined') return
  const key = `${activity.kind}:${activity.albumId || ''}`
  const now = Date.now()
  if (now - (lastSent.get(key) || 0) < minGapMs) return
  lastSent.set(key, now)
  try {
    void fetch('/api/telegram/activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(activity),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // Never disturb the guest.
  }
}
