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

export const MAC_DELIVERY_PREFIX = '__guardian_mac_delivery_v1__:'
export const MAX_GUARDIAN_ADMIN_NOTE = 2000

export interface MacDeliveryData {
  machineId: string
  machineStatus: string
  machineSpec: string
  expiresAt: string
  uuCode: string
  uuPassword: string
  sshIp: string
  sshCommand: string
  adminUser: string
  adminPassword: string
  connectionNote: string
  machineRegion: string
  accountTier: string
  claudeAccount: string
  loginLinkAt: string
  loginLinkUrl: string
  accountNote: string
  mailUrl: string
  mailUser: string
  mailPassword: string
  mailExpiresAt: string
  mailNote: string
  extraNote: string
}

export const EMPTY_MAC_DELIVERY: MacDeliveryData = {
  machineId: '',
  machineStatus: '',
  machineSpec: '',
  expiresAt: '',
  uuCode: '',
  uuPassword: '',
  sshIp: '',
  sshCommand: '',
  adminUser: '',
  adminPassword: '',
  connectionNote: '',
  machineRegion: '',
  accountTier: '',
  claudeAccount: '',
  loginLinkAt: '',
  loginLinkUrl: '',
  accountNote: '',
  mailUrl: '',
  mailUser: '',
  mailPassword: '',
  mailExpiresAt: '',
  mailNote: '',
  extraNote: '',
}

const COMPACT_FIELD_MAP: readonly [keyof MacDeliveryData, string][] = [
  ['machineId', 'id'],
  ['machineStatus', 'st'],
  ['machineSpec', 'sp'],
  ['expiresAt', 'ex'],
  ['uuCode', 'uc'],
  ['uuPassword', 'up'],
  ['sshIp', 'ip'],
  ['sshCommand', 'sc'],
  ['adminUser', 'au'],
  ['adminPassword', 'ap'],
  ['connectionNote', 'cn'],
  ['machineRegion', 'mr'],
  ['accountTier', 'at'],
  ['claudeAccount', 'ca'],
  ['loginLinkAt', 'la'],
  ['loginLinkUrl', 'lu'],
  ['accountNote', 'an'],
  ['mailUrl', 'mu'],
  ['mailUser', 'ml'],
  ['mailPassword', 'mp'],
  ['mailExpiresAt', 'me'],
  ['mailNote', 'mn'],
  ['extraNote', 'en'],
]

export function isMacDeliveryNote(raw: string): boolean {
  return raw.startsWith(MAC_DELIVERY_PREFIX)
}

export function hasStructuredMacDeliveryFields(data: MacDeliveryData): boolean {
  return COMPACT_FIELD_MAP.some(
    ([field]) => field !== 'extraNote' && data[field].trim().length > 0
  )
}

export function parseMacDelivery(raw: string): {
  structured: boolean
  data: MacDeliveryData
} {
  if (!isMacDeliveryNote(raw)) {
    return {
      structured: false,
      data: { ...EMPTY_MAC_DELIVERY, extraNote: raw.trim() },
    }
  }

  try {
    const parsed: unknown = JSON.parse(raw.slice(MAC_DELIVERY_PREFIX.length))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        structured: false,
        data: { ...EMPTY_MAC_DELIVERY, extraNote: raw.trim() },
      }
    }

    const record = parsed as Record<string, unknown>
    const data: MacDeliveryData = { ...EMPTY_MAC_DELIVERY }
    for (const [field, shortKey] of COMPACT_FIELD_MAP) {
      const value = record[shortKey]
      if (typeof value === 'string') {
        data[field] = value.trim()
      }
    }
    return {
      structured: hasStructuredMacDeliveryFields(data),
      data,
    }
  } catch {
    return {
      structured: false,
      data: { ...EMPTY_MAC_DELIVERY, extraNote: raw.trim() },
    }
  }
}

export function serializeMacDelivery(data: MacDeliveryData): string {
  const trimmed: MacDeliveryData = { ...EMPTY_MAC_DELIVERY }
  for (const [field] of COMPACT_FIELD_MAP) {
    trimmed[field] = data[field].trim()
  }

  if (!hasStructuredMacDeliveryFields(trimmed)) {
    return trimmed.extraNote
  }

  const compact: Record<string, string> = {}
  for (const [field, shortKey] of COMPACT_FIELD_MAP) {
    if (trimmed[field]) {
      compact[shortKey] = trimmed[field]
    }
  }
  return `${MAC_DELIVERY_PREFIX}${JSON.stringify(compact)}`
}

export function resolveMacSshCommand(
  data: Pick<MacDeliveryData, 'sshCommand' | 'adminUser' | 'sshIp'>
): string {
  const custom = data.sshCommand.trim()
  if (custom) return custom
  const user = data.adminUser.trim()
  const ip = data.sshIp.trim()
  if (user && ip) return `ssh ${user}@${ip}`
  return ''
}

export function isSafeHttpUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Parses a Beijing-time timestamp string (YYYY-MM-DD [HH:mm[:ss]]) and returns
 * the ceiling of remaining days relative to `now`, or null if unparseable.
 */
export function getBeijingRemainingDays(
  value: string,
  now: Date = new Date()
): number | null {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      value.trim()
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

  // Convert Beijing time (UTC+8) to UTC epoch milliseconds.
  const targetMs = check.getTime() - 8 * 60 * 60 * 1000
  return Math.ceil((targetMs - now.getTime()) / 86_400_000)
}

export function formatMacDeliveryHistorySummary(
  raw: string,
  t: (key: string) => string
): string {
  const parsed = parseMacDelivery(raw)
  if (!parsed.structured) return raw

  const d = parsed.data
  const lines: string[] = []
  const add = (label: string, value: string, secret = false) => {
    if (!value) return
    lines.push(`${label}: ${secret ? '••••••••' : value}`)
  }

  add(t('Machine ID'), d.machineId)
  add(t('Machine status'), d.machineStatus)
  add(t('Machine specification'), d.machineSpec)
  add(t('Expires at'), d.expiresAt)
  add(t('UU Remote code'), d.uuCode)
  add(t('UU Remote password'), d.uuPassword, true)
  add(t('Mac IP'), d.sshIp)
  add(t('SSH command'), resolveMacSshCommand(d))
  add(t('Admin account'), d.adminUser)
  add(t('Admin password'), d.adminPassword, true)
  add(t('Machine / Region'), d.machineRegion)
  add(t('Account tier on machine'), d.accountTier)
  add(t('Claude account'), d.claudeAccount)
  add(t('Latest login link'), d.loginLinkUrl)
  add(t('Mailbox login URL'), d.mailUrl)
  add(t('Mailbox username'), d.mailUser)
  add(t('Mailbox password'), d.mailPassword, true)
  add(t('Mailbox expires at'), d.mailExpiresAt)
  add(t('Additional message'), d.extraNote)

  return lines.join('\n')
}
