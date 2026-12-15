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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BadgeDollarSign,
  CircleDollarSign,
  Info,
  Landmark,
  ReceiptText,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  TimeRangeFilterDialog,
  type TimeRangeFilterValue,
} from '@/components/time-range-filter-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { getSavedChartPreferences } from '@/features/dashboard/lib'
import { toIntlLocale } from '@/i18n/languages'
import {
  formatDateStr,
  formatMinorCurrency,
  formatNumber,
  formatPercent,
} from '@/lib/format'
import { getRollingDateRange } from '@/lib/time'
import { cn } from '@/lib/utils'

import {
  createRevenueCost,
  getExternalRevenueSummary,
  getPlatformRevenueSummary,
  getRevenueCosts,
  updateRevenueCost,
} from '../api'
import {
  calculateRevenueProfit,
  calculateSharePercent,
  combineRevenueTotals,
  revenueMonthKey,
  sumMinorAmounts,
} from '../lib/analytics'
import type { ExternalRevenueSourceTotal, RevenueCostMutation } from '../types'
import { RevenueCostEditor } from './revenue-cost-editor'
import { RevenueVisualization } from './revenue-visualization'

function formatExternalSourceLabel(
  item: ExternalRevenueSourceTotal,
  translate: (key: string) => string
): string {
  if (item.source === 'other') return item.source_label || translate('Other')
  const map: Record<
    Exclude<ExternalRevenueSourceTotal['source'], 'other'>,
    string
  > = {
    xianyu: 'Xianyu',
    wechat: 'WeChat',
    alipay: 'Alipay',
  }
  return translate(map[item.source])
}

