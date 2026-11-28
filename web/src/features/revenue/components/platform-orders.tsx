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
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  ChevronLeft,
  ChevronRight,
  Info,
  Loader2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { StaticDataTable } from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { StatusBadge } from '@/components/status-badge'
import {
  TimeRangeFilterDialog,
  type TimeRangeFilterValue,
} from '@/components/time-range-filter-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { getSavedChartPreferences } from '@/features/dashboard/lib'
import { getAdminPlans } from '@/features/subscriptions/api'
import { completeOrder, isApiSuccess } from '@/features/wallet/api'
import { formatTimestamp, getStatusConfig } from '@/features/wallet/lib/billing'
import { toIntlLocale } from '@/i18n/languages'
import { formatCurrencyFromUSD } from '@/lib/currency'
import { formatDateStr, formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { getRollingDateRange } from '@/lib/time'

import {
  DEFAULT_PLATFORM_ORDER_FILTERS,
  getOrderUser,
  getPlatformPaymentMethodLabel,
  hasActivePlatformOrderFilters,
  isSubscriptionOrder,
  KNOWN_PLATFORM_PAYMENT_METHODS,
  loadPlatformOrderContext,
  queryPlatformOrders,
  resolveOrderSubscription,
} from '../lib/platform-orders'
import type {
  PlatformOrderFilters,
  PlatformOrderSearchField,
  PlatformOrderStatusFilter,
  PlatformOrderTypeFilter,
} from '../types'

const PAGE_SIZE = 20

function searchPlaceholderKey(field: PlatformOrderSearchField): string {
  if (field === 'trade_no') return 'Search by order number...'
  if (field === 'username') return 'Search by username, display name, or ID...'
  return 'Search by order number or username...'
}

export function PlatformOrders() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [orderFilters, setOrderFilters] = useState<PlatformOrderFilters>(
    DEFAULT_PLATFORM_ORDER_FILTERS
  )
  const chartPreferences = useMemo(() => getSavedChartPreferences(), [])
  const [timeFilters, setTimeFilters] = useState<TimeRangeFilterValue>(() => {
    const { start, end } = getRollingDateRange(
      chartPreferences.defaultTimeRangeDays
    )
    return {
      start_timestamp: start,
      end_timestamp: end,
      time_granularity: chartPreferences.defaultTimeGranularity,
    }
  })
  const [confirmTradeNo, setConfirmTradeNo] = useState<string | null>(null)
  const [completing, setCompleting] = useState(false)

  const range = useMemo(() => {
    const start = timeFilters.start_timestamp ?? new Date()
    const end = timeFilters.end_timestamp ?? new Date()
    return {
      startTime: Math.floor(start.getTime() / 1000),
      endTime: Math.floor(end.getTime() / 1000),
      rangeLabel: `${formatDateStr(start)} ~ ${formatDateStr(end)}`,
    }
  }, [timeFilters.end_timestamp, timeFilters.start_timestamp])

  const plansQuery = useQuery({
    queryKey: ['revenue', 'platform-order-plans'],
    queryFn: async () => {
      const response = await getAdminPlans()
      return response.success && Array.isArray(response.data)
        ? response.data
        : []
    },
    staleTime: 5 * 60 * 1000,
  })

  const query = useQuery({
    queryKey: [
      'revenue',
      'platform-orders',
      page,
      orderFilters.keyword,
      orderFilters.searchField,
      orderFilters.status,
      orderFilters.orderType,
      orderFilters.paymentMethod,
      orderFilters.planId,
      range.startTime,
      range.endTime,
    ],
    queryFn: () =>
      queryPlatformOrders({
        page,
        pageSize: PAGE_SIZE,
        range,
        filters: orderFilters,
      }),
    placeholderData: keepPreviousData,
  })

  const queryItems = query.data?.items
  const records = useMemo(() => queryItems ?? [], [queryItems])
  const preloadedUsers = useMemo(
    () => query.data?.preloadedUsers ?? {},
    [query.data?.preloadedUsers]
  )
  const total = query.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const paymentMethodOptions = useMemo(() => {
    const methods = new Set<string>(KNOWN_PLATFORM_PAYMENT_METHODS)
    for (const method of query.data?.availablePaymentMethods ?? []) {
      methods.add(method)
    }
    for (const record of records) {
      const method = record.payment_method?.trim().toLowerCase()
      if (method) methods.add(method)
    }
    return [...methods]
  }, [query.data?.availablePaymentMethods, records])

  const planOptions = useMemo(() => {
    const plans = plansQuery.data ?? []
    return plans
      .filter((item) => item?.plan && item.plan.id > 0)
      .map((item) => ({
        id: String(item.plan.id),
        title: item.plan.title?.trim() || `#${item.plan.id}`,
      }))
  }, [plansQuery.data])

  const contextUserIds = useMemo(
    () => [...new Set(records.map((record) => record.user_id))].sort(),
    [records]
  )
  const contextSubscriptionUserIds = useMemo(
    () =>
      [
        ...new Set(
          records
            .filter((record) => isSubscriptionOrder(record))
            .map((record) => record.user_id)
        ),
      ].sort(),
    [records]
  )
  const orderContextQuery = useQuery({
    queryKey: [
      'revenue',
      'platform-order-context',
      contextUserIds,
      contextSubscriptionUserIds,
    ],
    queryFn: () => loadPlatformOrderContext(records, preloadedUsers),
    enabled: records.length > 0,
    staleTime: 5 * 60 * 1000,
  })
  const orderContext = orderContextQuery.data

  const updateOrderFilters = (patch: Partial<PlatformOrderFilters>) => {
    setPage(1)
    setOrderFilters((previous) => ({ ...previous, ...patch }))
  }

  const handleResetFilters = () => {
    setPage(1)
    setSearchInput('')
    setOrderFilters(DEFAULT_PLATFORM_ORDER_FILTERS)
  }

  const handleConfirmComplete = async () => {
    const tradeNo = confirmTradeNo
    if (!tradeNo) return

    setCompleting(true)
    try {
      const response = await completeOrder({ trade_no: tradeNo })
      if (isApiSuccess(response)) {
        toast.success(t('Order completed successfully'))
        setConfirmTradeNo(null)
        await query.refetch()
      } else {
        toast.error(response.message || t('Failed to complete order'))
      }
    } catch (error) {
      handleServerError(error)
    } finally {
      setCompleting(false)
    }
  }

  const activeFilters = hasActivePlatformOrderFilters(orderFilters)
  const { rangeLabel } = range

  const searchFieldItems = useMemo(
    () => [
      { value: 'all', label: t('Order / User') },
      { value: 'trade_no', label: t('Order number') },
      { value: 'username', label: t('Username') },
    ],
    [t]
  )
  const statusItems = useMemo(
    () => [
      { value: 'all', label: t('All statuses') },
      { value: 'success', label: t('Success') },
      { value: 'pending', label: t('Pending') },
      { value: 'expired', label: t('Expired') },
      { value: 'failed', label: t('Failed') },
    ],
    [t]
  )
  const orderTypeItems = useMemo(
    () => [
      { value: 'all', label: t('All order types') },
      { value: 'recharge', label: t('Recharge') },
      { value: 'subscription', label: t('Subscription') },
    ],
    [t]
  )
  const paymentMethodItems = useMemo(
    () => [
      { value: 'all', label: t('All payment methods') },
      ...paymentMethodOptions.map((method) => ({
        value: method,
        label: getPlatformPaymentMethodLabel(method, t),
      })),
    ],
    [paymentMethodOptions, t]
  )
  const planItems = useMemo(
    () => [
      { value: 'all', label: t('All plans') },
      ...planOptions.map((plan) => ({ value: plan.id, label: plan.title })),
    ],
    [planOptions, t]
  )

  let tableContent: ReactNode
  if (query.isLoading) {
    tableContent = (
      <div className='bg-card space-y-2 rounded-xl border p-4'>
        {['one', 'two', 'three', 'four', 'five', 'six'].map((key) => (
          <Skeleton key={key} className='h-12 w-full' />
        ))}
      </div>
    )
  } else if (query.isError) {
    tableContent = (
      <div className='bg-card rounded-xl border'>
        <ErrorState
          title={t('Failed to load platform orders')}
          onRetry={() => void query.refetch()}
          className='min-h-56'
        />
      </div>
    )
  } else if (records.length === 0) {
    tableContent = (
      <div className='bg-card rounded-xl border'>
        <EmptyState
          title={t('No billing records found')}
          description={
            activeFilters
              ? t('Try adjusting your search keyword or detail filters.')
              : undefined
          }
          action={
            activeFilters ? (
              <Button variant='outline' size='sm' onClick={handleResetFilters}>
                <RotateCcw className='size-3.5' />
                {t('Reset filters')}
              </Button>
            ) : undefined
          }
          className='min-h-56'
        />
      </div>
    )
  } else {
    tableContent = (
      <StaticDataTable tableClassName='min-w-[920px]'>
        <TableHeader>
          <TableRow>
            <TableHead>{t('Order number')}</TableHead>
            <TableHead>{t('User')}</TableHead>
            <TableHead>{t('Order details')}</TableHead>
            <TableHead>{t('Payment Method')}</TableHead>
            <TableHead>{t('Amount')}</TableHead>
            <TableHead>{t('Payment')}</TableHead>
            <TableHead>{t('Status')}</TableHead>
            <TableHead>{t('Completed at')}</TableHead>
            <TableHead className='text-right'>{t('Actions')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {records.map((record) => {
            const statusConfig = getStatusConfig(record.status)
            const user = getOrderUser(record, orderContext)
            const subscription = resolveOrderSubscription(record, orderContext)
            const username = user?.username?.trim()
            const displayName = user?.display_name?.trim()
            const subscriptionTitle =
              subscription?.title === 'Subscription order'
                ? t('Subscription order')
                : subscription?.title
            const isSub = isSubscriptionOrder(record)
            const methodLabel = getPlatformPaymentMethodLabel(
              record.payment_method,
              t
            )
            const provider = record.payment_provider?.trim()
            const showProvider =
              Boolean(provider) &&
              provider.toLowerCase() !==
                record.payment_method?.trim().toLowerCase()

            return (
              <TableRow key={record.id}>
                <TableCell>
                  <div className='flex items-center gap-1'>
                    <span
                      className='max-w-48 truncate font-mono text-xs'
                      title={record.trade_no}
                    >
                      {record.trade_no}
                    </span>
                    <CopyButton
                      value={record.trade_no}
                      size='icon'
                      className='text-muted-foreground size-6'
                      iconClassName='size-3'
                      aria-label={t('Copy order number')}
                    />
                  </div>
                </TableCell>
                <TableCell>
                  <div className='min-w-32'>
                    <div className='max-w-44 truncate font-medium'>
                      {username || displayName || `#${record.user_id}`}
                    </div>
                    <div className='text-muted-foreground flex items-center gap-1.5 text-xs'>
                      {username && displayName && username !== displayName ? (
                        <span className='max-w-28 truncate'>{displayName}</span>
                      ) : null}
                      <span className='tabular-nums'>#{record.user_id}</span>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className='min-w-32 space-y-1'>
                    <Badge
                      variant={isSub ? 'secondary' : 'outline'}
                      className='h-5 px-1.5 text-[11px]'
                    >
                      {isSub ? t('Subscription') : t('Recharge')}
                    </Badge>
                    {subscriptionTitle ? (
                      <div className='text-xs'>
                        <span className='max-w-48 truncate font-medium'>
                          {subscriptionTitle}
                        </span>
                        {subscription?.planId ? (
                          <span className='text-muted-foreground ml-1 tabular-nums'>
                            #{subscription.planId}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell>
                  <div className='space-y-0.5'>
                    <div className='text-sm'>{methodLabel}</div>
                    {showProvider ? (
                      <div className='text-muted-foreground text-xs'>
                        {provider}
                      </div>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className='font-semibold tabular-nums'>
                  {formatCurrencyFromUSD(record.amount, {
                    digitsLarge: 2,
                    digitsSmall: 2,
                    abbreviate: false,
                  })}
                </TableCell>
                <TableCell className='font-semibold tabular-nums'>
                  {formatNumber(record.money, locale)}
                </TableCell>
                <TableCell>
                  <StatusBadge
                    label={t(statusConfig.label)}
                    variant={statusConfig.variant}
                    showDot
                  />
                </TableCell>
                <TableCell className='text-xs tabular-nums'>
                  <div>
                    {record.complete_time
                      ? formatTimestamp(record.complete_time)
                      : '-'}
                  </div>
                  {!record.complete_time && record.create_time ? (
                    <div className='text-muted-foreground'>
                      {t('Created')}: {formatTimestamp(record.create_time)}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell className='text-right'>
                  {record.status === 'pending' ? (
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      onClick={() => setConfirmTradeNo(record.trade_no)}
                      disabled={completing}
                    >
                      {completing && confirmTradeNo === record.trade_no ? (
                        <Loader2 className='animate-spin' />
                      ) : null}
                      {t('Complete Order')}
                    </Button>
                  ) : (
                    '-'
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </StaticDataTable>
    )
  }

  return (
    <div className='space-y-4'>
      <div
        data-platform-orders-filters='true'
        className='bg-card space-y-3 rounded-xl border p-3.5 sm:p-4'
      >
        <div className='flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between'>
          <form
            className='flex flex-1 flex-wrap items-center gap-2'
            onSubmit={(event) => {
              event.preventDefault()
              updateOrderFilters({ keyword: searchInput.trim() })
            }}
          >
            <Select
              items={searchFieldItems}
              value={orderFilters.searchField}
              onValueChange={(value) => {
                if (!value) return
                updateOrderFilters({
                  searchField: value as PlatformOrderSearchField,
                })
              }}
            >
              <SelectTrigger
                className='w-36 shrink-0'
                aria-label={t('Search field')}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {searchFieldItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className='relative min-w-56 flex-1 sm:max-w-md'>
              <Search className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2' />
              <Input
                className='pr-8 pl-9'
                value={searchInput}
                onChange={(event) => setSearchInput(event.currentTarget.value)}
                placeholder={t(searchPlaceholderKey(orderFilters.searchField))}
                aria-label={t(searchPlaceholderKey(orderFilters.searchField))}
              />
              {searchInput ? (
                <button
                  type='button'
                  className='text-muted-foreground hover:text-foreground absolute top-1/2 right-2.5 -translate-y-1/2'
                  onClick={() => {
                    setSearchInput('')
                    if (orderFilters.keyword) {
                      updateOrderFilters({ keyword: '' })
                    }
                  }}
                  aria-label={t('Clear search')}
                >
                  <X className='size-3.5' />
                </button>
              ) : null}
            </div>

            <Button type='submit' variant='outline' size='sm'>
              {t('Search')}
            </Button>
          </form>

          <div className='flex flex-wrap items-center gap-2'>
            <span className='text-muted-foreground text-xs tabular-nums'>
              {rangeLabel}
            </span>
            <TimeRangeFilterDialog
              currentFilters={timeFilters}
              defaultTimeRangeDays={chartPreferences.defaultTimeRangeDays}
              defaultTimeGranularity={chartPreferences.defaultTimeGranularity}
              onFilterChange={(nextFilters) => {
                setPage(1)
                setTimeFilters(nextFilters)
              }}
              onReset={() => {
                const { start, end } = getRollingDateRange(
                  chartPreferences.defaultTimeRangeDays
                )
                setPage(1)
                setTimeFilters({
                  start_timestamp: start,
                  end_timestamp: end,
                  time_granularity: chartPreferences.defaultTimeGranularity,
                })
              }}
              titleKey='Platform orders'
              descriptionKey='Filter platform orders by time range.'
              showGranularity={false}
            />
          </div>
        </div>

        <div className='border-border/60 flex flex-wrap items-center gap-2 border-t pt-3'>
          <Select
            items={statusItems}
            value={orderFilters.status}
            onValueChange={(value) => {
              if (!value) return
              updateOrderFilters({
                status: value as PlatformOrderStatusFilter,
              })
            }}
          >
            <SelectTrigger className='w-36' aria-label={t('Status')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {statusItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            items={orderTypeItems}
            value={orderFilters.orderType}
            onValueChange={(value) => {
              if (!value) return
              const nextType = value as PlatformOrderTypeFilter
              updateOrderFilters({
                orderType: nextType,
                planId: nextType === 'recharge' ? 'all' : orderFilters.planId,
              })
            }}
          >
            <SelectTrigger className='w-36' aria-label={t('Order type')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {orderTypeItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            items={paymentMethodItems}
            value={orderFilters.paymentMethod}
            onValueChange={(value) => {
              if (!value) return
              updateOrderFilters({ paymentMethod: value })
            }}
          >
            <SelectTrigger className='w-40' aria-label={t('Payment Method')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {paymentMethodItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {planOptions.length > 0 ? (
            <Select
              items={planItems}
              value={orderFilters.planId}
              onValueChange={(value) => {
                if (!value) return
                updateOrderFilters({
                  planId: value,
                  orderType:
                    value !== 'all' ? 'subscription' : orderFilters.orderType,
                })
              }}
            >
              <SelectTrigger
                className='w-44'
                aria-label={t('Subscription plan')}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {planItems.map((plan) => (
                  <SelectItem key={plan.value} value={plan.value}>
                    {plan.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          {activeFilters ? (
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={handleResetFilters}
            >
              <RotateCcw className='size-3.5' />
              {t('Reset filters')}
            </Button>
          ) : null}
        </div>
      </div>

      {query.data?.truncated ? (
        <Alert>
          <Info className='size-4' />
          <AlertDescription>
            {t(
              'Detail filters scanned the latest {{scanned}} of {{total}} orders in this range. Narrow the time range for complete results.',
              {
                scanned: formatNumber(query.data.scannedCount, locale),
                total: formatNumber(query.data.totalInRange, locale),
              }
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      <div aria-busy={query.isFetching}>{tableContent}</div>

      <div className='flex items-center justify-between gap-3'>
        <p className='text-muted-foreground text-xs tabular-nums'>
          {t('{{count}} orders', { count: formatNumber(total, locale) })}
        </p>
        <div className='flex items-center gap-2'>
          <Button
            size='icon-sm'
            variant='outline'
            disabled={page <= 1}
            onClick={() => setPage((value) => value - 1)}
            aria-label={t('Previous page')}
          >
            <ChevronLeft />
          </Button>
          <span className='text-muted-foreground min-w-16 text-center text-xs tabular-nums'>
            {page} / {totalPages}
          </span>
          <Button
            size='icon-sm'
            variant='outline'
            disabled={page >= totalPages}
            onClick={() => setPage((value) => value + 1)}
            aria-label={t('Next page')}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmTradeNo)}
        onOpenChange={(open) => !open && setConfirmTradeNo(null)}
        title={t('Complete Order')}
        desc={t(
          'Are you sure you want to manually complete this order? The user will be credited with the corresponding quota.'
        )}
        confirmText={completing ? t('Processing...') : t('Confirm')}
        handleConfirm={() => void handleConfirmComplete()}
        isLoading={completing}
      />
    </div>
  )
}
