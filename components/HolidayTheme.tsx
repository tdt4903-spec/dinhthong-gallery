'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { currentHoliday, holidayById, type ActiveHoliday, type HolidayParticle } from '@/lib/holidays'

// Admin and tool pages keep their normal look.
const EXCLUDED_PREFIXES = ['/admin', '/dashboardadmin', '/dashboardsp', '/dashboardpublic', '/money', '/workers', '/auth', '/snapselect-license']
const PREVIEW_KEY = 'dt_holiday_preview'
const DISMISS_KEY = 'dt_holiday_ribbon_closed'
const RECHECK_MS = 30 * 60_000

/**
 * Holiday id for this visit: "?holiday=<id>" previews a theme for the rest of
 * the browser session ("?holiday=off" turns it off, "?holiday=auto" resets).
 */
function readHolidayKey() {
  try {
    const param = new URLSearchParams(window.location.search).get('holiday')
    if (param === 'auto') sessionStorage.removeItem(PREVIEW_KEY)
    else if (param) sessionStorage.setItem(PREVIEW_KEY, param)
    const preview = sessionStorage.getItem(PREVIEW_KEY)
    if (preview) return preview === 'off' ? '' : `preview:${preview}`
  } catch {
    // Storage can be blocked; fall back to the calendar.
  }
  return currentHoliday()?.id ?? ''
}

function subscribe(onChange: () => void) {
  // Re-check periodically so a page left open rolls into or out of a holiday.
  const timer = setInterval(onChange, RECHECK_MS)
  return () => clearInterval(timer)
}

function resolveHoliday(key: string): ActiveHoliday | null {
  if (!key) return null
  if (key.startsWith('preview:')) return holidayById(key.slice(8))
  return currentHoliday()
}

export default function HolidayTheme() {
  const pathname = usePathname() || '/'
  const key = useSyncExternalStore(subscribe, readHolidayKey, () => '')
  const holiday = useMemo(() => resolveHoliday(key), [key])
  const excluded = EXCLUDED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  const active = excluded ? null : holiday

  useEffect(() => {
    const body = document.body
    if (!active) return
    body.dataset.holiday = active.id
    body.style.setProperty('--holiday-accent', active.accent)
    body.style.setProperty('--holiday-accent-dark', active.accentDark)
    body.style.setProperty('--holiday-tint', active.tint)
    return () => {
      delete body.dataset.holiday
      for (const name of ['--holiday-accent', '--holiday-accent-dark', '--holiday-tint']) body.style.removeProperty(name)
    }
  }, [active])

  if (!active) return null
  return (
    <>
      <HolidayParticles holiday={active} />
      <HolidayRibbon holiday={active} />
    </>
  )
}

function HolidayRibbon({ holiday }: { holiday: ActiveHoliday }) {
  const storageKey = `${DISMISS_KEY}:${holiday.id}:${holiday.start}`
  const closedBefore = useSyncExternalStore(
    () => () => {},
    () => {
      try { return sessionStorage.getItem(storageKey) === '1' } catch { return false }
    },
    () => true,
  )
  const [closedNow, setClosedNow] = useState(false)
  if (closedBefore || closedNow) return null
  // Dots and paper strips read poorly as an icon; a star stands in for them.
  const icon: HolidayParticle = holiday.particle === 'snow' || holiday.particle === 'confetti' ? 'star' : holiday.particle

  const close = () => {
    setClosedNow(true)
    try { sessionStorage.setItem(storageKey, '1') } catch { /* ignore */ }
  }

  return (
    <div
      className="holiday-ribbon"
      role="note"
      style={{ background: `linear-gradient(90deg, ${holiday.ribbon[0]}, ${holiday.ribbon[1]})`, color: holiday.ribbonText }}
    >
      <span className="holiday-ribbon-icon" aria-hidden="true"><ParticleShape type={icon} color={holiday.ribbonText} /></span>
      <p>
        <strong>{holiday.name}</strong>
        <span className="holiday-ribbon-sep" aria-hidden="true"> · </span>
        <span>{holiday.greeting}</span>
      </p>
      <span className="holiday-ribbon-icon" aria-hidden="true"><ParticleShape type={icon} color={holiday.ribbonText} /></span>
      <button type="button" onClick={close} aria-label="Ẩn lời chúc" className="holiday-ribbon-close">×</button>
    </div>
  )
}

