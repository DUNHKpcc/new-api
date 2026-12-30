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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, FilePlus2, History, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import {
  DataTablePagination,
  StaticDataTable,
  TruncatedCell,
  useDataTable,
} from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import {
  OrderFilterBar,
  type OrderSelectFilterConfig,
  type OrderToggleFilterConfig,
} from '@/components/order-filter-bar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TitledCard } from '@/components/ui/titled-card'
import { toIntlLocale } from '@/i18n/languages'
import { formatTimestampToDate } from '@/lib/format'

import { listAdminGuardianOrders } from '../../api'
import { GUARDIAN_QUERY_KEYS } from '../../constants'
import { useGuardianLabels } from '../../hooks/use-guardian-labels'
import { collectionLabel } from '../../lib/offsite'
import { formatCny } from '../../lib/price'
import type { AdminGuardianOrder, GuardianOrderStatus } from '../../types'
import { DiscoveryLabel } from '../discovery-options'
import { OrderStatusBadge } from '../order-status-badge'
import { OffsiteBatchDialog } from './offsite-batch-dialog'
import { OffsiteOrderDialog } from './offsite-order-dialog'
import { GuardianOrderDialog } from './order-dialog'

const EMPTY_ORDERS: AdminGuardianOrder[] = []
const ALL_VALUE = 'all'

