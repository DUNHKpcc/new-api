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
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowUpRight, Clock, PackageOpen } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { AnimateInView } from '@/components/animate-in-view'
import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { getGuardianCatalog } from '../api'
import { GUARDIAN_QUERY_KEYS } from '../constants'
import { useGuardianLabels } from '../hooks/use-guardian-labels'
import {
  formatCny,
  guardianPeriodPrice,
  guardianServiceOffer,
  resolveGuardianIPMode,
} from '../lib/price'
import {
  serviceCategory,
  serviceDisplayTags,
  SERVICE_FILTERS,
  type ServiceCategory,
  type ServiceFilter,
} from '../lib/service-category'
import type { GuardianService, GuardianBillingPeriod } from '../types'
import { CheckoutDialog } from './checkout-dialog'
import { ClaudeSubscriptionAddon } from './claude-subscription-addon'
import { MacChipIcon } from './mac-chip-icon'
import { GuardianPeriodSelector } from './period-selector'
import { SectionHeading } from './section-heading'
import { ServiceOfferPrice, ServiceOfferSticker } from './service-offer'

/**
 * Cards keep a fixed, compact width and sit in a centred row, so the group
 * stays on the page's centre line and a short last row stays centred too.
 */
const SERVICE_CARD_WIDTH = 'w-full max-w-[22rem] sm:w-[20rem]'
const SERVICE_GRID_FOUR_CLASS =
  'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4'
const SERVICE_GRID_FALLBACK_CLASS =
  'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
const MAC_CARD_WIDTH = 'w-full max-w-[30rem] sm:w-[30rem]'

type ServiceCardVariant = 'featured' | 'grid' | 'mac_mini'

const CARD_VARIANT_STYLES: Record<
  ServiceCardVariant,
  {
    headerRow: string
    priceRow: string
    priceText: string
    featureList: string
    button: string
  }
> = {
  featured: {
    headerRow: 'flex-wrap items-center',
    priceRow: 'flex-wrap gap-x-3',
    priceText: 'text-3xl',
    featureList:
      'grid grid-cols-1 gap-x-5 gap-y-1.5 text-[0.8125rem] leading-5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2',
    button: 'h-9 w-full sm:w-auto sm:min-w-[11.5rem]',
  },
  grid: {
    headerRow: 'h-5 items-center',
    priceRow: 'mt-3 h-8 justify-between gap-x-2',
    priceText: 'text-[1.625rem]',
    featureList: 'space-y-1.5 pb-1 text-[0.8125rem] leading-5',
    button: 'h-9 w-full',
  },
  mac_mini: {
    headerRow: 'items-start gap-3',
    priceRow: 'mt-5 flex-wrap justify-between gap-x-3',
    priceText: 'text-4xl',
    featureList: 'space-y-2 text-[0.9375rem]',
    button: 'h-10 w-full',
  },
}

function ScrollFadeBox(props: {
  className?: string
  contentClassName?: string
  fadeHeightClass?: string
  ariaLabel?: string
  title?: string
  children: ReactNode
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState({ top: false, bottom: false })

  const syncOverflow = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const top = el.scrollTop > 2
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight > 2
    setOverflow((prev) =>
      prev.top === top && prev.bottom === bottom ? prev : { top, bottom }
    )
  }, [])

  useEffect(() => {
    syncOverflow()
    const el = scrollRef.current
    if (!el) return
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(syncOverflow)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => observer.disconnect()
  }, [syncOverflow, props.children])

  return (
    <div className={cn('relative', props.className)} title={props.title}>
      <div
        ref={scrollRef}
        onScroll={syncOverflow}
        aria-label={props.ariaLabel}
        className={cn(
          'g-card-scroll h-full overflow-y-auto',
          props.contentClassName
        )}
      >
        {props.children}
      </div>
      {overflow.top && (
        <div
          aria-hidden='true'
          className='pointer-events-none absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-[var(--g-paper-raised)] to-transparent'
        />
      )}
      {overflow.bottom && (
        <div
          aria-hidden='true'
          className={cn(
            'pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[var(--g-paper-raised)] via-[var(--g-paper-raised)]/85 to-transparent',
            props.fadeHeightClass ?? 'h-6'
          )}
        />
      )}
    </div>
  )
}

