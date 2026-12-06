// Key Panel licences (table panel_licenses): "DT-<expiry base36>-<signature>"
// for one machine serial. Shared by the dashboard and the Telegram bot so
// both produce exactly the same keys.
const SECRET_SALT = 'DINHTHONG_SECRET_AUTH_2026'

export const PANEL_DURATIONS = [
  { value: '10m', label: '10 Phút', ms: 10 * 60 * 1000 },
  { value: '7d', label: '7 Ngày', ms: 7 * 86_400_000 },
  { value: '1M', label: '1 Tháng', ms: 30 * 86_400_000 },
  { value: '3M', label: '3 Tháng', ms: 90 * 86_400_000 },
  { value: '6M', label: '6 Tháng', ms: 180 * 86_400_000 },
  { value: '1Y', label: '1 Năm', ms: 365 * 86_400_000 },
  { value: 'LIFE', label: 'Vĩnh viễn', ms: 0 },
] as const

export type PanelDuration = (typeof PANEL_DURATIONS)[number]['value']

export function makePanelKey(serial: string, duration: string, now = Date.now()) {
  const option = PANEL_DURATIONS.find((item) => item.value === duration)
  const expireTimestamp = !option ? 0 : option.value === 'LIFE' ? 9999999999999 : now + option.ms
  const cleanSerial = serial.trim().toUpperCase()
  const payload = `${cleanSerial}|${expireTimestamp}|${SECRET_SALT}`
  let hash = 0
  for (let i = 0; i < payload.length; i++) {
    hash = ((hash << 5) - hash) + payload.charCodeAt(i)
    hash |= 0
  }
  const signature = Math.abs(hash).toString(36).toUpperCase()
  return {
    serial: cleanSerial,
    key: `DT-${expireTimestamp.toString(36).toUpperCase()}-${signature}`,
    label: option?.label || duration,
    expireTimestamp,
  }
}