export function GuardianOrdersPanel() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const labels = useGuardianLabels()
  const queryClient = useQueryClient()
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 })
  const [status, setStatus] = useState<GuardianOrderStatus | ''>('')
  const [registration, setRegistration] = useState<
    'menu' | 'new' | 'history' | null
  >(null)
  const [channel, setChannel] = useState('')
  const [orderKind, setOrderKind] = useState('')
  const [discovery, setDiscovery] = useState('')
  const [anomaliesOnly, setAnomaliesOnly] = useState(false)
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [managing, setManaging] = useState<AdminGuardianOrder | null>(null)
  const orders = useQuery({
    queryKey: [
      ...GUARDIAN_QUERY_KEYS.adminOrders,
      pagination,
      status,
      orderKind,
      channel,
      keyword,
      anomaliesOnly,
      discovery,
    ],
    queryFn: () =>
      listAdminGuardianOrders({
        p: pagination.pageIndex + 1,
        page_size: pagination.pageSize,
        status,
        order_kind: orderKind,
        payment_source: channel,
        keyword,
        payment_anomaly: anomaliesOnly,
        discovery_channel: discovery,
      }),
  })
  const { table } = useDataTable({
    data: orders.data?.items ?? EMPTY_ORDERS,
    columns: [],
    totalCount: orders.data?.total ?? 0,
    manualPagination: true,
    columnFilters: [],
    pagination,
    onPaginationChange: setPagination,
    columnVisibilityStorageKey: false,
    columnSizingStorageKey: false,
  })
  const resetPage = () => setPagination((value) => ({ ...value, pageIndex: 0 }))

  const hasActiveFilters = Boolean(
    status || channel || orderKind || discovery || anomaliesOnly || keyword
  )

  const handleResetFilters = () => {
    setStatus('')
    setOrderKind('')
    setChannel('')
    setDiscovery('')
    setAnomaliesOnly(false)
    setKeywordInput('')
    setKeyword('')
    resetPage()
  }

  const selectFilters = useMemo<OrderSelectFilterConfig[]>(
    () => [
      {
        id: 'order_kind',
        ariaLabel: t('Order type'),
        value: orderKind || ALL_VALUE,
        triggerClassName: 'w-36',
        options: [
          { value: ALL_VALUE, label: t('All types') },
          { value: 'new', label: t('New purchase') },
          { value: 'renewal', label: t('Renewal') },
        ],
        onChange: (value) => {
          setOrderKind(value === ALL_VALUE ? '' : value)
          resetPage()
        },
      },
      {
        id: 'status',
        ariaLabel: t('Status'),
        value: status || ALL_VALUE,
        triggerClassName: 'w-40',
        options: [
          { value: ALL_VALUE, label: t('All statuses') },
          ...Object.entries(labels.status).map(([value, label]) => ({
            value,
            label,
          })),
        ],
        onChange: (value) => {
          setStatus(value === ALL_VALUE ? '' : (value as GuardianOrderStatus))
          resetPage()
        },
      },
      {
        id: 'payment_source',
        ariaLabel: t('Payment channel'),
        value: channel || ALL_VALUE,
        triggerClassName: 'w-40',
        options: [
          { value: ALL_VALUE, label: t('All payment channels') },
          { value: 'platform', label: t('Platform payment') },
          { value: 'external', label: t('Offsite payment') },
          ...['wechat', 'alipay', 'xianyu', 'other'].map((value) => ({
            value,
            label: collectionLabel(`external_${value}`, t),
          })),
        ],
        onChange: (value) => {
          setChannel(value === ALL_VALUE ? '' : value)
          resetPage()
        },
      },
      {
        id: 'discovery',
        ariaLabel: t('How did you hear about us?'),
        value: discovery || ALL_VALUE,
        triggerClassName: 'w-40',
        options: [
          { value: ALL_VALUE, label: t('All sources') },
          { value: 'unrecorded', label: t('Not recorded') },
          ...labels.discoveryOptions,
        ],
        onChange: (value) => {
          setDiscovery(value === ALL_VALUE ? '' : value)
          resetPage()
        },
      },
    ],
    [
      channel,
      discovery,
      labels.discoveryOptions,
      labels.status,
      orderKind,
      status,
      t,
    ]
  )

  const toggleFilters = useMemo<OrderToggleFilterConfig[]>(
    () => [
      {
        id: 'payment_anomaly',
        label: t('Payment anomalies'),
        pressed: anomaliesOnly,
        onToggle: () => {
          setAnomaliesOnly((previous) => !previous)
          resetPage()
        },
      },
    ],
    [anomaliesOnly, t]
  )

  const registrationOptions = [
    {
      mode: 'new',
      icon: FilePlus2,
      title: t('Record new order'),
      description: t('Record or link a payment. Email on delivery.'),
    },
    {
      mode: 'history',
      icon: History,
      title: t('Historical orders'),
      description: t('Link an existing payment. No delivery email.'),
    },
  ] as const

  return (
    <TitledCard
      title={t('Service orders')}
      description={t(
        'Manage online and offsite payments, scheduling and delivery.'
      )}
      action={
        <DropdownMenu
          modal={false}
          open={registration === 'menu'}
          onOpenChange={(open) => {
            if (open) {
              setRegistration('menu')
            } else {
              setRegistration((current) =>
                current === 'menu' ? null : current
              )
            }
          }}
        >
          <DropdownMenuTrigger render={<Button type='button' size='sm' />}>
            {t('Record offsite order')}
            <ChevronDown
              aria-hidden='true'
              data-icon='inline-end'
              className='transition-transform group-aria-expanded/button:rotate-180'
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align='end'
            className='w-64 max-w-[calc(100vw-2rem)]'
          >
            <DropdownMenuGroup>
              {registrationOptions.map(
                ({ mode, icon: Icon, title, description }) => (
                  <DropdownMenuItem
                    key={mode}
                    className='items-start gap-2.5 px-2.5 py-2'
                    onClick={() => setRegistration(mode)}
                  >
                    <Icon aria-hidden='true' className='mt-0.5' />
                    <span className='grid min-w-0 gap-0.5'>
                      <span className='font-medium'>{title}</span>
                      <span className='text-muted-foreground text-xs'>
                        {description}
                      </span>
                    </span>
                  </DropdownMenuItem>
                )
              )}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      }
      disableHoverEffect
    >
      <OrderFilterBar
        embedded
        className='mb-4'
        containerProps={
          { 'data-guardian-orders-filters': 'true' } as Record<string, string>
        }
        searchValue={keywordInput}
        onSearchValueChange={setKeywordInput}
        onSearchSubmit={(trimmedKeyword) => {
          setKeyword(trimmedKeyword)
          resetPage()
        }}
        onSearchClear={() => {
          if (keyword) {
            setKeyword('')
            resetPage()
          }
        }}
        searchPlaceholder={t('Order number, username or contact')}
        searchAriaLabel={t('Search orders')}
        selectFilters={selectFilters}
        toggleFilters={toggleFilters}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
      />

      <div className='space-y-3' aria-busy={orders.isFetching}>
        {orders.isPending && <LoadingState />}
        {orders.isError && (
          <ErrorState
            title={t('Failed to load orders')}
            onRetry={() => void orders.refetch()}
          />
        )}
        {orders.isSuccess && orders.data.items.length === 0 && (
          <EmptyState
            title={t('No orders found')}
            description={
              hasActiveFilters
                ? t('Try adjusting your search keyword or detail filters.')
                : undefined
            }
            action={
              hasActiveFilters ? (
                <Button
                  variant='outline'
                  size='sm'
                  onClick={handleResetFilters}
                >
                  <RotateCcw className='size-3.5' />
                  {t('Reset filters')}
                </Button>
              ) : undefined
            }
            className='min-h-40'
          />
        )}
        {orders.isSuccess && orders.data.items.length > 0 && (
          <StaticDataTable tableClassName='min-w-[960px]'>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Order number')}</TableHead>
                <TableHead>{t('Payment channel')}</TableHead>
                <TableHead>{t('Discovery channel')}</TableHead>
                <TableHead>{t('User')}</TableHead>
                <TableHead>{t('Service')}</TableHead>
                <TableHead>{t('Amount')}</TableHead>
                <TableHead>{t('Status')}</TableHead>
                <TableHead>{t('Ordered at')}</TableHead>
                <TableHead>{t('Actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.data.items.map((order) => (
                <TableRow key={order.id}>
                  <TableCell>
                    <div className='flex items-center gap-1'>
                      <span
                        className='max-w-44 truncate font-mono text-xs'
                        title={order.trade_no}
                      >
                        {order.trade_no}
                      </span>
                      <CopyButton
                        value={order.trade_no}
                        size='icon'
                        className='text-muted-foreground size-6'
                        iconClassName='size-3'
                        aria-label={t('Copy order number')}
                      />
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        order.payment_source === 'external'
                          ? 'secondary'
                          : 'outline'
                      }
                    >
                      {order.payment_source === 'external'
                        ? collectionLabel(order.payment_method, t)
                        : t('Platform payment')}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <DiscoveryLabel value={order.discovery_channel} />
                  </TableCell>
                  <TableCell>
                    <div>{order.username}</div>
                    <div className='text-muted-foreground text-xs'>
                      {labels.contactType[order.contact_type] ??
                        order.contact_type}{' '}
                      · {order.contact}
                    </div>
                  </TableCell>
                  <TableCell className='w-44 max-w-44'>
                    <div className='flex items-center gap-1'>
                      <TruncatedCell tabIndex={0} className='max-w-36'>
                        {order.service_title}
                      </TruncatedCell>
                      {order.order_kind === 'renewal' && (
                        <Badge
                          variant='secondary'
                          className='shrink-0 px-1.5 py-0 text-[10px]'
                        >
                          {t('Renewal')}
                        </Badge>
                      )}
                    </div>
                    {order.renewal_items && order.renewal_items.length > 0 && (
                      <div className='mt-0.5 space-y-0.5'>
                        {order.renewal_items.map((item) => (
                          <TruncatedCell
                            key={item.id}
                            className='max-w-40 text-xs text-[var(--g-accent)]'
                          >
                            {item.item_label} ·{' '}
                            {labels.billingPeriod[item.billing_period]}
                          </TruncatedCell>
                        ))}
                      </div>
                    )}
                    {order.ip_option_name && (
                      <TruncatedCell
                        className='max-w-40 text-xs text-[var(--g-accent)]'
                        tooltipContent={
                          <>
                            <div>
                              {t('IP add-ons')} · {order.ip_option_name} ·{' '}
                              {order.ip_billing_period
                                ? `${labels.billingPeriod[order.ip_billing_period]} · `
                                : ''}
                              {formatCny(
                                order.ip_option_price_cents ?? 0,
                                locale
                              )}
                            </div>
                            {order.ip_option_description ? (
                              <div className='mt-1 whitespace-pre-wrap'>
                                {order.ip_option_description}
                              </div>
                            ) : null}
                          </>
                        }
                      >
                        {t('IP add-ons')} · {order.ip_option_name} ·{' '}
                        {order.ip_billing_period
                          ? `${labels.billingPeriod[order.ip_billing_period]} · `
                          : ''}
                        {formatCny(order.ip_option_price_cents ?? 0, locale)}
                      </TruncatedCell>
                    )}
                    {(order.claude_max_price_cents ?? 0) > 0 && (
                      <TruncatedCell className='max-w-40 text-xs text-[var(--g-accent)]'>
                        {t('Claude MAX subscription')} ·{' '}
                        {formatCny(order.claude_max_price_cents ?? 0, locale)}
                      </TruncatedCell>
                    )}
                    {(order.claude_pro_price_cents ?? 0) > 0 && (
                      <TruncatedCell className='max-w-40 text-xs text-[var(--g-accent)]'>
                        {t('Claude Pro subscription')} ·{' '}
                        {formatCny(order.claude_pro_price_cents ?? 0, locale)}
                      </TruncatedCell>
                    )}
                    {(order.claude_ultra_price_cents ?? 0) > 0 && (
                      <TruncatedCell className='max-w-40 text-xs text-[var(--g-accent)]'>
                        {t('Claude Ultra subscription')} ·{' '}
                        {formatCny(order.claude_ultra_price_cents ?? 0, locale)}
                      </TruncatedCell>
                    )}
                    {order.billing_period && (
                      <span className='text-muted-foreground block truncate text-xs'>
                        {labels.billingPeriod[order.billing_period]}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{formatCny(order.amount_cents, locale)}</TableCell>
                  <TableCell>
                    <OrderStatusBadge status={order.status} order={order} />
                    {order.payment_anomaly && (
                      <p className='text-destructive mt-1 text-xs'>
                        {t('Payment anomalies')}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className='text-xs'>
                    {formatTimestampToDate(order.created_at)}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant='outline'
                      size='sm'
                      onClick={() => setManaging(order)}
                    >
                      {t('Manage')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </StaticDataTable>
        )}
        {orders.isSuccess && <DataTablePagination table={table} compact />}
      </div>

      {registration === 'history' && (
        <OffsiteBatchDialog onClose={() => setRegistration(null)} />
      )}
      {registration === 'new' && (
        <OffsiteOrderDialog onClose={() => setRegistration(null)} />
      )}
      {managing && (
        <GuardianOrderDialog
          order={managing}
          onClose={() => setManaging(null)}
          onSaved={() => {
            void queryClient.invalidateQueries({
              queryKey: GUARDIAN_QUERY_KEYS.adminOrders,
            })
            void queryClient.invalidateQueries({
              queryKey: GUARDIAN_QUERY_KEYS.adminCustomerServices,
            })
          }}
        />
      )}
    </TitledCard>
  )
}
