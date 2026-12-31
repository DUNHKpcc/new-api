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
import { Info } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  TimeRangeFilterDialog,
  type TimeRangeFilterValue,
} from '@/components/time-range-filter-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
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
  const [currency, setCurrency] = useState('CNY')
  const currenciesReady = [platformQuery, externalQuery, costsQuery].every(
    (query) => query.isSuccess && query.fetchStatus === 'idle'
  )
  const availableCurrencies = useMemo(() => {
    const currencies = new Set([
      ...totals.map((item) => item.currency),
      ...(costItems ?? []).map((item) => item.currency),
    ])
    if (currencies.size === 0) {
      // Keep the default available for entering the first cost in an empty month.
      currencies.add('CNY').add(currency)
    } else if (!currenciesReady) {
      // Cached monthly costs alone cannot rule out a currency in the new range.
      currencies.add(currency)
    }
    return [...currencies].sort()
  }, [costItems, totals, currenciesReady, currency])
  useEffect(() => {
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
  const showGuardianReceipts = business && currency === 'CNY'
  const summary = [
    {
      label: t('Total revenue'),
      amount: selected.totalAmountMinor,
      loading,
      detail: t('{{count}} revenue entries', {
        count: formatNumber(totalEntries, locale),
      }),
    },
    {
      label: t('Total cost'),
      amount: profit.costAmountMinor,
      loading: costsQuery.isLoading,
      detail: `${monthKey} · ${t('{{count}} recorded cost items', {
        count: formatNumber(costRecords.length, locale),
      })}`,
    },
    {
      label: t('Net income'),
      amount: profit.netAmountMinor,
      loading: loading || costsQuery.isLoading,
      description: t('Total revenue minus total cost'),
      detail: `${t('Profit margin')} ${
        profit.marginPercent === null
          ? '-'
          : formatPercent(profit.marginPercent)
      }`,
      color: netIsNegative ? 'text-destructive' : 'text-success',
    },
  ]
  const platformDetails = hasPlatformBreakdown
    ? [
        {
          label: t('Recharge and subscription revenue'),
          amount: rechargeSource?.amount_minor ?? '0',
          count: rechargeSource?.count ?? 0,
          share: rechargeShare,
          color: 'bg-chart-1',
        },
        {
          label: t('Guardian revenue'),
          amount: guardianSource?.amount_minor ?? '0',
          count: guardianSource?.count ?? 0,
          share: guardianShare,
          color: 'bg-chart-3',
        },
      ]
    : []
  const compositionSegments = [
    ...(hasPlatformBreakdown
      ? platformDetails
      : [
          {
            label: t('Platform revenue'),
            share: platformShare,
            color: 'bg-chart-1',
          },
        ]),
    { label: t('External revenue'), share: externalShare, color: 'bg-chart-5' },
  ]

  return (
    <>
      <div className='flex min-w-0 flex-wrap items-center justify-between gap-2 @5xl/content:gap-4'>
        <div className='flex min-w-0 flex-1 items-center gap-2'>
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
          <SelectTrigger size='sm' className='w-20' aria-label={t('Currency')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {availableCurrencies.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className='@container/revenue col-span-full flex min-w-0 flex-col gap-4'>
        {platformQuery.isError ||
        externalQuery.isError ||
        costsQuery.isError ? (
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
          aria-label={t('Revenue overview')}
          className='bg-card grid min-w-0 grid-cols-2 rounded-xl border @2xl/revenue:grid-cols-3'
        >
          {summary.map((item) => (
            <div
              key={item.label}
              className='flex min-w-0 flex-col gap-1.5 px-4 py-3.5 first:col-span-2 first:border-b last:border-s @2xl/revenue:px-5 @2xl/revenue:py-4 @2xl/revenue:first:col-span-1 @2xl/revenue:first:border-e @2xl/revenue:first:border-b-0'
            >
              <h3
                className='text-muted-foreground text-sm font-medium'
                title={item.description}
              >
                {item.label}
              </h3>
              {item.loading ? (
                <Skeleton className='h-7 w-32 max-w-full' />
              ) : (
                <p
                  className={cn(
                    'text-lg font-semibold tracking-tight wrap-anywhere tabular-nums @sm/revenue:text-xl @3xl/revenue:text-2xl',
                    item.color
                  )}
                >
                  {formatMinorCurrency(item.amount, currency)}
                </p>
              )}
              <p className='text-muted-foreground text-xs tabular-nums'>
                {item.description && (
                  <span className='sr-only'>{item.description}. </span>
                )}
                {item.detail}
              </p>
            </div>
          ))}
        </section>

        <RevenueVisualization
          currency={currency}
          platform={platform}
          external={external}
          loading={loading}
        />

        <div
          className={cn(
            'grid min-w-0 grid-cols-1 gap-4',
            showGuardianReceipts && '@4xl/revenue:grid-cols-2'
          )}
        >
          <Card className='@container/sources min-w-0'>
            <CardHeader className='flex flex-wrap items-center justify-between gap-2'>
              <h3 className='text-base font-semibold'>
                {t('Revenue structure')}
              </h3>
              <div
                aria-hidden='true'
                className='bg-muted flex h-1.5 w-32 overflow-hidden rounded-full @sm/sources:w-44'
              >
                {compositionSegments.map((segment) =>
                  segment.share > 0 ? (
                    <span
                      key={segment.label}
                      className={segment.color}
                      style={{ width: `${segment.share}%` }}
                    />
                  ) : null
                )}
              </div>
            </CardHeader>
            <CardContent className='flex flex-col gap-4'>
              <div className='flex flex-col gap-2'>
                <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
                  <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                    {!hasPlatformBreakdown && (
                      <span
                        className='bg-chart-1 size-2 rounded-full'
                        aria-hidden='true'
                      />
                    )}
                    <h4 className='font-medium'>{t('Platform revenue')}</h4>
                    <span className='text-muted-foreground text-xs tabular-nums'>
                      {t('{{count}} successful orders', {
                        count: formatNumber(selected.platformCount, locale),
                      })}
                    </span>
                  </div>
                  {loading ? (
                    <Skeleton className='h-5 w-24' />
                  ) : (
                    <div className='flex flex-wrap items-baseline gap-2 tabular-nums @max-md/sources:w-full @max-md/sources:justify-between'>
                      <span className='text-muted-foreground text-xs'>
                        {formatPercent(platformShare)}
                      </span>
                      <p className='font-semibold wrap-anywhere tabular-nums'>
                        {formatMinorCurrency(
                          selected.platformAmountMinor,
                          currency
                        )}
                      </p>
                    </div>
                  )}
                </div>

                {platformDetails.map((item) => (
                  <div
                    key={item.label}
                    className='text-muted-foreground flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs tabular-nums'
                  >
                    <div className='flex flex-wrap items-center gap-1.5'>
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          item.color
                        )}
                        aria-hidden='true'
                      />
                      {item.label}
                      <span>
                        {t('{{count}} successful orders', {
                          count: formatNumber(item.count, locale),
                        })}
                      </span>
                    </div>
                    {platformQuery.isLoading ? (
                      <Skeleton className='h-4 w-20' />
                    ) : (
                      <div className='flex flex-wrap gap-2 @max-md/sources:w-full @max-md/sources:justify-between'>
                        <span>{formatPercent(item.share)}</span>
                        <p className='text-foreground wrap-anywhere tabular-nums'>
                          {formatMinorCurrency(item.amount, currency)}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className='flex flex-col gap-2 border-t pt-3'>
                <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
                  <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                    <span
                      className='bg-chart-5 size-2 rounded-full'
                      aria-hidden='true'
                    />
                    <h4 className='font-medium'>{t('External revenue')}</h4>
                    <span className='text-muted-foreground text-xs tabular-nums'>
                      {t('{{count}} active records', {
                        count: formatNumber(selected.externalCount, locale),
                      })}
                    </span>
                  </div>
                  {loading ? (
                    <Skeleton className='h-5 w-24' />
                  ) : (
                    <div className='flex flex-wrap items-baseline gap-2 tabular-nums @max-md/sources:w-full @max-md/sources:justify-between'>
                      <span className='text-muted-foreground text-xs'>
                        {formatPercent(externalShare)}
                      </span>
                      <p className='font-semibold wrap-anywhere tabular-nums'>
                        {formatMinorCurrency(
                          selected.externalAmountMinor,
                          currency
                        )}
                      </p>
                    </div>
                  )}
                </div>
                {externalSources.length > 0 ? (
                  <dl className='flex flex-wrap gap-x-5 gap-y-2 text-xs'>
                    {externalSources.slice(0, 4).map((item) => (
                      <div
                        key={`${item.source}-${item.source_label}`}
                        className='flex min-w-0 flex-wrap items-baseline gap-1.5'
                      >
                        <dt className='text-muted-foreground wrap-anywhere'>
                          {formatExternalSourceLabel(item, t)}
                        </dt>
                        <dd className='wrap-anywhere tabular-nums'>
                          {formatMinorCurrency(item.amount_minor, currency)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className='text-muted-foreground text-xs'>
                    {t('External revenue only affects reports.')}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
          {showGuardianReceipts && (
            <Card className='@container/receipts min-w-0'>
              <CardHeader className='flex flex-wrap items-baseline justify-between gap-2'>
                <h3 className='text-base font-semibold'>
                  {t('Guardian gross receipts')}
                </h3>
                <strong className='wrap-anywhere tabular-nums'>
                  {formatMinorCurrency(business.gross, currency)}
                </strong>
              </CardHeader>
              <CardContent className='flex flex-col gap-3'>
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
                    className='grid grid-cols-1 gap-x-6 gap-y-2 @sm/receipts:grid-cols-2'
                  >
                    {group.map(([label, value]) => (
                      <div
                        key={label}
                        className='flex flex-wrap justify-between gap-1'
                      >
                        <dt className='text-muted-foreground'>{label}</dt>
                        <dd className='wrap-anywhere tabular-nums'>
                          {formatMinorCurrency(value, currency)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ))}
                <p className='text-muted-foreground border-t pt-3 text-xs tabular-nums'>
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
              </CardContent>
            </Card>
          )}
        </div>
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
    </>
  )
}
