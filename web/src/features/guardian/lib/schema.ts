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

import { GUARDIAN_MAX_FEATURES } from '../constants'
import { yuanToCents } from './price'
import {
  CHECKOUT_FIELD_TAGS,
  isCategoryTag,
  isCheckoutFieldTag,
  MAX_SERVICE_TAGS,
  SERVICE_CATEGORIES,
  serviceConfigTags,
} from './service-category'

/**
 * Catches the credential shapes people most often paste by mistake. The order
 * form must never carry them; remote access is arranged out of band.
 */
const SECRET_PATTERN =
  /(-----BEGIN [A-Z ]*PRIVATE KEY-----|ssh-(rsa|ed25519)\s+AAAA|\b(vmess|vless|trojan|ss|ssr|hysteria2?|tuic):\/\/|\bsk-[A-Za-z0-9_-]{16,}|(\b(password|passwd|pwd)|密码|密碼)\s*[:：=])/i

function looksLikeSecret(value: string): boolean {
  return SECRET_PATTERN.test(value)
}

const SECRET_MESSAGE = 'Do not include passwords, keys or subscription links'

export const guardianOrderSchema = z.object({
  invoice_information: z
    .string()
    .trim()
    .max(2000, 'Message must be at most 2000 characters')
    .optional(),
  discovery_channel: z.enum(['linuxdo', 'github', 'bilibili', 'qq', 'other'], {
    error: 'Choose how you heard about us',
  }),
  payment_method: z.string().min(1, 'Choose a payment method'),
  route: z.enum(['local', 'vm', 'vps', 'unsure', 'mac_mini']),
  os: z.enum(['macos', 'windows', 'linux', 'other']),
  contact_type: z.enum(['telegram', 'qq', 'wechat', 'email']),
  contact: z
    .string()
    .trim()
    .min(1, 'Enter how we can reach you')
    .max(128, 'Contact must be at most 128 characters')
    .refine((value) => !looksLikeSecret(value), SECRET_MESSAGE),
  note: z
    .string()
    .trim()
    .max(1000, 'Note must be at most 1000 characters')
    .refine((value) => !looksLikeSecret(value), SECRET_MESSAGE),
})
export type GuardianOrderForm = z.infer<typeof guardianOrderSchema>

export function splitFeatureLines(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

const requiredPrice = z
  .string()
  .refine(
    (value) => yuanToCents(value) !== null,
    'Enter a price between 0.01 and 100000 yuan'
  )

const optionalPeriodPrice = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || yuanToCents(value) !== null,
    'Enter a price between 0.01 and 100000 yuan'
  )