// Deterministic pseudo-random so every render of a holiday looks the same.
function seeded(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

function HolidayParticles({ holiday }: { holiday: ActiveHoliday }) {
  const particles = useMemo(() => {
    const count = holiday.particle === 'lantern' ? 10 : 22
    return Array.from({ length: count }, (_, i) => {
      const r = (n: number) => seeded(i * 7 + n + holiday.id.length * 13)
      const size = holiday.particle === 'lantern' ? 26 + r(1) * 18 : holiday.particle === 'snow' ? 5 + r(1) * 7 : 12 + r(1) * 14
      return {
        left: r(2) * 100,
        size,
        duration: (holiday.particle === 'lantern' ? 22 : 14) + r(3) * 12,
        delay: -r(4) * 26,
        drift: (r(5) - 0.5) * 160,
        spin: (r(6) - 0.5) * 720,
        opacity: 0.55 + r(7) * 0.4,
        color: holiday.colors[i % holiday.colors.length],
        mobile: i % 2 === 0,
      }
    })
  }, [holiday])

  const rising = holiday.particle === 'lantern'
  return (
    <div className="holiday-layer" aria-hidden="true" data-particle={holiday.particle}>
      {particles.map((p, i) => (
        <span
          key={i}
          className={`holiday-particle${rising ? ' is-rising' : ''}${p.mobile ? '' : ' desktop-only'}`}
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size,
            opacity: p.opacity,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            '--drift': `${p.drift}px`,
            '--spin': `${p.spin}deg`,
          } as React.CSSProperties}
        >
          <ParticleShape type={holiday.particle} color={p.color} />
        </span>
      ))}
    </div>
  )
}

function ParticleShape({ type, color }: { type: HolidayParticle; color: string }) {
  switch (type) {
    case 'blossom':
      return (
        <svg viewBox="0 0 40 40" width="100%" height="100%">
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse key={angle} cx="20" cy="10.5" rx="6.5" ry="9.5" fill={color} transform={`rotate(${angle} 20 20)`} />
          ))}
          <circle cx="20" cy="20" r="4" fill="#e0533d" opacity=".85" />
        </svg>
      )
    case 'petal':
      return (
        <svg viewBox="0 0 30 30" width="100%" height="100%">
          <path d="M15 2C23 8 26 17 15 28 4 17 7 8 15 2Z" fill={color} />
        </svg>
      )
    case 'heart':
      return (
        <svg viewBox="0 0 32 30" width="100%" height="100%">
          <path d="M16 29S2 20 2 10.5C2 5.5 5.8 2 10 2c2.8 0 4.8 1.5 6 3.6C17.2 3.5 19.2 2 22 2c4.2 0 8 3.5 8 8.5C30 20 16 29 16 29Z" fill={color} />
        </svg>
      )
    case 'star':
      return (
        <svg viewBox="0 0 40 40" width="100%" height="100%">
          <path d="M20 2l5.3 12.2 13.2 1.2-10 8.8 3 13L20 30.4 8.5 37.2l3-13-10-8.8 13.2-1.2Z" fill={color} />
        </svg>
      )
    case 'lantern':
      return (
        <svg viewBox="0 0 40 56" width="100%" height="100%">
          <rect x="15" y="2" width="10" height="5" rx="1.5" fill="#7a4a12" />
          <ellipse cx="20" cy="26" rx="16" ry="18" fill={color} />
          <path d="M10 13c3 8 3 18 0 26M30 13c-3 8-3 18 0 26M20 8v36" stroke="#7a1e0e" strokeOpacity=".35" strokeWidth="1.4" fill="none" />
          <rect x="14" y="43" width="12" height="4" rx="1.5" fill="#7a4a12" />
          <path d="M18 47v7M20 47v8M22 47v7" stroke="#ffd166" strokeWidth="1.2" />
        </svg>
      )
    case 'snow':
      return <svg viewBox="0 0 10 10" width="100%" height="100%"><circle cx="5" cy="5" r="5" fill={color} /></svg>
    case 'leaf':
      return (
        <svg viewBox="0 0 30 30" width="100%" height="100%">
          <path d="M4 26C4 12 12 4 27 3c-1 15-9 23-23 23Z" fill={color} />
          <path d="M4 26L20 10" stroke="#00000033" strokeWidth="1.2" />
        </svg>
      )
    case 'confetti':
    default:
      return <svg viewBox="0 0 10 16" width="100%" height="100%"><rect width="10" height="16" rx="2" fill={color} /></svg>
  }
}
