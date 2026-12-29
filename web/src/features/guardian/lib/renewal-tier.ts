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
  GuardianOrder,
  GuardianRenewalItemQuote,
  GuardianOrderRenewalItem,
} from '../types'

export function claudePlanName(code: string) {
  switch (code) {
    case 'claude_pro':
      return 'Claude Pro'
    case 'claude_max':
      return 'Claude MAX'
    case 'claude_ultra':
      return 'Claude Ultra'
    default:
      return ''
  }
}

export function orderAccountPlan(order: GuardianOrder) {
  if (order.account_plan) return order.account_plan
  if (order.claude_pro_price_cents) return 'claude_pro'
  if (order.claude_max_price_cents) return 'claude_max'
  if (order.claude_ultra_price_cents) return 'claude_ultra'
  return ''
}

export function renewalDescription(item: GuardianOrderRenewalItem) {
  const old = claudePlanName(item.before_plan_code ?? '')
  const next = claudePlanName(item.plan_code)
  if (!['mac_account', 'finished_account'].includes(item.item_type) || !next) {
    return item.item_label
  }
  const tier = old && old !== next ? `${old} → ${next}` : next
  return item.item_label === next ? tier : `${item.item_label} · ${tier}`
}

export function withRenewalTier(
  entry: GuardianRenewalItemQuote,
  plan?: string
) {
  // Ignore longer terms from a stale quote, including quotes with no monthly option.
  if (
    entry.item.item_type === 'ip' ||
    entry.item.item_type === 'finished_account'
  ) {
    const periods = entry.periods.filter((p) => p.billing_period === 'monthly')
    entry = {
      ...entry,
      periods,
      renewable: entry.renewable && periods.length > 0,
    }
  }
  const target = entry.tiers?.find((t) => t.plan_code === plan)
  if (!target || target.plan_code === entry.item.plan_code) {
    return { ...entry, target: undefined }
  }
  return {
    ...entry,
    target,
    periods: entry.periods
      .filter((p) => p.billing_period === 'monthly')
      .map((p) => ({
        ...p,
        amount_cents: target.amount_cents,
      })),
  }
}

export function renewalRequestTier(entry: ReturnType<typeof withRenewalTier>) {
  if (
    !entry.item.plan_code ||
    !['mac_account', 'finished_account'].includes(entry.item.item_type)
  ) {
    return {}
  }
  return {
    current_plan_code: entry.item.plan_code,
    target_plan_code: entry.target?.plan_code,
  }
}