export const guardianServiceSchema = z
  .object({
    ip_mode: z.enum(['off', 'optional', 'required']).optional(),
    ip_enabled: z.boolean().optional(),
    ip_options: z
      .array(
        z.object({
          id: z.string().min(1).max(64),
          name: z
            .string()
            .trim()
            .min(1, 'Enter a service name')
            .max(128, 'Service name must be at most 128 characters'),
          description: z
            .string()
            .trim()
            .max(1000, 'Note must be at most 1000 characters'),
          price: requiredPrice,
          quarter_price_cents: z.number().optional(),
          annual_price_cents: z.number().optional(),
          enabled: z.boolean(),
          renewal_enabled: z.boolean().optional(),
        })
      )
      .max(12)
      .optional(),
    renewable_account_enabled: z.boolean().optional(),
    finished_account_plan: z.string().optional(),
    account_renewal_price: optionalPeriodPrice,
    claude_pro_renewal_price: optionalPeriodPrice,
    claude_max_renewal_price: optionalPeriodPrice,
    claude_ultra_renewal_price: optionalPeriodPrice,
    claude_pro_price: optionalPeriodPrice,
    out_of_stock: z.boolean(),
    stock_note: z
      .string()
      .trim()
      .max(255, 'Stock notice must be at most 255 characters'),
    claude_pro_out_of_stock: z.boolean(),
    claude_max_out_of_stock: z.boolean(),
    claude_ultra_out_of_stock: z.boolean(),
    claude_max_price: optionalPeriodPrice,
    claude_ultra_price: optionalPeriodPrice,
    quarter_price: optionalPeriodPrice,
    annual_price: optionalPeriodPrice,
    chip: z.enum(['', 'm4', 'm6']),
    region: z.enum(['', 'kr_seoul', 'au_sydney']),
    hardware_config: z.enum(['', '16_256']),
    base_sales: z.number().int().min(0).max(1000000000),
    title: z
      .string()
      .trim()
      .min(1, 'Enter a service name')
      .max(128, 'Service name must be at most 128 characters'),
    subtitle: z
      .string()
      .trim()
      .max(255, 'Subtitle must be at most 255 characters'),
    description: z
      .string()
      .trim()
      .max(5000, 'Description must be at most 5000 characters'),
    category: z.enum(['', ...SERVICE_CATEGORIES]),
    checkout_fields: z.enum(['', ...CHECKOUT_FIELD_TAGS]),
    tags: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(24, 'Each display tag must be at most 24 characters')
      )
      .max(MAX_SERVICE_TAGS, 'Use at most 8 display tags')
      .refine(
        (tags) => !tags.some(isCategoryTag),
        'Use the category selector for category tags'
      )
      .refine(
        (tags) => !tags.some(isCheckoutFieldTag),
        'Use the checkout selector to configure environment fields'
      ),
    features: z
      .string()
      .refine(
        (value) => splitFeatureLines(value).length <= GUARDIAN_MAX_FEATURES,
        'Use at most 12 specification lines'
      )
      .refine(
        (value) => splitFeatureLines(value).every((line) => line.length <= 120),
        'Each specification line must be at most 120 characters'
      ),
    price: requiredPrice,
    offer_price: z.string().trim(),
    offer_label: z.string().trim(),
    delivery_note: z
      .string()
      .trim()
      .max(128, 'Delivery note must be at most 128 characters'),
    badge: z.string().trim().max(32, 'Badge must be at most 32 characters'),
    route: z.enum(['any', 'local', 'vm', 'vps', 'mac_mini']),
    invoice_enabled: z.boolean().optional(),
    enabled: z.boolean(),
    sort_order: z
      .number({ message: 'Enter a whole number' })
      .int('Enter a whole number')
      .min(-9999)
      .max(9999),
  })
  .superRefine((value, ctx) => {
    if (value.route !== 'mac_mini' && value.offer_price) {
      const price = yuanToCents(value.price)
      const offer = yuanToCents(value.offer_price)
      if (offer === null || (price !== null && offer >= price)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['offer_price'],
          message:
            offer === null
              ? 'Enter a price between 0.01 and 100000 yuan'
              : 'The offer price must be lower than the regular price',
        })
      }
      if (
        [...value.offer_label].length > 8 ||
        /[\r\n\t]/.test(value.offer_label)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['offer_label'],
          message: 'Use up to 8 characters on one line for the sticker',
        })
      }
    }
    const config = serviceConfigTags(
      value.route,
      value.category,
      value.checkout_fields
    )
    if (config.length && value.tags.length + config.length > MAX_SERVICE_TAGS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [value.checkout_fields ? 'checkout_fields' : 'tags'],
        message: value.checkout_fields
          ? 'Too many display tags for these checkout settings. Remove extra tags or use automatic settings.'
          : 'A manual category allows up to 7 display tags',
      })
    }
    if (
      value.route !== 'mac_mini' &&
      value.renewable_account_enabled &&
      yuanToCents(value.account_renewal_price) === null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['account_renewal_price'],
        message: 'Enter a price between 0.01 and 100000 yuan',
      })
    }
  })
export type GuardianServiceForm = z.infer<typeof guardianServiceSchema>

export const guardianContactSchema = guardianOrderSchema.pick({
  contact_type: true,
  contact: true,
  note: true,
})

const queueCount = z
  .number({ message: 'Enter a whole number' })
  .int('Enter a whole number')
  .min(0, 'Enter a number between 0 and 1000')
  .max(1000, 'Enter a number between 0 and 1000')

export const guardianQueueSettingSchema = z
  .object({
    daily_capacity: queueCount,
    extra_slots: queueCount,
    paused: z.boolean(),
    resume_at: z.date().optional(),
  })
  .refine(
    (value) =>
      !value.paused ||
      !value.resume_at ||
      value.resume_at.getTime() > Date.now(),
    { path: ['resume_at'], message: 'Resume time must be in the future' }
  )
export type GuardianQueueSettingForm = z.infer<
  typeof guardianQueueSettingSchema
>
