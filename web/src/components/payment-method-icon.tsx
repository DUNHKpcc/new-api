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
import i18next from 'i18next'
import { CreditCard, Landmark } from 'lucide-react'
import type { ReactNode } from 'react'

import { ReactIconByName } from '@/components/react-icon-by-name'
import { cn } from '@/lib/utils'

export type PaymentBrandId =
  | 'alipay'
  | 'paypal'
  | 'wxpay'
  | 'stripe'
  | 'creem'
  | 'waffo'
  | 'waffo_pancake'

const PAYMENT_BRAND_COLORS: Record<PaymentBrandId, string> = {
  alipay: '#1677FF',
  paypal: '#003087',
  wxpay: '#07C160',
  stripe: '#635BFF',
  creem: '#6366F1',
  waffo: '#2563EB',
  waffo_pancake: '#F97316',
}

const BRAND_ICON_NAME_MAP: Record<string, PaymentBrandId> = {
  sialipay: 'alipay',
  faalipay: 'alipay',
  rialipayfill: 'alipay',
  rialipayline: 'alipay',
  faccpaypal: 'paypal',
  sipaypal: 'paypal',
  fapaypal: 'paypal',
  ripaypalfill: 'paypal',
  ripaypalline: 'paypal',
  siwechat: 'wxpay',
  faweixin: 'wxpay',
  riwechatpayfill: 'wxpay',
  riwechatpayline: 'wxpay',
  sistripe: 'stripe',
  fastripe: 'stripe',
  fastripes: 'stripe',
}

const TYPE_BRAND_MAP: Record<string, PaymentBrandId> = {
  alipay: 'alipay',
  paypal: 'paypal',
  wxpay: 'wxpay',
  wechat: 'wxpay',
  stripe: 'stripe',
  creem: 'creem',
  waffo: 'waffo',
  waffo_pancake: 'waffo_pancake',
}

export type PaymentMethodIconProps = {
  type?: string
  icon?: string
  color?: string
  name?: string
  className?: string
}

/**
 * Resolves a backend-provided image URL to https only. Rejects http:,
 * data:, blob:, file:, relative paths, and URLs with userinfo, which are unsafe
 * or ambiguous in <img src/>.
 */
