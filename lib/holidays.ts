// Holiday themes: each major holiday restyles the public site from 3 days
// before it begins until 3 days after it ends. Lunar holidays follow the
// Vietnamese lunar calendar, so their solar dates move every year.
import { jdFromDate, jdToDate, lunarToJd, vietnamTodayJd } from './lunar-calendar'

export const HOLIDAY_LEAD_DAYS = 3
export const HOLIDAY_TAIL_DAYS = 3

export type HolidayParticle = 'blossom' | 'petal' | 'heart' | 'star' | 'lantern' | 'snow' | 'leaf' | 'confetti'

export type HolidayTheme = {
  id: string
  name: string
  greeting: string
  /** Accent colour for buttons and highlights (light / dark surfaces). */
  accent: string
  accentDark: string
  /** Ribbon gradient and its text colour. */
  ribbon: [string, string]
  ribbonText: string
  /** Tint laid over the blurred site background. */
  tint: string
  particle: HolidayParticle
  colors: string[]
}

type HolidayRule = HolidayTheme & {
  calendar: 'solar' | 'lunar'
  month: number
  day: number
  /** Length of the holiday itself in days (default 1). */
  days?: number
  /** Wins over any other holiday whose window overlaps. */
  major?: boolean
}

const HOLIDAYS: HolidayRule[] = [
  {
    id: 'tet', name: 'Tết Nguyên Đán', calendar: 'lunar', month: 1, day: 1, days: 3, major: true,
    greeting: 'Chúc mừng năm mới — An khang thịnh vượng, vạn sự như ý!',
    accent: '#c8102e', accentDark: '#ffb4a8', ribbon: ['#b3001b', '#e0301e'], ribbonText: '#ffe9a8',
    tint: 'rgb(255 236 214 / 55%)', particle: 'blossom', colors: ['#ffd23f', '#ffc21a', '#ffb7c5', '#f78fa7'],
  },
  {
    id: 'new-year', name: 'Tết Dương lịch', calendar: 'solar', month: 1, day: 1,
    greeting: 'Happy New Year — Chúc mừng năm mới!',
    accent: '#b8860b', accentDark: '#f5d77a', ribbon: ['#141a2e', '#3a2f6b'], ribbonText: '#f7d774',
    tint: 'rgb(238 236 250 / 50%)', particle: 'confetti', colors: ['#f7d774', '#ffffff', '#b9a3ff', '#ff8fb1'],
  },
  {
    id: 'valentine', name: 'Lễ Tình nhân', calendar: 'solar', month: 2, day: 14,
    greeting: 'Happy Valentine — Lưu giữ khoảnh khắc yêu thương',
    accent: '#d6336c', accentDark: '#ff9ec0', ribbon: ['#c2185b', '#f06292'], ribbonText: '#ffffff',
    tint: 'rgb(255 228 238 / 55%)', particle: 'heart', colors: ['#f06292', '#e91e63', '#ffb3c8'],
  },
  {
    id: 'women-intl', name: 'Quốc tế Phụ nữ 8/3', calendar: 'solar', month: 3, day: 8,
    greeting: 'Chúc mừng ngày Quốc tế Phụ nữ 8/3',
    accent: '#c2417a', accentDark: '#ffa8cf', ribbon: ['#b03a73', '#e57aa8'], ribbonText: '#ffffff',
    tint: 'rgb(255 232 242 / 55%)', particle: 'petal', colors: ['#f8a5c2', '#f78fb3', '#ffd1dc'],
  },
  {
    id: 'hung-kings', name: 'Giỗ Tổ Hùng Vương', calendar: 'lunar', month: 3, day: 10,
    greeting: 'Dù ai đi ngược về xuôi, nhớ ngày Giỗ Tổ mùng Mười tháng Ba',
    accent: '#9a5b13', accentDark: '#f0c27b', ribbon: ['#7a3b0c', '#b8701c'], ribbonText: '#ffe7b0',
    tint: 'rgb(250 238 216 / 50%)', particle: 'leaf', colors: ['#d4a24c', '#b8701c', '#e8c27a'],
  },
  {
    id: 'reunification', name: 'Giải phóng miền Nam 30/4 – Quốc tế Lao động 1/5', calendar: 'solar', month: 4, day: 30, days: 2,
    greeting: 'Chào mừng 30/4 – 1/5 · Non sông liền một dải',
    accent: '#d01f1f', accentDark: '#ff9d8f', ribbon: ['#c4161c', '#e53935'], ribbonText: '#ffe066',
    tint: 'rgb(255 236 228 / 50%)', particle: 'star', colors: ['#ffd600', '#ffea70'],
  },
  {
    id: 'children', name: 'Quốc tế Thiếu nhi 1/6', calendar: 'solar', month: 6, day: 1,
    greeting: 'Chúc các bé ngày 1/6 thật vui!',
    accent: '#1e88e5', accentDark: '#90caf9', ribbon: ['#1e88e5', '#00bfa5'], ribbonText: '#ffffff',
    tint: 'rgb(226 243 255 / 50%)', particle: 'confetti', colors: ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff', '#c77dff'],
  },
  {
    id: 'mid-autumn', name: 'Tết Trung thu', calendar: 'lunar', month: 8, day: 15,
    greeting: 'Trung thu đoàn viên — Trăng tròn, sum vầy',
    accent: '#d9480f', accentDark: '#ffc078', ribbon: ['#1b2a4a', '#3b2f63'], ribbonText: '#ffd166',
    tint: 'rgb(255 238 214 / 50%)', particle: 'lantern', colors: ['#ff6b35', '#ffb703', '#e63946'],
  },
  {
    id: 'national-day', name: 'Quốc khánh 2/9', calendar: 'solar', month: 9, day: 2,
    greeting: 'Chào mừng Quốc khánh 2/9',
    accent: '#d01f1f', accentDark: '#ff9d8f', ribbon: ['#c4161c', '#e53935'], ribbonText: '#ffe066',
    tint: 'rgb(255 236 228 / 50%)', particle: 'star', colors: ['#ffd600', '#ffea70'],
  },
  {
    id: 'women-vn', name: 'Phụ nữ Việt Nam 20/10', calendar: 'solar', month: 10, day: 20,
    greeting: 'Chúc mừng ngày Phụ nữ Việt Nam 20/10',
    accent: '#b83280', accentDark: '#f9a8d4', ribbon: ['#9d2b6c', '#d9609b'], ribbonText: '#ffffff',
    tint: 'rgb(253 232 243 / 55%)', particle: 'petal', colors: ['#f9a8d4', '#f472b6', '#fecdd3'],
  },
  {
    id: 'halloween', name: 'Halloween', calendar: 'solar', month: 10, day: 31,
    greeting: 'Happy Halloween 🎃',
    accent: '#e8590c', accentDark: '#ffa94d', ribbon: ['#1f1235', '#4a1f5c'], ribbonText: '#ffa94d',
    tint: 'rgb(255 236 220 / 45%)', particle: 'leaf', colors: ['#e8590c', '#fd7e14', '#7b2cbf'],
  },
  {
    id: 'teachers', name: 'Nhà giáo Việt Nam 20/11', calendar: 'solar', month: 11, day: 20,
    greeting: 'Tri ân thầy cô nhân ngày Nhà giáo Việt Nam 20/11',
    accent: '#2b6cb0', accentDark: '#90cdf4', ribbon: ['#234e8c', '#3f83c8'], ribbonText: '#ffffff',
    tint: 'rgb(230 240 255 / 50%)', particle: 'blossom', colors: ['#f6c1d0', '#ffffff', '#ffd6a5'],
  },
  {
    id: 'christmas', name: 'Giáng sinh', calendar: 'solar', month: 12, day: 24, days: 2,
    greeting: 'Merry Christmas — Giáng sinh an lành!',
    accent: '#c92a2a', accentDark: '#ff8787', ribbon: ['#0f5132', '#a61e1e'], ribbonText: '#ffffff',
    tint: 'rgb(236 244 240 / 55%)', particle: 'snow', colors: ['#ffffff', '#e7f5ff'],
  },
]

