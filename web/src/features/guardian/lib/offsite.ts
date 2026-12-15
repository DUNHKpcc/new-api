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
import { z } from 'zod'

import type { ExternalRevenueMutation } from '@/features/revenue/types'

import type {
  GuardianRenewalOrderRequest,
  GuardianProvisionItemInput,
} from '../types'
import { serializeMacDelivery, type MacDeliveryData } from './mac-delivery'
import { parseBeijingTimestampInput, yuanToCents } from './price'
import { guardianContactSchema } from './schema'

export interface OffsiteOrderInput {
  request_id: string
  user_id: number
  service_id: number
  customer_service_id?: number
  expected_reference_cents?: number
  items?: GuardianRenewalOrderRequest['items']
  account_plan?: string
  billing_period?: string
  contact_type?: string
  contact?: string
  internal_note: string
  status: string
  private_delivery?: string
  provision_items?: GuardianProvisionItemInput[]
  received: boolean
  revenue?: ExternalRevenueMutation
  revenue_id?: number
  revenue_version?: number
  allow_similar?: boolean
}

export type HistoricalOrder = {
  input: OffsiteOrderInput
  title: string
  buyer: string
  amount: number
}

export const offsiteSchema = z
  .object({
    contact_type: guardianContactSchema.shape.contact_type,
    contact: z.string(),
    source: z.enum(['wechat', 'alipay', 'xianyu', 'other']),
    source_label: z.string().trim(),
    external_order_no: z.string().trim(),
    amount: z.string(),
    received_at: z.string(),
    internal_note: z.string().trim().max(500),
    status: z.enum(['paid', 'in_progress', 'delivered']),
    linked: z.boolean(),
    allow_similar: z.boolean(),
    renewal: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (
      !data.renewal &&
      !guardianContactSchema.shape.contact.safeParse(data.contact).success
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['contact'],
        message: 'Enter a valid contact without credentials',
      })
    }
    if (data.linked) return
    if (!yuanToCents(data.amount)) {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'Enter a valid positive amount with up to two decimals',
      })
    }
    const at = parseBeijingTimestampInput(data.received_at)
    if (!at || at > Date.now() / 1000) {
      ctx.addIssue({
        code: 'custom',
        path: ['received_at'],
        message: 'Enter a valid payment time in the past',
      })
    }
    if (data.source === 'other' && !data.source_label) {
      ctx.addIssue({
        code: 'custom',
        path: ['source_label'],
        message: 'Enter a source name',
      })
    }
  })

export const accountFields = [
  ['claudeAccount', 'Account'],
  ['adminPassword', 'Account password'],
  ['loginLinkUrl', 'Login link'],
  ['accountTier', 'Subscription tier'],
  ['mailUser', 'Mailbox account'],
  ['mailPassword', 'Mailbox password'],
  ['mailUrl', 'Mailbox login URL'],
  ['extraNote', 'Instructions'],
] as const

export type DeliveryDraft = { data: MacDeliveryData; accountExpiry: string }

export function deliveryPayload(
  draft: DeliveryDraft,
  mac: boolean,
  plan: string
) {
  const items: GuardianProvisionItemInput[] = []
  const entries: [GuardianProvisionItemInput['item_type'], string, string][] =
    []
  if (mac) entries.push(['mac_machine', '', draft.data.expiresAt])
  if (!mac || plan) {
    entries.push([
      mac ? 'mac_account' : 'finished_account',
      mac ? plan : '',
      draft.accountExpiry,
    ])
  }
  for (const [item_type, plan_code, raw] of entries) {
    const expiry = parseBeijingTimestampInput(raw)
    if (expiry === null) return null
    items.push({
      item_type,
      plan_code,
      label: '',
      resource_ref: '',
      expires_at: expiry,
    })
  }
  if (
    !serializeMacDelivery({ ...draft.data, accountTier: '', expiresAt: '' })
  ) {
    return null
  }
  const private_delivery = serializeMacDelivery(draft.data)
  if (!private_delivery || private_delivery.length > 2000) return null
  return { private_delivery, provision_items: items }
}

export function collectionLabel(
  method: string,
  t: import('i18next').TFunction
) {
  switch (method) {
    case 'external_wechat':
      return t('WeChat transfer')
    case 'external_alipay':
      return t('Alipay transfer')
    case 'external_xianyu':
      return t('Xianyu')
    case 'external_other':
      return t('Other offsite payment')
    case 'alipay':
      return t('Alipay')
    default:
      return method
  }
}