function normalizeHttpIconUrl(raw: string | undefined | null): string | null {
  if (!raw) return null
  const s = raw.trim()
  if (!s) return null
  if (!/^https:\/\//i.test(s)) return null

  let url: URL
  try {
    url = new URL(s)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') {
    return null
  }
  if (url.username || url.password) {
    return null
  }
  return url.toString()
}

function renderBrandIcon(brand: PaymentBrandId, className: string): ReactNode {
  switch (brand) {
    case 'alipay':
      return (
        <svg
          viewBox='0 0 24 24'
          fill='none'
          aria-hidden='true'
          data-payment-brand='alipay'
          className={cn('shrink-0', className)}
        >
          <rect
            x='1.5'
            y='1.5'
            width='21'
            height='21'
            rx='3.5'
            fill='#FFFFFF'
          />
          <path
            fill='#1677FF'
            d='M19.695 15.07c3.426 1.158 4.203 1.22 4.203 1.22V3.846c0-2.124-1.705-3.845-3.81-3.845H3.914C1.808.001.102 1.722.102 3.846v16.31c0 2.123 1.706 3.845 3.813 3.845h16.173c2.105 0 3.81-1.722 3.81-3.845v-.157s-6.19-2.602-9.315-4.119c-2.096 2.602-4.8 4.181-7.607 4.181-4.75 0-6.361-4.19-4.112-6.949.49-.602 1.324-1.175 2.617-1.497 2.025-.502 5.247.313 8.266 1.317a16.796 16.796 0 0 0 1.341-3.302H5.781v-.952h4.799V6.975H4.77v-.953h5.81V3.591s0-.409.411-.409h2.347v2.84h5.744v.951h-5.744v1.704h4.69a19.453 19.453 0 0 1-1.986 5.06c1.424.52 2.702 1.011 3.654 1.333m-13.81-2.032c-.596.06-1.71.325-2.321.869-1.83 1.608-.735 4.55 2.968 4.55 2.151 0 4.301-1.388 5.99-3.61-2.403-1.182-4.438-2.028-6.637-1.809'
          />
        </svg>
      )
    case 'paypal':
      return (
        <svg
          viewBox='0 0 24 24'
          fill='none'
          aria-hidden='true'
          data-payment-brand='paypal'
          className={cn('shrink-0', className)}
        >
          <path
            fill='#003087'
            d='M15.607 4.653H8.941L6.645 19.251H1.82L4.862 0h7.995c3.754 0 6.375 2.294 6.473 5.513-.648-.478-2.105-.86-3.722-.86Z'
          />
          <path
            fill='#009CDE'
            d='M22.178 10.199c0 3.41-3.01 6.853-6.958 6.853h-2.493L11.595 24H6.74l1.845-11.538h3.592c4.208 0 7.346-3.634 7.153-6.949a5.24 5.24 0 0 1 2.848 4.686Z'
          />
          <path
            fill='#012169'
            d='M9.653 5.546h6.408c.907 0 1.942.222 2.363.541-.195 2.741-2.655 5.483-6.441 5.483H8.714Z'
          />
        </svg>
      )
    case 'wxpay':
      return (
        <svg
          viewBox='0 0 24 24'
          fill='none'
          aria-hidden='true'
          data-payment-brand='wxpay'
          className={cn('shrink-0', className)}
        >
          <circle cx='5.785' cy='7.17' r='1.18' fill='#FFFFFF' />
          <circle cx='11.598' cy='7.17' r='1.18' fill='#FFFFFF' />
          <circle cx='14.408' cy='13.114' r='0.98' fill='#FFFFFF' />
          <circle cx='19.252' cy='13.114' r='0.98' fill='#FFFFFF' />
          <path
            fill='#07C160'
            d='M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z'
          />
        </svg>
      )
    case 'stripe':
      return (
        <svg
          viewBox='0 0 24 24'
          fill='none'
          aria-hidden='true'
          data-payment-brand='stripe'
          className={cn('shrink-0', className)}
        >
          <rect x='0' y='0' width='24' height='24' rx='5.5' fill='#635BFF' />
          <g transform='translate(3.6 3.6) scale(0.7)'>
            <path
              fill='#FFFFFF'
              d='M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z'
            />
          </g>
        </svg>
      )
    case 'waffo_pancake':
      // The W glyph fills only ~40% of its viewBox vertically (wide and
      // short letterform); scale(2) brings its rendered height in line
      // with Stripe's S and Creem's Landmark.
      return (
        <span
          aria-hidden='true'
          data-payment-brand='waffo_pancake'
          className={cn(
            'inline-flex shrink-0 items-center justify-center leading-none',
            className
          )}
          style={{ transform: 'scale(2)' }}
        >
          <img
            src='/waffo-logo-light.svg'
            alt={i18next.t('Waffo')}
            className='block h-full w-full object-contain dark:hidden'
          />
          <img
            src='/waffo-logo-dark.svg'
            alt={i18next.t('Waffo')}
            className='hidden h-full w-full object-contain dark:block'
          />
        </span>
      )
    case 'creem':
      return (
        <Landmark
          aria-hidden='true'
          data-payment-brand='creem'
          className={cn('shrink-0', className)}
          style={{ color: PAYMENT_BRAND_COLORS.creem }}
        />
      )
    case 'waffo':
      return (
        <CreditCard
          aria-hidden='true'
          data-payment-brand='waffo'
          className={cn('shrink-0', className)}
          style={{ color: PAYMENT_BRAND_COLORS.waffo }}
        />
      )
  }
}

export function PaymentMethodIcon(props: PaymentMethodIconProps) {
  const className = props.className ?? 'h-4 w-4'
  const iconValue = props.icon?.trim()
  const typeKey = props.type?.trim().toLowerCase() ?? ''
  const resolvedTypeBrand = TYPE_BRAND_MAP[typeKey]
  const resolvedColor =
    props.color?.trim() ||
    (resolvedTypeBrand ? PAYMENT_BRAND_COLORS[resolvedTypeBrand] : undefined)

  const safeIconUrl = normalizeHttpIconUrl(iconValue)
  if (safeIconUrl) {
    return (
      <img
        src={safeIconUrl}
        alt=''
        aria-hidden='true'
        className={cn('shrink-0 object-contain', className)}
        loading='lazy'
        decoding='async'
        referrerPolicy='no-referrer'
      />
    )
  }

  if (iconValue) {
    const iconBrand = BRAND_ICON_NAME_MAP[iconValue.toLowerCase()]
    if (iconBrand) {
      return renderBrandIcon(iconBrand, className)
    }
    return (
      <ReactIconByName
        name={iconValue}
        className={cn('shrink-0', className)}
        style={resolvedColor ? { color: resolvedColor } : undefined}
        aria-hidden='true'
      />
    )
  }

  if (resolvedTypeBrand) {
    return renderBrandIcon(resolvedTypeBrand, className)
  }

  return (
    <CreditCard
      className={cn('shrink-0', className)}
      style={resolvedColor ? { color: resolvedColor } : undefined}
      aria-hidden='true'
    />
  )
}