export type ActiveHoliday = HolidayTheme & {
  /** First and last day of the holiday itself, as dd/mm/yyyy. */
  start: string
  end: string
}

function formatJd(jd: number) {
  const [d, m, y] = jdToDate(jd)
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

function holidayStartJd(rule: HolidayRule, year: number) {
  return rule.calendar === 'lunar' ? lunarToJd(rule.day, rule.month, year) : jdFromDate(rule.day, rule.month, year)
}

function toActive(rule: HolidayRule, startJd: number): ActiveHoliday {
  const theme: HolidayTheme = {
    id: rule.id, name: rule.name, greeting: rule.greeting, accent: rule.accent, accentDark: rule.accentDark,
    ribbon: rule.ribbon, ribbonText: rule.ribbonText, tint: rule.tint, particle: rule.particle, colors: rule.colors,
  }
  return { ...theme, start: formatJd(startJd), end: formatJd(startJd + (rule.days ?? 1) - 1) }
}

/**
 * The holiday whose window (3 days before to 3 days after) contains the given
 * day. When two windows overlap, Tết wins, otherwise the nearest holiday.
 */
export function holidayForJd(todayJd: number): ActiveHoliday | null {
  const [, , year] = jdToDate(todayJd)
  let best: { rule: HolidayRule; start: number; rank: number } | null = null
  for (const rule of HOLIDAYS) {
    const length = rule.days ?? 1
    // A window can cross New Year, so check the neighbouring years too.
    for (const y of [year - 1, year, year + 1]) {
      const start = holidayStartJd(rule, y)
      const end = start + length - 1
      if (todayJd < start - HOLIDAY_LEAD_DAYS || todayJd > end + HOLIDAY_TAIL_DAYS) continue
      const distance = todayJd < start ? start - todayJd : todayJd > end ? todayJd - end : 0
      const rank = (rule.major ? -1000 : 0) + distance
      if (!best || rank < best.rank) best = { rule, start, rank }
    }
  }
  return best ? toActive(best.rule, best.start) : null
}

export function currentHoliday(now = new Date()) {
  return holidayForJd(vietnamTodayJd(now))
}

/** Holiday by id, for previewing a theme with ?holiday=<id>. */
export function holidayById(id: string, now = new Date()): ActiveHoliday | null {
  const rule = HOLIDAYS.find((item) => item.id === id)
  if (!rule) return null
  const [, , year] = jdToDate(vietnamTodayJd(now))
  return toActive(rule, holidayStartJd(rule, year))
}

/** Every holiday window in a solar year, for checking the schedule. */
export function holidaySchedule(year: number) {
  return HOLIDAYS.map((rule) => {
    const start = holidayStartJd(rule, rule.calendar === 'lunar' && rule.month >= 11 ? year - 1 : year)
    const end = start + (rule.days ?? 1) - 1
    return { id: rule.id, name: rule.name, from: formatJd(start - HOLIDAY_LEAD_DAYS), start: formatJd(start), end: formatJd(end), to: formatJd(end + HOLIDAY_TAIL_DAYS) }
  })
}

export const HOLIDAY_IDS = HOLIDAYS.map((rule) => rule.id)
