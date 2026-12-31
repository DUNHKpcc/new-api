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
import { VChart } from '@visactor/react-vchart'
import { AreaChart, BarChart3 } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { getDashboardChartColors } from '@/features/dashboard/lib/charts'
import { buildFlowSankeySpec } from '@/features/dashboard/lib/flow'
import { toIntlLocale } from '@/i18n/languages'
import { formatMinorCurrency, formatNumber, formatPercent } from '@/lib/format'
import { useChartTheme } from '@/lib/use-chart-theme'
import { VCHART_OPTION } from '@/lib/vchart'

import {
  buildRevenueChannelBreakdown,
  buildRevenueFlowGraph,
  buildRevenueTimeline,
  summarizeRevenueTimeline,
} from '../lib/analytics'
import { getPlatformPaymentMethodLabel } from '../lib/platform-orders'
import type {
  ExternalRevenueSourceTotal,
  ExternalRevenueSummary,
  PlatformRevenueSummary,
  RevenueChartMetric,
  RevenueTrendView,
} from '../types'

type RevenueVisualizationProps = {
  currency: string
  loading?: boolean
  platform: PlatformRevenueSummary | undefined
  external: ExternalRevenueSummary | undefined
}

function formatExternalSource(
  item: ExternalRevenueSourceTotal,
  translate: (key: string) => string
): string {
  if (item.source === 'other') return item.source_label || translate('Other')
  const labels: Record<
    Exclude<ExternalRevenueSourceTotal['source'], 'other'>,
    string
  > = {
    xianyu: 'Xianyu',
    wechat: 'WeChat',
    alipay: 'Alipay',
  }
  return translate(labels[item.source])
}

function formatTrendValue(
  datum: Record<string, unknown>,
  metric: RevenueChartMetric,
  currency: string,
  locale: string | undefined,
  ordersLabel: string
): string {
  const count = Number(datum.count) || 0
  const amountMinor =
    typeof datum.amountMinor === 'string' ? datum.amountMinor : '0'
  const formattedAmount = formatMinorCurrency(amountMinor, currency)
  const formattedCount = formatNumber(count, locale)
  if (metric === 'count') {
    return `${formattedCount} (${formattedAmount})`
  }
  return `${formattedAmount} · ${formattedCount} ${ordersLabel}`
}

function formatTrendAxisValue(
  value: number | string,
  metric: RevenueChartMetric,
  currency: string,
  locale: string | undefined
): string {
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue)) return '--'
  if (metric === 'count') return formatNumber(numericValue, locale)
  return formatMinorCurrency(String(Math.round(numericValue * 100)), currency)
}

