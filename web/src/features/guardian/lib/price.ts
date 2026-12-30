/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type {
  GuardianBillingPeriod,
  GuardianIPMode,
  GuardianService,
} from '../types'

const MAX_PRICE_CENTS = 10_000_000

/**
 * Guardian services are always priced in CNY regardless of the site's quota
 * display currency, so the shared currency helpers (which follow the site
 * configuration) do not apply here.
 */
export function formatCny(cents: number, locale: Intl.LocalesArgument): string {
  if (!Number.isFinite(cents)) return '-'
  const hasFraction = cents % 100 !== 0
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'CNY',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100)
}

/** Parses a yuan amount typed by an administrator into whole fen. */
export function yuanToCents(value: string): number | null {
  const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!match) return null
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  if (cents < 1 || cents > MAX_PRICE_CENTS) return null
  return cents
}

export function centsToYuanInput(cents: number): string {
  const whole = Math.trunc(cents / 100)
  const fraction = cents % 100
  return fraction === 0
    ? String(whole)
    : `${whole}.${String(fraction).padStart(2, '0')}`
}

export function guardianServiceOffer(
  service: Pick<
    GuardianService,
    'route' | 'price_cents' | 'offer_price_cents' | 'offer_label'
  >
) {
  const price = service.offer_price_cents ?? 0
  if (
    service.route === 'mac_mini' ||
    !Number.isSafeInteger(price) ||
    price < 1 ||
    price >= service.price_cents
  ) {
    return null
  }
  return {
    price,
    original: service.price_cents,
    savings: service.price_cents - price,
    label: service.offer_label?.trim() ?? '',
  }
}

export const GUARDIAN_PERIOD_MONTHS = {
  monthly: 1,
  quarterly: 3,
  yearly: 12,
} as const

export function guardianPeriodPrice(
  service: Pick<
    GuardianService,
    'price_cents' | 'quarter_price_cents' | 'annual_price_cents'
  >,
  period: GuardianBillingPeriod
) {
  let total = service.price_cents
  if (period === 'yearly') total = service.annual_price_cents ?? 0
  if (period === 'quarterly') total = service.quarter_price_cents ?? 0
  const months = GUARDIAN_PERIOD_MONTHS[period]
  const baseline = service.price_cents * months
  const savings = Math.max(0, baseline - total)
  return {
    total,
    months,
    monthly: Math.round(total / months),
    baseline,
    savings,
    discount: Math.round((savings / baseline) * 100),
  }
}

export function resolveGuardianIPMode(
  service: Pick<GuardianService, 'route' | 'ip_mode' | 'ip_enabled'>
): GuardianIPMode {
  if (service.route === 'mac_mini') return 'off'
  if (
    service.ip_mode === 'off' ||
    service.ip_mode === 'optional' ||
    service.ip_mode === 'required'
  ) {
    return service.ip_mode
  }
  return service.ip_enabled ? 'required' : 'off'
}

/** Formats a Unix timestamp (seconds) as Beijing time YYYY-MM-DD HH:mm. */
export function formatBeijingTimestamp(unixSeconds: number): string {
  if (!unixSeconds || unixSeconds <= 0) return ''
  const ms = unixSeconds * 1000 + 8 * 3600 * 1000
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}

/** Parses YYYY-MM-DD [HH:mm[:ss]] in Beijing time into Unix seconds (0 if empty, null if invalid). */
export function parseBeijingTimestampInput(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return 0
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      trimmed
    )
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = match[4] ? Number(match[4]) : 23
  const minute = match[5] ? Number(match[5]) : 59
  let second = 59
  if (match[6]) {
    second = Number(match[6])
  } else if (match[4]) {
    second = 0
  }
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null
  }
  return Math.floor((check.getTime() - 8 * 3600 * 1000) / 1000)
}

export function getRemainingDaysFromUnix(
  expiresAt: number,
  nowMs: number = Date.now()
): number | null {
  if (!expiresAt || expiresAt <= 0) return null
  return Math.ceil((expiresAt * 1000 - nowMs) / 86_400_000)
}

const BEIJING_OFFSET_SECONDS = 8 * 3600

/** Adds calendar months in Asia/Shanghai (UTC+8), clamping day to the target month's last day. */
export function addBeijingMonths(baseUnix: number, months: number): number {
  const shifted = new Date((baseUnix + BEIJING_OFFSET_SECONDS) * 1000)
  const totalMonths = shifted.getUTCMonth() + months
  const yearOffset = Math.floor(totalMonths / 12)
  const targetYear = shifted.getUTCFullYear() + yearOffset
  const targetMonth = ((totalMonths % 12) + 12) % 12
  const lastDay = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0)
  ).getUTCDate()
  const clampedDay = Math.min(shifted.getUTCDate(), lastDay)
  const utcMs = Date.UTC(
    targetYear,
    targetMonth,
    clampedDay,
    shifted.getUTCHours(),
    shifted.getUTCMinutes(),
    shifted.getUTCSeconds()
  )
  return Math.floor(utcMs / 1000) - BEIJING_OFFSET_SECONDS
}

/** Computes the backend's automatic renewal expiry target (Unix seconds, Asia/Shanghai). */
export function computeRecommendedRenewalExpiry(
  beforeExpiresAt: number,
  periodMonths: number,
  nowUnix: number = Math.floor(Date.now() / 1000)
): number {
  if (beforeExpiresAt > nowUnix) {
    return addBeijingMonths(beforeExpiresAt, periodMonths)
  }
  const shifted = new Date(
    (addBeijingMonths(nowUnix, periodMonths) + BEIJING_OFFSET_SECONDS) * 1000
  )
  const endOfDayUtcMs = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    23,
    59,
    59
  )
  return Math.floor(endOfDayUtcMs / 1000) - BEIJING_OFFSET_SECONDS
}