function ServiceCard(props: {
  featured?: boolean
  service: GuardianService
  purchaseEnabled: boolean
  onBook: (
    service: GuardianService,
    period: GuardianBillingPeriod,
    addClaudeMax: boolean,
    addClaudeUltra: boolean,
    addClaudePro: boolean
  ) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const labels = useGuardianLabels()
  const [addClaudeMax, setAddClaudeMax] = useState(false)
  const [addClaudePro, setAddClaudePro] = useState(false)
  const [addClaudeUltra, setAddClaudeUltra] = useState(false)
  const [period, setPeriod] = useState<GuardianBillingPeriod>('monthly')
  const pricing = guardianPeriodPrice(props.service, period)
  const macMini = props.service.route === 'mac_mini'
  const category = serviceCategory(props.service)
  const offer = guardianServiceOffer(props.service)
  const displayTags = serviceDisplayTags(props.service)
  let variant: ServiceCardVariant = 'grid'
  if (macMini) {
    variant = 'mac_mini'
  } else if (props.featured) {
    variant = 'featured'
  }
  const isFeatured = variant === 'featured'
  const isCompactGrid = variant === 'grid'
  const styles = CARD_VARIANT_STYLES[variant]

  let bookingLabel = props.purchaseEnabled
    ? t('Book this service')
    : t('Ordering unavailable')
  if (props.service.out_of_stock) {
    bookingLabel = t('Temporarily out of stock')
  }

  const ipMode = resolveGuardianIPMode(props.service)
  const bookingDisabled =
    !props.purchaseEnabled ||
    (ipMode === 'required' &&
      !(props.service.ip_options ?? []).some((option) => option.enabled)) ||
    props.service.out_of_stock ||
    (addClaudePro && props.service.claude_pro_out_of_stock) ||
    (addClaudeMax && props.service.claude_max_out_of_stock) ||
    (addClaudeUltra && props.service.claude_ultra_out_of_stock)

  const handleBook = () =>
    props.onBook(
      props.service,
      period,
      addClaudeMax,
      addClaudeUltra,
      addClaudePro
    )

  const showStockNote =
    (props.service.out_of_stock ||
      props.service.claude_pro_out_of_stock ||
      props.service.claude_max_out_of_stock ||
      props.service.claude_ultra_out_of_stock) &&
    !!props.service.stock_note

  const stickerSpace = offer && (isFeatured ? 'pr-16 lg:pr-0' : 'pr-16')
  const headerRow = (
    <div
      className={cn(
        'flex justify-between gap-2',
        styles.headerRow,
        offer && 'h-auto min-h-5 flex-wrap',
        stickerSpace
      )}
    >
      <p
        className={cn(
          'g-mono text-xs text-[var(--g-ink-soft)]',
          isCompactGrid ? 'min-w-0 truncate' : 'shrink-0'
        )}
      >
        {category && props.service.route === 'any'
          ? labels.serviceCategory[category]
          : labels.serviceRoute[props.service.route]}
      </p>
      <div
        className={cn(
          'flex justify-end',
          isCompactGrid ? 'shrink-0 items-center gap-1' : 'flex-wrap gap-1.5',
          offer && 'max-w-full flex-wrap justify-start'
        )}
      >
        {props.service.out_of_stock && (
          <Badge
            variant='outline'
            className={isCompactGrid ? 'px-1.5 py-0 text-[11px]' : undefined}
          >
            {t('Temporarily out of stock')}
          </Badge>
        )}
        {props.service.invoice_enabled && (
          <Badge
            variant='outline'
            className={cn(
              'border-[var(--g-rule)] text-[var(--g-ink-soft)]',
              isCompactGrid && 'px-1.5 py-0 text-[11px]'
            )}
          >
            {t('Supports invoicing')}
          </Badge>
        )}
        {props.service.badge && (
          <Badge
            className={cn(
              'bg-[var(--g-accent-wash)] text-[var(--g-accent)]',
              isCompactGrid && 'px-2 py-0 text-[11px]',
              offer &&
                'h-auto min-h-5 max-w-full wrap-anywhere whitespace-normal'
            )}
          >
            {props.service.badge}
          </Badge>
        )}
      </div>
    </div>
  )

  const headingBlock = (
    <div
      className={cn(
        'flex items-start justify-between gap-3',
        stickerSpace,
        macMini ? 'mt-3' : 'mt-2'
      )}
    >
      <div className='min-w-0 flex-1'>
        <h3
          className={cn(
            'g-heading',
            isCompactGrid ? 'h-6 truncate text-lg leading-6' : 'text-2xl'
          )}
          title={isCompactGrid ? props.service.title : undefined}
        >
          {props.service.title}
        </h3>
        {isCompactGrid ? (
          <ScrollFadeBox
            className='mt-1 h-9'
            fadeHeightClass='h-3.5'
            contentClassName='text-xs leading-[1.125rem] text-[var(--g-ink-soft)]'
            title={props.service.subtitle || undefined}
          >
            {props.service.subtitle && <p>{props.service.subtitle}</p>}
          </ScrollFadeBox>
        ) : (
          props.service.subtitle && (
            <p
              className={cn(
                'text-[var(--g-ink-soft)]',
                macMini
                  ? 'mt-2 text-[0.9375rem] leading-7'
                  : 'mt-1 text-sm leading-5'
              )}
            >
              {props.service.subtitle}
            </p>
          )
        )}
      </div>
      {macMini && props.service.chip && (
        <MacChipIcon chip={props.service.chip} className='size-16' />
      )}
    </div>
  )

  const tagBadges = displayTags.length > 0 && (
    <div
      className={cn(
        'flex flex-wrap content-start',
        macMini ? 'gap-2' : 'gap-1.5',
        isCompactGrid && 'pb-1'
      )}
      aria-label={!isCompactGrid ? t('Display tags') : undefined}
    >
      {displayTags.map((tag) => (
        <Badge
          key={tag}
          variant='outline'
          className={cn(
            'max-w-full gap-1.5 rounded-md border-[var(--g-rule)] bg-[var(--g-accent-wash)] font-medium whitespace-normal text-[var(--g-ink)]',
            macMini
              ? 'px-2.5 py-1 text-xs leading-5'
              : 'px-2 py-0.5 text-[11px] leading-4'
          )}
        >
          <span
            aria-hidden='true'
            className='size-1 shrink-0 rounded-full bg-[var(--g-accent)]'
          />
          <span className='min-w-0 break-words'>{tag}</span>
        </Badge>
      ))}
    </div>
  )

  const tagsBlock = isCompactGrid ? (
    <ScrollFadeBox
      className='mt-2.5 h-[3.5rem]'
      fadeHeightClass='h-5'
      ariaLabel={displayTags.length ? t('Display tags') : undefined}
    >
      {tagBadges}
    </ScrollFadeBox>
  ) : (
    tagBadges && <div className={macMini ? 'mt-4' : 'mt-2.5'}>{tagBadges}</div>
  )

  const priceRow = (
    <div
      className={cn(
        'flex items-baseline gap-y-1',
        styles.priceRow,
        offer && 'h-auto min-h-8 flex-wrap'
      )}
    >
      {offer ? (
        <ServiceOfferPrice
          offer={offer}
          className={cn('g-display text-[var(--g-accent)]', styles.priceText)}
        />
      ) : (
        <p
          className={cn(
            'g-display leading-none whitespace-nowrap',
            styles.priceText
          )}
        >
          {formatCny(pricing.total, locale)}
        </p>
      )}
      {props.service.sold_count != null && (
        <p
          className={cn(
            'shrink-0 whitespace-nowrap text-[var(--g-ink-soft)]',
            isCompactGrid ? 'text-xs' : 'text-sm'
          )}
        >
          <Trans
            t={t}
            i18nKey='Sold: {{total}}'
            defaults='Sold: <highlight>{{total}}</highlight>'
            values={{ total: formatNumber(props.service.sold_count, locale) }}
            components={{
              highlight: (
                <span className='font-semibold text-[var(--g-accent)]' />
              ),
            }}
          />
        </p>
      )}
    </div>
  )

  const deliveryNote = isCompactGrid ? (
    <div className='mt-1 flex h-4 items-center'>
      {props.service.delivery_note && (
        <p
          className='flex min-w-0 items-center gap-1.5 truncate text-xs text-[var(--g-ink-soft)]'
          title={props.service.delivery_note}
        >
          <Clock className='size-3 shrink-0' aria-hidden='true' />
          <span className='truncate'>{props.service.delivery_note}</span>
        </p>
      )}
    </div>
  ) : (
    props.service.delivery_note && (
      <p
        className={cn(
          'flex items-center gap-1.5 text-[var(--g-ink-soft)]',
          macMini ? 'mt-2 text-sm' : 'mt-1 text-xs'
        )}
      >
        <Clock className='size-3.5 shrink-0' aria-hidden='true' />
        {props.service.delivery_note}
      </p>
    )
  )

  const featureItems = props.service.features.length > 0 && (
    <ul className={styles.featureList}>
      {props.service.features.map((feature) => (
        <li key={feature} className={cn('flex', macMini ? 'gap-2.5' : 'gap-2')}>
          <span
            aria-hidden='true'
            className={cn(
              'shrink-0 border-t border-[var(--g-accent)]',
              macMini ? 'mt-[0.7em] w-3' : 'mt-[0.65em] w-2.5'
            )}
          />
          <span>{feature}</span>
        </li>
      ))}
    </ul>
  )

  const stockNoteEl = showStockNote && (
    <p
      className={cn(
        'text-[var(--g-ink-soft)]',
        macMini ? 'mt-4 text-sm' : 'mt-2.5 text-xs'
      )}
    >
      {props.service.stock_note}
    </p>
  )

  const bookButton = (
    <Button
      className={styles.button}
      disabled={bookingDisabled}
      onClick={handleBook}
    >
      {bookingLabel}
    </Button>
  )

  const macMiniSpecs = macMini &&
    (props.service.region || props.service.hardware_config) && (
      <dl className='mt-4 space-y-2 text-sm text-[var(--g-ink-soft)]'>
        {props.service.region && (
          <div className='flex flex-wrap justify-between gap-x-3 gap-y-1'>
            <dt>{t('Hosting region')}</dt>
            <dd className='text-[var(--g-ink)]'>
              {labels.macRegion[props.service.region]}
            </dd>
          </div>
        )}
        {props.service.hardware_config && (
          <div className='flex flex-wrap justify-between gap-x-3 gap-y-1'>
            <dt>{t('Hardware configuration')}</dt>
            <dd className='text-[var(--g-ink)]'>
              {labels.macConfig[props.service.hardware_config]}
            </dd>
          </div>
        )}
      </dl>
    )

  const macMiniFooterExtras = macMini && (
    <>
      <div className='grid auto-rows-fr grid-cols-3 gap-2 sm:gap-3'>
        <ClaudeSubscriptionAddon
          variant='pro'
          outOfStock={props.service.claude_pro_out_of_stock}
          disabled={props.service.out_of_stock}
          priceCents={props.service.claude_pro_price_cents ?? 0}
          checked={addClaudePro}
          onCheckedChange={(checked) => {
            setAddClaudePro(checked)
            if (checked) {
              setAddClaudeMax(false)
              setAddClaudeUltra(false)
            }
          }}
        />
        <ClaudeSubscriptionAddon
          variant='max'
          outOfStock={props.service.claude_max_out_of_stock}
          disabled={props.service.out_of_stock}
          priceCents={props.service.claude_max_price_cents ?? 0}
          checked={addClaudeMax}
          onCheckedChange={(checked) => {
            setAddClaudeMax(checked)
            if (checked) {
              setAddClaudeUltra(false)
              setAddClaudePro(false)
            }
          }}
        />
        <ClaudeSubscriptionAddon
          variant='ultra'
          outOfStock={props.service.claude_ultra_out_of_stock}
          disabled={props.service.out_of_stock}
          priceCents={props.service.claude_ultra_price_cents ?? 0}
          checked={addClaudeUltra}
          onCheckedChange={(checked) => {
            setAddClaudeUltra(checked)
            if (checked) {
              setAddClaudeMax(false)
              setAddClaudePro(false)
            }
          }}
        />
      </div>
      <p className='text-sm font-semibold'>
        {t('Total: {{price}}', {
          price: formatCny(
            pricing.total +
              (addClaudePro ? (props.service.claude_pro_price_cents ?? 0) : 0) +
              (addClaudeUltra
                ? (props.service.claude_ultra_price_cents ?? 0)
                : 0) +
              (addClaudeMax ? (props.service.claude_max_price_cents ?? 0) : 0),
            locale
          ),
        })}
      </p>
    </>
  )

  return (
    <article
      className={cn(
        'relative rounded-2xl border bg-[var(--g-paper-raised)] transition-colors',
        isFeatured
          ? 'g-featured-ambient p-5'
          : cn(
              'g-rule flex h-full flex-col hover:border-[var(--g-rule-strong)]',
              macMini ? 'p-6' : 'p-4'
            )
      )}
    >
      {offer && (
        <ServiceOfferSticker
          offer={offer}
          className='absolute -top-4 -right-2.5 z-10'
        />
      )}
      {isFeatured ? (
        <div className='grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center lg:gap-6'>
          <div className='flex min-w-0 flex-col'>
            {headerRow}
            {headingBlock}
            {tagsBlock}
            <div className='mt-4 flex flex-wrap items-end justify-between gap-3'>
              <div>
                {priceRow}
                {deliveryNote}
              </div>
              {bookButton}
            </div>
          </div>
          {(featureItems || stockNoteEl) && (
            <div
              className={cn(
                'g-rule border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6',
                offer && 'lg:pr-16'
              )}
            >
              {featureItems}
              {stockNoteEl}
            </div>
          )}
        </div>
      ) : (
        <>
          {headerRow}
          {headingBlock}
          {tagsBlock}
          {macMiniSpecs}
          {priceRow}
          {macMini && (
            <GuardianPeriodSelector
              prices={props.service}
              value={period}
              onChange={setPeriod}
              label={t('Billing period')}
            />
          )}
          {deliveryNote}
          {isCompactGrid ? (
            <div className='g-rule mt-3 border-t pt-2.5'>
              <ScrollFadeBox className='h-[10.5rem]' fadeHeightClass='h-7'>
                {featureItems}
                {stockNoteEl}
              </ScrollFadeBox>
            </div>
          ) : (
            <>
              {featureItems && (
                <div className='g-rule mt-5 border-t pt-4'>{featureItems}</div>
              )}
              {stockNoteEl}
            </>
          )}
          <div className={cn('mt-auto', macMini ? 'space-y-4 pt-6' : 'pt-3')}>
            {macMiniFooterExtras}
            {bookButton}
          </div>
        </>
      )}
    </article>
  )
}

function ServicesFallback(props: { title: string; body: string }) {
  const { t } = useTranslation()
  return (
    <div className='g-rule rounded-2xl border border-dashed px-6 py-12 text-center'>
      <p className='g-heading text-xl'>{props.title}</p>
      <p className='mx-auto mt-3 max-w-md text-[0.9375rem] leading-7 text-[var(--g-ink-soft)]'>
        {props.body}
      </p>
      <Button
        variant='outline'
        className='mt-6 gap-1.5'
        render={<Link to='/support' />}
      >
        {t('Customer Service')}
        <ArrowUpRight aria-hidden='true' />
      </Button>
    </div>
  )
}

export function ServicesSection(props: {
  category?: 'setup' | 'mac_mini'
  filter?: ServiceFilter
  onFilterChange: (value?: ServiceFilter) => void
  requestedServiceId?: number
  requestedBillingPeriod?: GuardianBillingPeriod
  requestedClaudeMax?: boolean
  requestedClaudePro?: boolean
  requestedClaudeUltra?: boolean
  onRequestHandled: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const labels = useGuardianLabels()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.auth.user)
  const [addClaudeMax, setAddClaudeMax] = useState(false)
  const [addClaudePro, setAddClaudePro] = useState(false)
  const [addClaudeUltra, setAddClaudeUltra] = useState(false)
  const [billingPeriod, setBillingPeriod] =
    useState<GuardianBillingPeriod>('monthly')
  const [selected, setSelected] = useState<GuardianService | null>(null)
  const catalog = useQuery({
    queryKey: GUARDIAN_QUERY_KEYS.catalog,
    queryFn: getGuardianCatalog,
    meta: { errorToast: false },
    retry: 1,
  })
  const isMacMiniCategory = props.category === 'mac_mini'
  const listings = (catalog.data?.services ?? []).filter(
    (service) => (service.route === 'mac_mini') === isMacMiniCategory
  )
  const groups: Partial<Record<ServiceCategory | 'all', GuardianService[]>> = {
    all: listings,
  }
  // Keep an empty deep link scoped to its category instead of offering unrelated services.
  const filter = isMacMiniCategory ? undefined : props.filter
  const activeFilter = filter ? (`guardian:${filter}` as const) : 'all'
  groups[activeFilter] ??= []
  for (const service of listings) {
    const category = serviceCategory(service)
    if (!category) continue
    groups[category] ??= []
    groups[category].push(service)
  }
  const categories = SERVICE_FILTERS.filter((key) => groups[`guardian:${key}`])
  const services = groups[activeFilter] ?? []
  const customDetails =
    filter === 'custom'
      ? services.filter((service) => service.description?.trim())
      : []
  const purchaseEnabled = !!catalog.data?.purchase_enabled
  const {
    requestedServiceId,
    requestedBillingPeriod,
    requestedClaudeMax,
    requestedClaudeUltra,
    requestedClaudePro,
    onRequestHandled,
  } = props

  // Resume the booking a visitor started before signing in.
  useEffect(() => {
    if (!requestedServiceId || !catalog.isSuccess || !user) return
    const service = catalog.data.services.find(
      (item) => item.id === requestedServiceId
    )
    if (
      service &&
      !service.out_of_stock &&
      user &&
      catalog.data.purchase_enabled
    ) {
      const requested = requestedBillingPeriod ?? 'monthly'
      setBillingPeriod(
        guardianPeriodPrice(service, requested).total > 0
          ? requested
          : 'monthly'
      )
      setAddClaudeMax(
        !!requestedClaudeMax &&
          !requestedClaudeUltra &&
          !requestedClaudePro &&
          service.route === 'mac_mini' &&
          (service.claude_max_price_cents ?? 0) > 0
      )
      setAddClaudeUltra(
        !!requestedClaudeUltra &&
          !requestedClaudePro &&
          service.route === 'mac_mini' &&
          (service.claude_ultra_price_cents ?? 0) > 0
      )
      setAddClaudePro(
        !!requestedClaudePro &&
          service.route === 'mac_mini' &&
          (service.claude_pro_price_cents ?? 0) > 0
      )
      setSelected(service)
    }
    onRequestHandled()
  }, [
    requestedServiceId,
    requestedBillingPeriod,
    requestedClaudeMax,
    requestedClaudeUltra,
    requestedClaudePro,
    catalog.isSuccess,
    catalog.data,
    user,
    onRequestHandled,
  ])

  const book = (
    service: GuardianService,
    period: GuardianBillingPeriod,
    addon: boolean,
    ultra: boolean,
    pro: boolean
  ) => {
    if (!user) {
      void navigate({
        to: '/sign-in',
        search: {
          redirect: `/guardian/services?service=${service.id}${service.route === 'mac_mini' ? `&category=mac_mini&billing_period=${period}${addon ? '&claude_max=yes' : ''}${ultra ? '&claude_ultra=yes' : ''}${pro ? '&claude_pro=yes' : ''}` : ''}`,
        },
      })
      return
    }
    setBillingPeriod(period)
    setAddClaudeMax(addon)
    setAddClaudeUltra(ultra)
    setAddClaudePro(pro)
    setSelected(service)
  }

  const hasFeatured =
    !isMacMiniCategory &&
    ((activeFilter === 'guardian:setup' && services.length === 1) ||
      (services.length >= 5 && services.length % 4 === 1))
  const featuredService = hasFeatured ? services[0] : null
  const gridServices = hasFeatured ? services.slice(1) : services
  const useCenteredFlex = isMacMiniCategory || gridServices.length <= 3
  const gridClass =
    gridServices.length % 4 === 0
      ? SERVICE_GRID_FOUR_CLASS
      : SERVICE_GRID_FALLBACK_CLASS
  let gridItemClass = 'h-full'
  if (isMacMiniCategory) {
    gridItemClass = MAC_CARD_WIDTH
  } else if (useCenteredFlex) {
    gridItemClass = SERVICE_CARD_WIDTH
  }

  return (
    <div id='catalog' className='scroll-mt-24'>
      {catalog.isPending && (
        <div
          className={
            isMacMiniCategory
              ? 'flex flex-wrap justify-center gap-5'
              : 'space-y-5'
          }
        >
          {!isMacMiniCategory && (
            <Skeleton className='h-56 w-full rounded-2xl' />
          )}
          <div
            className={
              isMacMiniCategory
                ? 'flex flex-wrap justify-center gap-5'
                : SERVICE_GRID_FOUR_CLASS
            }
          >
            {(isMacMiniCategory ? [0, 1, 2] : [0, 1, 2, 3]).map((key) => (
              <Skeleton
                key={key}
                className={cn(
                  'h-96 rounded-2xl',
                  isMacMiniCategory ? MAC_CARD_WIDTH : 'w-full'
                )}
              />
            ))}
          </div>
        </div>
      )}

      {catalog.isSuccess && categories.length > 0 && (
        <div
          role='group'
          aria-label={t('Claude Suite category')}
          className='g-hero-actions mb-6 flex flex-wrap justify-center gap-1.5 sm:gap-2'
        >
          {[undefined, ...categories].map((value) => {
            const key = value ? (`guardian:${value}` as const) : 'all'
            return (
              <Button
                key={key}
                type='button'
                variant={filter === value ? 'default' : 'outline'}
                aria-pressed={filter === value}
                onClick={() => props.onFilterChange(value)}
                className='h-9 gap-1.5 px-3 text-[0.8125rem] sm:px-4 sm:text-sm'
              >
                {key === 'all' ? t('All') : labels.serviceCategory[key]}{' '}
                <span className='g-mono text-xs opacity-75'>
                  {formatNumber(groups[key]?.length, locale)}
                </span>
              </Button>
            )
          })}
        </div>
      )}

      {catalog.isSuccess && filter && services.length === 0 && (
        <EmptyState
          icon={PackageOpen}
          title={t('No services are listed in this category yet.')}
          className='min-h-32'
        />
      )}
      {(catalog.isError ||
        (catalog.isSuccess && !filter && services.length === 0)) && (
        <ServicesFallback
          title={t('Services are being prepared')}
          body={t(
            'Online booking is not open yet. Contact customer service and we will help you plan your setup.'
          )}
        />
      )}

      {catalog.isSuccess && services.length > 0 && (
        <>
          {!purchaseEnabled && (
            <p
              role='status'
              className='mb-6 text-center text-sm text-[var(--g-ink-soft)]'
            >
              {t(
                'Online ordering is paused right now. Contact customer service to book.'
              )}
            </p>
          )}
          <div className='space-y-4'>
            {featuredService && (
              <AnimateInView key={featuredService.id} delay={0}>
                <ServiceCard
                  featured
                  service={featuredService}
                  purchaseEnabled={purchaseEnabled}
                  onBook={book}
                />
              </AnimateInView>
            )}
            <div
              className={
                useCenteredFlex
                  ? 'flex flex-wrap justify-center gap-5'
                  : gridClass
              }
            >
              {/* Keep layout changes off the element whose visibility AnimateInView controls. */}
              {gridServices.map((service, index) => (
                <div key={service.id} className={gridItemClass}>
                  <AnimateInView
                    delay={(index + (featuredService ? 1 : 0)) * 70}
                    className='h-full'
                  >
                    <ServiceCard
                      service={service}
                      purchaseEnabled={purchaseEnabled}
                      onBook={book}
                    />
                  </AnimateInView>
                </div>
              ))}
            </div>
          </div>
          <p className='mt-6 text-center text-sm text-[var(--g-ink-soft)]'>
            {t(
              'Prices in CNY, paid through the site payment gateway. After payment we reach out through the contact you leave to schedule a time.'
            )}
          </p>
        </>
      )}

      {customDetails.length > 0 && (
        <section
          id='custom-details'
          aria-labelledby='custom-details-title'
          className='py-12 lg:py-16'
        >
          <SectionHeading
            id='custom-details'
            eyebrow={t('Premium customization')}
            title={t('What you get')}
          />
          <dl className='mt-8 grid gap-8 md:grid-cols-2'>
            {customDetails.map((service) => (
              <div
                key={service.id}
                className='g-rule min-w-0 border-t pt-5 wrap-anywhere'
              >
                <dt className='g-heading text-xl'>{service.title}</dt>
                <dd className='mt-3 text-[0.9375rem] leading-7 whitespace-pre-line text-[var(--g-ink-soft)]'>
                  {service.description}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {selected && catalog.data && (
        <CheckoutDialog
          service={selected}
          billingPeriod={billingPeriod}
          addClaudeMax={addClaudeMax}
          addClaudeUltra={addClaudeUltra}
          addClaudePro={addClaudePro}
          payMethods={catalog.data.pay_methods}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