export function RevenueOverview() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const chartPreferences = useMemo(() => getSavedChartPreferences(), [])
  const [filters, setFilters] = useState<TimeRangeFilterValue>(() => {
    const { start, end } = getRollingDateRange(
      chartPreferences.defaultTimeRangeDays
    )
    return {
      start_timestamp: start,
      end_timestamp: end,
      time_granularity: chartPreferences.defaultTimeGranularity,
    }
  })
  const range = useMemo(() => {
    const start = filters.start_timestamp ?? new Date()
    const end = filters.end_timestamp ?? new Date()
    return {
      startTime: Math.floor(start.getTime() / 1000),
      endTime: Math.floor(end.getTime() / 1000),
      monthKey: revenueMonthKey(start),
      rangeLabel: `${formatDateStr(start)} ~ ${formatDateStr(end)}`,
    }
  }, [filters.end_timestamp, filters.start_timestamp])
  const platformQuery = useQuery({
    queryKey: ['revenue', 'platform-summary', range.startTime, range.endTime],
    queryFn: () => getPlatformRevenueSummary(range.startTime, range.endTime),
  })
  const externalQuery = useQuery({
    queryKey: ['revenue', 'external-summary', range.startTime, range.endTime],
    queryFn: () => getExternalRevenueSummary(range.startTime, range.endTime),
  })
  const { monthKey, rangeLabel } = range
  const costsQuery = useQuery({
    queryKey: ['revenue', 'costs', monthKey],
    queryFn: () => getRevenueCosts({ month: monthKey, page: 1, pageSize: 100 }),
  })
  const platform = platformQuery.data?.data
  const business = platform?.guardian
  const external = externalQuery.data?.data
  const totals = useMemo(
    () => combineRevenueTotals(platform, external),
    [external, platform]
  )
  const costItems = costsQuery.data?.data?.items
  const availableCurrencies = useMemo(() => {
    const currencies = new Set([
      ...totals.map((item) => item.currency),
      ...(costItems ?? []).map((item) => item.currency),
    ])
    return [...currencies].sort()
  }, [costItems, totals])
  const [currency, setCurrency] = useState('CNY')
  useEffect(() => {
    if (availableCurrencies.length === 0) return
    if (!availableCurrencies.includes(currency)) {
      setCurrency(availableCurrencies[0])
    }
  }, [availableCurrencies, currency])
  const selected = totals.find((item) => item.currency === currency) ?? {
    currency,
    totalAmountMinor: '0',
    platformAmountMinor: '0',
    externalAmountMinor: '0',
    platformCount: 0,
    externalCount: 0,
  }
  const platformSources = platform?.by_source
  const guardianSource = platformSources?.find(
    (item) => item.source === 'guardian' && item.currency === currency
  )
  const rechargeSource = platformSources?.find(
    (item) =>
      item.source === 'recharge_subscription' && item.currency === currency
  )
  const externalSources = useMemo(
    () =>
      (external?.by_source ?? []).filter((item) => item.currency === currency),
    [currency, external?.by_source]
  )
  const costRecords = useMemo(
    () => (costItems ?? []).filter((item) => item.currency === currency),
    [costItems, currency]
  )
  const costMinor = useMemo(
    () => sumMinorAmounts(costRecords.map((item) => item.amount_minor)),
    [costRecords]
  )
  const createCostMutation = useMutation({
    mutationFn: createRevenueCost,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['revenue', 'costs'] })
    },
  })
  const updateCostMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number
      payload: RevenueCostMutation
    }) => updateRevenueCost(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['revenue', 'costs'] })
    },
  })
  const profit = useMemo(
    () => calculateRevenueProfit(selected.totalAmountMinor, costMinor),
    [costMinor, selected.totalAmountMinor]
  )
  const netIsNegative = profit.netAmountMinor.startsWith('-')
  const loading = platformQuery.isLoading || externalQuery.isLoading
  const totalEntries = selected.platformCount + selected.externalCount
  const platformShare = calculateSharePercent(
    selected.platformAmountMinor,
    selected.totalAmountMinor
  )
  const externalShare = calculateSharePercent(
    selected.externalAmountMinor,
    selected.totalAmountMinor
  )
  const rechargeShare = calculateSharePercent(
    rechargeSource?.amount_minor ?? '0',
    selected.totalAmountMinor
  )
  const guardianShare = calculateSharePercent(
    guardianSource?.amount_minor ?? '0',
    selected.totalAmountMinor
  )
  const hasPlatformBreakdown = Boolean(
    platformQuery.isLoading || platformSources
  )
  const compositionSegments = hasPlatformBreakdown
    ? [
        {
          id: 'recharge',
          share: rechargeShare,
          className: 'bg-blue-600 dark:bg-blue-500',
        },
        {
          id: 'guardian',
          share: guardianShare,
          className: 'bg-teal-600 dark:bg-teal-500',
        },
        {
          id: 'external',
          share: externalShare,
          className: 'bg-amber-500 dark:bg-amber-400',
        },
      ]
    : [
        {
          id: 'platform',
          share: platformShare,
          className: 'bg-blue-600 dark:bg-blue-500',
        },
        {
          id: 'external',
          share: externalShare,
          className: 'bg-amber-500 dark:bg-amber-400',
        },
      ]

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-2'>
          <TimeRangeFilterDialog
            currentFilters={filters}
            defaultTimeRangeDays={chartPreferences.defaultTimeRangeDays}
            defaultTimeGranularity={chartPreferences.defaultTimeGranularity}
            onFilterChange={setFilters}
            onReset={() => {
              const { start, end } = getRollingDateRange(
                chartPreferences.defaultTimeRangeDays
              )
              setFilters({
                start_timestamp: start,
                end_timestamp: end,
                time_granularity: chartPreferences.defaultTimeGranularity,
              })
            }}
            titleKey='Revenue management'
            descriptionKey='Filter revenue data by time range.'
            showGranularity={false}
          />
          <span className='text-muted-foreground text-xs tabular-nums'>
            {rangeLabel}
          </span>
        </div>
        <Select
          value={currency}
          onValueChange={(value) => value && setCurrency(value)}
        >
          <SelectTrigger className='w-28' aria-label={t('Currency')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(availableCurrencies.length > 0
              ? availableCurrencies
              : ['CNY']
            ).map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {platformQuery.isError || externalQuery.isError || costsQuery.isError ? (
        <Alert variant='destructive'>
          <AlertDescription>
            {costsQuery.isError
              ? t('Failed to load cost records')
              : t('Failed to load revenue data')}
          </AlertDescription>
        </Alert>
      ) : null}

      <section
        data-revenue-summary-panel='true'
        className='bg-card overflow-hidden rounded-xl border'
      >
        <div className='grid divide-y md:grid-cols-3 md:divide-x md:divide-y-0'>
          <div className='space-y-1.5 p-4 sm:p-5'>
            <div className='flex items-center justify-between gap-2'>
              <p className='text-muted-foreground text-xs font-medium'>
                {t('Total revenue')}
              </p>
              <CircleDollarSign
                className='text-muted-foreground size-4 shrink-0'
                aria-hidden='true'
              />
            </div>
            {loading ? (
              <Skeleton className='h-8 w-36' />
            ) : (
              <p className='text-2xl font-semibold tracking-tight wrap-anywhere tabular-nums'>
                {formatMinorCurrency(selected.totalAmountMinor, currency)}
              </p>
            )}
            <p className='text-muted-foreground text-xs'>
              {t('{{count}} revenue entries', {
                count: formatNumber(totalEntries, locale),
              })}
            </p>
          </div>

          <div className='space-y-1.5 p-4 sm:p-5'>
            <div className='flex items-center justify-between gap-2'>
              <div className='flex items-center gap-2'>
                <p className='text-muted-foreground text-xs font-medium'>
                  {t('Total cost')}
                </p>
                <Badge variant='outline' className='h-5 px-1.5 text-[11px]'>
                  {monthKey}
                </Badge>
              </div>
              <ReceiptText
                className='text-muted-foreground size-4 shrink-0'
                aria-hidden='true'
              />
            </div>
            {costsQuery.isLoading ? (
              <Skeleton className='h-8 w-32' />
            ) : (
              <p className='text-2xl font-semibold tracking-tight wrap-anywhere tabular-nums'>
                {formatMinorCurrency(profit.costAmountMinor, currency)}
              </p>
            )}
            <p className='text-muted-foreground text-xs'>
              {t('{{count}} recorded cost items', {
                count: formatNumber(costRecords.length, locale),
              })}
            </p>
          </div>

          <div className='space-y-1.5 p-4 sm:p-5'>
            <div className='flex items-center justify-between gap-2'>
              <div className='flex flex-wrap items-center gap-2'>
                <p className='text-muted-foreground text-xs font-medium'>
                  {t('Net income')}
                </p>
                <Badge
                  variant='secondary'
                  className='h-5 px-1.5 text-[11px] font-medium tabular-nums'
                >
                  {t('Profit margin')}{' '}
                  {profit.marginPercent === null
                    ? '-'
                    : formatPercent(profit.marginPercent)}
                </Badge>
              </div>
              {netIsNegative ? (
                <TrendingDown
                  className='text-destructive size-4 shrink-0'
                  aria-hidden='true'
                />
              ) : (
                <TrendingUp
                  className='size-4 shrink-0 text-emerald-600 dark:text-emerald-400'
                  aria-hidden='true'
                />
              )}
            </div>
            {loading ? (
              <Skeleton className='h-8 w-36' />
            ) : (
              <p
                className={cn(
                  'text-2xl font-semibold tracking-tight wrap-anywhere tabular-nums',
                  netIsNegative
                    ? 'text-destructive'
                    : 'text-emerald-600 dark:text-emerald-400'
                )}
              >
                {formatMinorCurrency(profit.netAmountMinor, currency)}
              </p>
            )}
            <p className='text-muted-foreground text-xs'>
              {t('Total revenue minus total cost')}
            </p>
          </div>
        </div>

        <div className='bg-muted/20 border-t px-4 py-3.5 sm:px-5'>
          <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
            <span className='text-muted-foreground text-xs font-medium'>
              {t('Revenue structure')}
            </span>
            <div className='bg-muted flex h-2 w-full max-w-md overflow-hidden rounded-full sm:w-64'>
              {compositionSegments.map((segment) =>
                segment.share > 0 ? (
                  <span
                    key={segment.id}
                    className={cn('h-full transition-all', segment.className)}
                    style={{ width: `${segment.share}%` }}
                  />
                ) : null
              )}
            </div>
          </div>

          <div className='grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:divide-x'>
            <div className='space-y-3 lg:pr-4'>
              <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
                <div className='flex items-center gap-2'>
                  <Landmark
                    className='text-muted-foreground size-3.5 shrink-0'
                    aria-hidden='true'
                  />
                  <span className='text-sm font-medium'>
                    {t('Platform revenue')}
                  </span>
                  <span className='text-muted-foreground text-xs tabular-nums'>
                    {formatPercent(platformShare)}
                  </span>
                </div>
                <div className='text-right'>
                  {loading ? (
                    <Skeleton className='h-5 w-24' />
                  ) : (
                    <p className='text-base font-semibold wrap-anywhere tabular-nums'>
                      {formatMinorCurrency(
                        selected.platformAmountMinor,
                        currency
                      )}
                    </p>
                  )}
                  <p className='text-muted-foreground text-xs'>
                    {t('{{count}} successful orders', {
                      count: formatNumber(selected.platformCount, locale),
                    })}
                  </p>
                </div>
              </div>

              {hasPlatformBreakdown ? (
                <div className='border-border/60 grid gap-3 border-t pt-2.5 sm:grid-cols-2'>
                  <div className='space-y-0.5'>
                    <div className='flex items-center gap-1.5'>
                      <span
                        className='size-2 shrink-0 rounded-full bg-blue-600 dark:bg-blue-500'
                        aria-hidden='true'
                      />
                      <p className='text-muted-foreground text-xs'>
                        {t('Recharge and subscription revenue')}
                      </p>
                    </div>
                    {platformQuery.isLoading ? (
                      <Skeleton className='h-5 w-24' />
                    ) : (
                      <p className='text-sm font-semibold wrap-anywhere tabular-nums'>
                        {formatMinorCurrency(
                          rechargeSource?.amount_minor ?? '0',
                          currency
                        )}
                      </p>
                    )}
                    <p className='text-muted-foreground text-xs tabular-nums'>
                      {t('{{count}} successful orders', {
                        count: formatNumber(rechargeSource?.count ?? 0, locale),
                      })}{' '}
                      · {formatPercent(rechargeShare)}
                    </p>
                  </div>

                  <div className='space-y-0.5'>
                    <div className='flex items-center gap-1.5'>
                      <span
                        className='size-2 shrink-0 rounded-full bg-teal-600 dark:bg-teal-500'
                        aria-hidden='true'
                      />
                      <p className='text-muted-foreground text-xs'>
                        {t('Guardian revenue')}
                      </p>
                    </div>
                    {platformQuery.isLoading ? (
                      <Skeleton className='h-5 w-24' />
                    ) : (
                      <p className='text-sm font-semibold wrap-anywhere tabular-nums'>
                        {formatMinorCurrency(
                          guardianSource?.amount_minor ?? '0',
                          currency
                        )}
                      </p>
                    )}
                    <p className='text-muted-foreground text-xs tabular-nums'>
                      {t('{{count}} successful orders', {
                        count: formatNumber(guardianSource?.count ?? 0, locale),
                      })}{' '}
                      · {formatPercent(guardianShare)}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>

            <div className='border-border/60 space-y-3 border-t pt-3 lg:border-t-0 lg:pt-0 lg:pl-4'>
              <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
                <div className='flex items-center gap-2'>
                  <span
                    className='size-2 shrink-0 rounded-full bg-amber-500 dark:bg-amber-400'
                    aria-hidden='true'
                  />
                  <BadgeDollarSign
                    className='text-muted-foreground size-3.5 shrink-0'
                    aria-hidden='true'
                  />
                  <span className='text-sm font-medium'>
                    {t('External revenue')}
                  </span>
                  <span className='text-muted-foreground text-xs tabular-nums'>
                    {formatPercent(externalShare)}
                  </span>
                </div>
                <div className='text-right'>
                  {loading ? (
                    <Skeleton className='h-5 w-24' />
                  ) : (
                    <p className='text-base font-semibold wrap-anywhere tabular-nums'>
                      {formatMinorCurrency(
                        selected.externalAmountMinor,
                        currency
                      )}
                    </p>
                  )}
                  <p className='text-muted-foreground text-xs'>
                    {t('{{count}} active records', {
                      count: formatNumber(selected.externalCount, locale),
                    })}
                  </p>
                </div>
              </div>

              {externalSources.length > 0 ? (
                <div className='border-border/60 flex flex-wrap gap-x-4 gap-y-1.5 border-t pt-2.5 text-xs'>
                  {externalSources.slice(0, 4).map((item) => (
                    <div
                      key={`${item.source}-${item.source_label}`}
                      className='flex items-baseline gap-1.5'
                    >
                      <span className='text-muted-foreground'>
                        {formatExternalSourceLabel(item, t)}
                      </span>
                      <span className='font-medium wrap-anywhere tabular-nums'>
                        {formatMinorCurrency(item.amount_minor, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className='text-muted-foreground border-border/60 border-t pt-2.5 text-xs'>
                  {t('External revenue only affects reports.')}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
      {business && currency === 'CNY' && (
        <section className='bg-card rounded-xl border p-5'>
          <div className='flex flex-wrap items-baseline justify-between gap-2'>
            <h3 className='text-sm font-medium'>
              {t('Guardian gross receipts')}
            </h3>
            <strong className='tabular-nums'>
              {formatMinorCurrency(business.gross, currency)}
            </strong>
          </div>
          <div className='mt-3 grid gap-4 sm:grid-cols-3'>
            {[
              [
                [t('Platform payment'), business.platform],
                [t('Offsite payment'), business.offsite],
              ],
              [
                [t('New purchase'), business.purchases],
                [t('Renewal'), business.renewals],
              ],
              [
                [t('Overseas Mac mini'), business.mac],
                [t('Service catalog'), business.catalog],
              ],
            ].map((group) => (
              <dl
                key={group[0][0]}
                className='bg-muted/50 space-y-2 rounded-lg p-3 text-sm'
              >
                {group.map(([label, value]) => (
                  <div
                    key={label}
                    className='flex flex-wrap justify-between gap-1'
                  >
                    <dt className='text-muted-foreground'>{label}</dt>
                    <dd className='tabular-nums'>
                      {formatMinorCurrency(value, currency)}
                    </dd>
                  </div>
                ))}
              </dl>
            ))}
          </div>
          <p className='text-muted-foreground mt-3 text-xs'>
            {t('Share of paying customers who renewed in this period')} ·{' '}
            {formatNumber(business.renewing_buyers, locale)} /{' '}
            {formatNumber(business.buyers, locale)} ·{' '}
            {formatPercent(
              calculateSharePercent(
                String(business.renewing_buyers),
                String(business.buyers)
              )
            )}
          </p>
        </section>
      )}

      <RevenueVisualization
        currency={currency}
        platform={platform}
        external={external}
      />

      <RevenueCostEditor
        month={monthKey}
        currency={currency}
        records={costRecords}
        totalAmountMinor={costMinor}
        loading={costsQuery.isLoading}
        error={costsQuery.isError}
        onSaved={async (payload, record) => {
          if (record) {
            await updateCostMutation.mutateAsync({ id: record.id, payload })
            return
          }
          await createCostMutation.mutateAsync(payload)
        }}
      />

      <p className='text-muted-foreground flex items-start gap-2 px-1 text-xs leading-relaxed'>
        <Info className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />
        <span>
          {t(
            'Platform revenue includes paid Guardian service orders, including those marked refunded, at the original paid amount and payment date. External revenue only affects reports.'
          )}
        </span>
      </p>
    </div>
  )
}
