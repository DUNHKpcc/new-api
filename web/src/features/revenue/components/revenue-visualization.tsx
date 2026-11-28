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
import { AreaChart, BarChart3, GitFork } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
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
  RevenueChartView,
} from '../types'

type RevenueVisualizationProps = {
  currency: string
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
  const [view, setView] = useState<RevenueChartView>('bar')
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
  const hasData = view === 'flow' ? hasFlowData : hasTrendData
  const chartSpec = view === 'flow' ? flowSpec : trendSpecs[view]

  let chartContent: ReactNode = null
  if (!hasData) {
    chartContent = (
      <EmptyState
        title={t('No revenue data')}
        description={t(
          'Revenue data for the selected time range will appear here.'
        )}
        className='h-full min-h-0'
      />
    )
  } else if (themeReady) {
    chartContent = (
      <VChart
        key={`${view}-${metric}-${props.currency}-${resolvedTheme}`}
        spec={{
          ...chartSpec,
          theme: resolvedTheme === 'dark' ? 'dark' : 'light',
          background: 'transparent',
        }}
        option={VCHART_OPTION}
      />
    )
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
    <Card className='gap-0 overflow-hidden py-0'>
      <CardHeader className='grid-cols-1 items-start gap-3 border-b py-4 sm:grid-cols-[1fr_auto] sm:items-center'>
        <div className='space-y-0.5'>
          <CardTitle>{t('Revenue analysis')}</CardTitle>
          <CardDescription>
            {t('Daily trend and channel distribution for the selected period')}
          </CardDescription>
        </div>
        <div className='flex w-full flex-wrap justify-end gap-2 sm:w-auto'>
          <div
            className='border-border/60 bg-muted/30 flex gap-0.5 rounded-md border p-1'
            data-revenue-metric-toggle='true'
          >
            <Button
              size='sm'
              variant={metric === 'amount' ? 'secondary' : 'ghost'}
              onClick={() => setMetric('amount')}
              aria-pressed={metric === 'amount'}
            >
              {t('Amount')}
            </Button>
            <Button
              size='sm'
              variant={metric === 'count' ? 'secondary' : 'ghost'}
              onClick={() => setMetric('count')}
              aria-pressed={metric === 'count'}
            >
              {t('Orders')}
            </Button>
          </div>
          <div
            className='border-border/60 bg-muted/30 flex gap-0.5 rounded-md border p-1'
            data-revenue-view-toggle='true'
          >
            <Button
              size='sm'
              variant={view === 'bar' ? 'secondary' : 'ghost'}
              onClick={() => setView('bar')}
              aria-pressed={view === 'bar'}
              title={t('Bar Chart')}
              aria-label={t('Bar Chart')}
            >
              <BarChart3 className='size-4' />
              <span className='hidden sm:inline'>{t('Bar Chart')}</span>
            </Button>
            <Button
              size='sm'
              variant={view === 'area' ? 'secondary' : 'ghost'}
              onClick={() => setView('area')}
              aria-pressed={view === 'area'}
              title={t('Area Chart')}
              aria-label={t('Area Chart')}
            >
              <AreaChart className='size-4' />
              <span className='hidden sm:inline'>{t('Area Chart')}</span>
            </Button>
            <Button
              size='sm'
              variant={view === 'flow' ? 'secondary' : 'ghost'}
              onClick={() => setView('flow')}
              aria-pressed={view === 'flow'}
              title={t('Flow chart')}
              aria-label={t('Flow chart')}
            >
              <GitFork className='size-4' />
              <span className='hidden sm:inline'>{t('Flow chart')}</span>
            </Button>
          </div>
        </div>
      </CardHeader>

      {hasTrendData ? (
        <div
          data-revenue-insights='true'
          className='bg-muted/20 grid divide-y border-b sm:grid-cols-3 sm:divide-x sm:divide-y-0'
        >
          <div className='px-4 py-2.5 sm:px-5'>
            <p className='text-muted-foreground text-xs'>
              {t('Daily average')}
            </p>
            <p className='mt-0.5 text-sm font-semibold wrap-anywhere tabular-nums'>
              {dailyAverageDisplay}
            </p>
          </div>
          <div className='px-4 py-2.5 sm:px-5'>
            <p className='text-muted-foreground text-xs'>{t('Peak day')}</p>
            <p className='mt-0.5 text-sm font-semibold wrap-anywhere tabular-nums'>
              {peakDayDisplay}
            </p>
          </div>
          <div className='px-4 py-2.5 sm:px-5'>
            <p className='text-muted-foreground text-xs'>{t('Active days')}</p>
            <p className='mt-0.5 text-sm font-semibold tabular-nums'>
              {formatNumber(timelineSummary.activeDays, locale)} /{' '}
              {formatNumber(timelineSummary.totalDays, locale)}
            </p>
          </div>
        </div>
      ) : null}

      <CardContent className='p-4 sm:p-5'>
        {view === 'flow' ? (
          <div className='h-[340px] sm:h-[420px]'>{chartContent}</div>
        ) : (
          <div className='grid gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]'>
            <div className='h-[300px] sm:h-[360px]'>{chartContent}</div>

            <div
              data-revenue-channel-breakdown='true'
              className='border-border/70 flex flex-col gap-3 border-t pt-4 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-5'
            >
              <div className='flex items-center justify-between gap-2'>
                <h4 className='text-sm font-semibold'>
                  {t('Channel breakdown')}
                </h4>
                <span className='text-muted-foreground text-xs tabular-nums'>
                  {t('{{count}} channels', {
                    count: formatNumber(channelBreakdown.length, locale),
                  })}
                </span>
              </div>

              {channelBreakdown.length === 0 ? (
                <p className='text-muted-foreground py-8 text-center text-xs'>
                  {t('No channel data for the selected range')}
                </p>
              ) : (
                <div className='space-y-3'>
                  {channelBreakdown.map((item) => (
                    <div key={item.id} className='space-y-1.5'>
                      <div className='flex items-start justify-between gap-2 text-xs'>
                        <div className='flex min-w-0 items-center gap-1.5'>
                          <span
                            className='size-2 shrink-0 rounded-full'
                            style={{ backgroundColor: item.color }}
                            aria-hidden='true'
                          />
                          <span className='truncate font-medium'>
                            {item.label}
                          </span>
                          <Badge
                            variant='outline'
                            className='h-4 px-1 text-[10px]'
                          >
                            {item.group === 'platform'
                              ? t('Platform')
                              : t('External')}
                          </Badge>
                        </div>
                        <div className='shrink-0 text-right tabular-nums'>
                          <span className='font-semibold'>
                            {metric === 'count'
                              ? formatNumber(item.count, locale)
                              : formatMinorCurrency(
                                  item.amountMinor,
                                  props.currency
                                )}
                          </span>
                        </div>
                      </div>
                      <Progress value={item.share} className='gap-0' />
                      <div className='text-muted-foreground flex items-center justify-between text-[11px] tabular-nums'>
                        <span>
                          {metric === 'count'
                            ? formatMinorCurrency(
                                item.amountMinor,
                                props.currency
                              )
                            : t('{{count}} orders', {
                                count: formatNumber(item.count, locale),
                              })}
                        </span>
                        <span>{formatPercent(item.share)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