export function RevenueVisualization(props: RevenueVisualizationProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const analysisId = useId()
  const trendId = useId()
  const flowId = useId()
  const [view, setView] = useState<RevenueTrendView>('bar')
  const [metric, setMetric] = useState<RevenueChartMetric>('amount')
  const { resolvedTheme, themeReady } = useChartTheme()

  const channelFormatters = useMemo(
    () => ({
      formatPaymentMethod: (method: string) =>
        getPlatformPaymentMethodLabel(method, t),
      formatExternalSource: (item: ExternalRevenueSourceTotal) =>
        formatExternalSource(item, t),
    }),
    [t]
  )

  const flow = useMemo(
    () =>
      buildRevenueFlowGraph(
        props.platform,
        props.external,
        props.currency,
        { platform: t('Platform orders'), external: t('External revenue') },
        metric,
        channelFormatters
      ),
    [
      channelFormatters,
      metric,
      props.currency,
      props.external,
      props.platform,
      t,
    ]
  )

  const flowSpec = useMemo(
    () =>
      buildFlowSankeySpec(
        flow,
        t('Revenue flow'),
        metric === 'count'
          ? (value) => formatNumber(value, locale)
          : (value) =>
              formatMinorCurrency(Math.round(value).toString(), props.currency),
        {
          quota: metric === 'count' ? t('Orders') : t('Revenue'),
          tokens: t('Orders'),
          requests: t('Orders'),
          share: t('Share'),
        },
        {
          tokens: false,
          requests: metric === 'amount',
        }
      ),
    [flow, locale, metric, props.currency, t]
  )

  const rawTimeline = useMemo(
    () =>
      buildRevenueTimeline(
        props.platform,
        props.external,
        props.currency,
        metric
      ),
    [metric, props.currency, props.external, props.platform]
  )

  const timelineSummary = useMemo(
    () => summarizeRevenueTimeline(rawTimeline, metric),
    [metric, rawTimeline]
  )

  const channelBreakdown = useMemo(
    () =>
      buildRevenueChannelBreakdown(
        props.platform,
        props.external,
        props.currency,
        metric,
        channelFormatters
      ),
    [channelFormatters, metric, props.currency, props.external, props.platform]
  )

  const trendData = useMemo(() => {
    const sourceLabels = {
      platform: t('Platform orders'),
      external: t('External revenue'),
    }
    return rawTimeline.map((item) => ({
      ...item,
      Time: item.date,
      Source: sourceLabels[item.source],
      Value: item.value,
    }))
  }, [rawTimeline, t])

  const trendSpecs = useMemo(() => {
    const sourceDomain = [t('Platform orders'), t('External revenue')]
    const ordersLabel = t('Orders')
    const totalLabel = t('Daily total')
    const color = {
      type: 'ordinal',
      domain: sourceDomain,
      range: getDashboardChartColors(sourceDomain.length),
    }
    const axes = [
      {
        orient: 'bottom' as const,
        label: { autoRotate: true, autoHide: true, autoLimit: true },
        tick: { visible: false },
      },
      {
        orient: 'left' as const,
        // Keep the currency and minor digits readable when the plot narrows.
        maxWidth: '45%',
        label: {
          formatMethod: (value: number | string) =>
            formatTrendAxisValue(value, metric, props.currency, locale),
        },
        grid: {
          visible: true,
          style: { lineDash: [4, 4] },
        },
      },
    ]
    const tooltip = {
      mark: {
        content: [
          {
            key: (datum: Record<string, unknown>) => String(datum.Source ?? ''),
            value: (datum: Record<string, unknown>) =>
              formatTrendValue(
                datum,
                metric,
                props.currency,
                locale,
                ordersLabel
              ),
          },
        ],
      },
      dimension: {
        title: {
          value: (datum: Record<string, unknown>) => {
            const date = String(datum.Time ?? '')
            const dayTotal = timelineSummary.dailyTotals[date]
            if (!dayTotal) return date
            const formattedDayTotal =
              metric === 'count'
                ? `${formatNumber(dayTotal.count, locale)} ${ordersLabel}`
                : formatMinorCurrency(dayTotal.amountMinor, props.currency)
            return `${date} · ${totalLabel}: ${formattedDayTotal}`
          },
        },
        content: [
          {
            key: (datum: Record<string, unknown>) => String(datum.Source ?? ''),
            value: (datum: Record<string, unknown>) =>
              formatTrendValue(
                datum,
                metric,
                props.currency,
                locale,
                ordersLabel
              ),
          },
        ],
      },
    }
    const showAreaPoints = timelineSummary.totalDays <= 15

    return {
      bar: {
        type: 'bar' as const,
        data: [{ id: 'revenue-bar', values: trendData }],
        xField: 'Time',
        yField: 'Value',
        seriesField: 'Source',
        stack: true,
        legends: {
          visible: true,
          selectMode: 'multiple',
          orient: 'top' as const,
        },
        color,
        axes,
        crosshair: {
          xField: {
            visible: true,
            line: { type: 'rect' as const, style: { fillOpacity: 0.08 } },
          },
        },
        bar: {
          style: { cornerRadius: [3, 3, 0, 0] },
          state: { hover: { fillOpacity: 0.85 } },
        },
        tooltip,
        background: { fill: 'transparent' },
        animation: true,
      },
      area: {
        type: 'area' as const,
        data: [{ id: 'revenue-area', values: trendData }],
        xField: 'Time',
        yField: 'Value',
        seriesField: 'Source',
        stack: false,
        legends: {
          visible: true,
          selectMode: 'multiple',
          orient: 'top' as const,
        },
        color,
        axes,
        crosshair: {
          xField: {
            visible: true,
            line: { style: { lineDash: [4, 4] } },
          },
        },
        area: {
          style: { fillOpacity: 0.16, curveType: 'monotone' },
        },
        line: { style: { lineWidth: 2.5, curveType: 'monotone' } },
        point: {
          visible: showAreaPoints,
          style: { size: 5 },
          state: { hover: { size: 7 } },
        },
        tooltip,
        background: { fill: 'transparent' },
        animation: true,
      },
    }
  }, [
    locale,
    metric,
    props.currency,
    t,
    timelineSummary.dailyTotals,
    timelineSummary.totalDays,
    trendData,
  ])

  const hasTrendData = trendData.some((item) => item.value > 0)
  const hasFlowData = flow.links.some((link) => link.value > 0)
  const chartTheme = resolvedTheme === 'dark' ? 'dark' : 'light'
  const chartKey = [metric, props.currency, chartTheme].join('-')
  const empty = (
    <EmptyState
      title={t('No revenue data')}
      description={t(
        'Revenue data for the selected time range will appear here.'
      )}
      className='min-h-0'
    />
  )

  let trendChart = empty
  let flowChart = empty
  if (props.loading || !themeReady) {
    trendChart = <Skeleton className='size-full' />
    flowChart = <Skeleton className='size-full' />
  } else {
    if (hasTrendData) {
      trendChart = (
        <VChart
          key={`${view}-${chartKey}`}
          spec={{
            ...trendSpecs[view],
            theme: chartTheme,
            background: 'transparent',
          }}
          option={VCHART_OPTION}
        />
      )
    }
    if (hasFlowData) {
      flowChart = (
        <VChart
          key={`flow-${chartKey}`}
          spec={{
            ...flowSpec,
            label: {
              ...flowSpec.label,
              limit: 96,
              style: {
                ...flowSpec.label.style,
                // The canvas has its own color defaults, independent of the page.
                fill: getComputedStyle(document.body).color,
              },
            },
            theme: chartTheme,
            background: 'transparent',
          }}
          option={VCHART_OPTION}
        />
      )
    }
  }

  const dailyAverageDisplay =
    metric === 'count'
      ? formatNumber(timelineSummary.dailyAverageCount, locale)
      : formatMinorCurrency(
          timelineSummary.dailyAverageAmountMinor,
          props.currency
        )

  let peakDayDisplay = '-'
  if (timelineSummary.peakDay) {
    const peakMetric =
      metric === 'count'
        ? `${formatNumber(timelineSummary.peakDay.count, locale)} ${t('Orders')}`
        : formatMinorCurrency(
            timelineSummary.peakDay.amountMinor,
            props.currency
          )
    peakDayDisplay = `${timelineSummary.peakDay.date} · ${peakMetric}`
  }

  return (
    <Card className='@container gap-0 py-0'>
      <CardHeader className='flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-3'>
        <div className='flex flex-wrap items-center gap-3'>
          <h3 className='text-base font-semibold' id={analysisId}>
            {t('Revenue analysis')}
          </h3>
          <ToggleGroup
            size='sm'
            variant='outline'
            className='*:aria-pressed:bg-foreground *:aria-pressed:text-background'
            aria-label={t('Revenue metric')}
            value={[metric]}
            onValueChange={([next]) => {
              if (next === 'amount' || next === 'count') setMetric(next)
            }}
          >
            <ToggleGroupItem value='amount'>{t('Amount')}</ToggleGroupItem>
            <ToggleGroupItem value='count'>{t('Orders')}</ToggleGroupItem>
          </ToggleGroup>
        </div>
        {hasTrendData && !props.loading && (
          <dl className='flex flex-wrap items-center gap-x-5 gap-y-2 text-xs tabular-nums'>
            {[
              [t('Daily average'), dailyAverageDisplay],
              [t('Peak day'), peakDayDisplay],
              [
                t('Active days'),
                `${formatNumber(
                  timelineSummary.activeDays,
                  locale
                )} / ${formatNumber(timelineSummary.totalDays, locale)}`,
              ],
            ].map(([label, value]) => (
              <div
                key={label}
                className='flex flex-wrap items-baseline gap-x-2 gap-y-1'
              >
                <dt className='text-muted-foreground'>{label}</dt>
                <dd className='font-medium wrap-anywhere'>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardHeader>

      {!props.loading && !hasFlowData && !hasTrendData ? (
        empty
      ) : (
        <CardContent
          role='group'
          aria-labelledby={analysisId}
          aria-busy={props.loading}
          className='grid grid-cols-1 divide-y border-t px-0 @3xl:grid-cols-2 @3xl:divide-x @3xl:divide-y-0'
        >
          <figure aria-labelledby={trendId} className='min-w-0 px-4 py-3'>
            <figcaption className='flex min-h-7 items-center justify-between gap-2'>
              <h4 id={trendId} className='font-medium'>
                {t('Daily trend')}
              </h4>
              <ToggleGroup
                size='sm'
                variant='outline'
                className='*:aria-pressed:bg-foreground *:aria-pressed:text-background'
                aria-label={t('Trend chart')}
                value={[view]}
                onValueChange={([next]) => {
                  if (next === 'bar' || next === 'area') setView(next)
                }}
              >
                <ToggleGroupItem
                  value='bar'
                  title={t('Bar Chart')}
                  aria-label={t('Bar Chart')}
                >
                  <BarChart3 aria-hidden='true' />
                </ToggleGroupItem>
                <ToggleGroupItem
                  value='area'
                  title={t('Area Chart')}
                  aria-label={t('Area Chart')}
                >
                  <AreaChart aria-hidden='true' />
                </ToggleGroupItem>
              </ToggleGroup>
            </figcaption>
            <div className='mt-2 grid h-56 min-w-0 grid-cols-1 grid-rows-1 items-center @xl:h-72'>
              {trendChart}
            </div>
          </figure>
          <figure aria-labelledby={flowId} className='min-w-0 px-4 py-3'>
            <figcaption className='flex min-h-7 items-center justify-between gap-2'>
              <h4 id={flowId} className='font-medium'>
                {t('Revenue flow')}
              </h4>
              {!props.loading && (
                <span className='text-muted-foreground text-xs tabular-nums'>
                  {t('{{count}} channels', {
                    count: formatNumber(channelBreakdown.length, locale),
                  })}
                </span>
              )}
            </figcaption>
            <div className='mt-2 grid h-56 min-w-0 grid-cols-1 grid-rows-1 items-center @xl:h-72'>
              {flowChart}
            </div>
          </figure>
        </CardContent>
      )}

      {!props.loading && (hasFlowData || hasTrendData) && (
        <CardContent className='border-t py-4'>
          <h4 className='font-medium'>{t('Channel breakdown')}</h4>
          {channelBreakdown.length === 0 ? (
            <p className='text-muted-foreground mt-2 text-xs'>
              {t('No channel data for the selected range')}
            </p>
          ) : (
            <ul className='mt-3 grid grid-cols-1 gap-x-6 gap-y-4 @md:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4'>
              {channelBreakdown.map((item) => (
                <li
                  key={item.id}
                  className='flex min-w-0 flex-col gap-1.5 text-xs'
                >
                  <div className='flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1'>
                    <div className='flex min-w-0 items-center gap-1.5'>
                      <span className='font-medium wrap-anywhere'>
                        {item.label}
                      </span>
                      <Badge variant='outline' className='h-4 px-1 text-[10px]'>
                        {item.group === 'platform'
                          ? t('Platform')
                          : t('External')}
                      </Badge>
                    </div>
                    <span className='font-semibold wrap-anywhere tabular-nums'>
                      {metric === 'count'
                        ? formatNumber(item.count, locale)
                        : formatMinorCurrency(item.amountMinor, props.currency)}
                    </span>
                  </div>
                  <Progress
                    value={item.share}
                    aria-label={item.label}
                    className='mt-auto gap-0'
                  />
                  <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-x-2 tabular-nums'>
                    <span className='wrap-anywhere'>
                      {metric === 'count'
                        ? formatMinorCurrency(item.amountMinor, props.currency)
                        : t('{{count}} orders', {
                            count: formatNumber(item.count, locale),
                          })}
                    </span>
                    <span>{formatPercent(item.share)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      )}
    </Card>
  )
}
