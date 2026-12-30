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
import { Badge as BadgeIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { cn } from '@/lib/utils'

import { formatCny, type guardianServiceOffer } from '../lib/price'

type Offer = NonNullable<ReturnType<typeof guardianServiceOffer>>

export function ServiceOfferPrice({
  offer,
  className,
}: {
  offer: Offer
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  return (
    <span
      className={cn(
        'inline-flex flex-wrap items-baseline gap-x-2 gap-y-1',
        className
      )}
    >
      <span className='sr-only'>{t('Offer price')}</span>
      <span>{formatCny(offer.price, locale)}</span>
      <span className='sr-only'>{t('Original price')}</span>
      <del className='text-muted-foreground text-sm font-normal'>
        {formatCny(offer.original, locale)}
      </del>
    </span>
  )
}

export function ServiceOfferSticker({
  offer,
  className,
}: {
  offer: Offer
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const reduction = `−${formatCny(offer.savings, locale)}`
  const label = offer.label || t('Sale')
  let amountSize = 'text-xl'
  if (reduction.length > 8) amountSize = 'scale-x-90 text-[0.625rem]'
  else if (reduction.length > 6) amountSize = 'text-xs'
  else if (reduction.length > 4) amountSize = 'text-[0.9375rem]'

  return (
    <span
      className={cn(
        'pointer-events-none relative isolate flex size-20 shrink-0 rotate-[8deg] flex-col items-center justify-center text-[var(--g-paper-raised)] drop-shadow-[0_2px_2px_rgba(61,32,16,0.2)]',
        reduction.length > 6 && 'size-24',
        className
      )}
    >
      <BadgeIcon
        aria-hidden='true'
        className='absolute inset-0 -z-10 size-full fill-[var(--g-accent)]'
        strokeWidth={0.8}
      />
      <span className='line-clamp-2 max-w-12 text-center text-[11px] leading-[1.1] font-medium text-balance wrap-anywhere'>
        {label}
      </span>
      <span className={cn('g-display mt-0.5 whitespace-nowrap', amountSize)}>
        {reduction}
      </span>
    </span>
  )
}
