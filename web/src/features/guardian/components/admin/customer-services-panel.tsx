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
import { ChevronDown, FolderPlus, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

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
import { Switch } from '@/components/ui/switch'
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TitledCard } from '@/components/ui/titled-card'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import {
  getAdminGuardianRenewalReminderSetting,
  listAdminGuardianCustomerServices,
  updateAdminGuardianRenewalReminderSetting,
} from '../../api'
import { GUARDIAN_QUERY_KEYS } from '../../constants'
import { useGuardianLabels } from '../../hooks/use-guardian-labels'
import { formatBeijingTimestamp } from '../../lib/price'
import type { GuardianCustomerService } from '../../types'
import { ServiceItemExpiryBadge } from '../service-item-expiry-badge'
import { BackfillCustomerServiceDialog } from './backfill-customer-service-dialog'
import { CustomerServiceDetailDialog } from './customer-service-detail-dialog'
import { OffsiteOrderDialog } from './offsite-order-dialog'

const EMPTY_SERVICES: GuardianCustomerService[] = []
const ALL_VALUE = 'all'

export function GuardianCustomerServicesPanel() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const labels = useGuardianLabels()
  const queryClient = useQueryClient()
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 })
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [itemType, setItemType] = useState('')
  const [expiryBucket, setExpiryBucket] = useState('')
  const [status, setStatus] = useState('')
  const [managingId, setManagingId] = useState<number | null>(null)
  const [renewing, setRenewing] = useState<GuardianCustomerService>()
  const [creation, setCreation] = useState<'menu' | 'profile' | null>(null)

  const servicesQuery = useQuery({
    queryKey: [
      ...GUARDIAN_QUERY_KEYS.adminCustomerServices,
      pagination,
      keyword,
      itemType,
      expiryBucket,
      status,
    ],
    queryFn: () =>
      listAdminGuardianCustomerServices({
        p: pagination.pageIndex + 1,
        page_size: pagination.pageSize,
        keyword,
        item_type: itemType,
        expiry_bucket: expiryBucket,
        status,
      }),
  })

  const reminderSetting = useQuery({
    queryKey: GUARDIAN_QUERY_KEYS.adminRenewalReminderSetting,
    queryFn: getAdminGuardianRenewalReminderSetting,
  })

  const toggleReminders = useMutation({
    mutationFn: (enabled: boolean) =>
      updateAdminGuardianRenewalReminderSetting({ enabled }),
    onSuccess: () => {
      toast.success(t('Reminder setting updated'))
      void queryClient.invalidateQueries({
        queryKey: GUARDIAN_QUERY_KEYS.adminRenewalReminderSetting,
      })
    },
    onError: (err) => handleServerError(err, t('Failed to update setting')),
  })

  const { table } = useDataTable({
    data: servicesQuery.data?.items ?? EMPTY_SERVICES,
    columns: [],
    totalCount: servicesQuery.data?.total ?? 0,
    manualPagination: true,
    columnFilters: [],
    pagination,
    onPaginationChange: setPagination,
    columnVisibilityStorageKey: false,
    columnSizingStorageKey: false,
  })

  const resetPage = () => setPagination((v) => ({ ...v, pageIndex: 0 }))
  const hasActiveFilters = Boolean(
    keyword || itemType || expiryBucket || status
  )
  const handleResetFilters = () => {
    setKeywordInput('')
    setKeyword('')
    setItemType('')
    setExpiryBucket('')
    setStatus('')
    resetPage()
  }

  const selectFilters = useMemo<OrderSelectFilterConfig[]>(
    () => [
      {
        id: 'item_type',
        ariaLabel: t('Item type'),
        value: itemType || ALL_VALUE,
        triggerClassName: 'w-40',
        options: [
          { value: ALL_VALUE, label: t('All item types') },
          ...(
            ['mac_machine', 'mac_account', 'finished_account', 'ip'] as const
          ).map((value) => ({ value, label: labels.itemType[value] })),
        ],
        onChange: (value) => {
          setItemType(value === ALL_VALUE ? '' : value)
          resetPage()
        },
      },
      {
        id: 'expiry_bucket',
        ariaLabel: t('Expiry status'),
        value: expiryBucket || ALL_VALUE,
        triggerClassName: 'w-40',
        options: [
          { value: ALL_VALUE, label: t('All expiry states') },
          { value: 'expiring_7d', label: t('Expiring in 7 days') },
          { value: 'expiring_3d', label: t('Expiring in 3 days') },
          { value: 'expired', label: t('Expired') },
          { value: 'unset', label: t('Expiry not set') },
        ],
        onChange: (value) => {
          setExpiryBucket(value === ALL_VALUE ? '' : value)
          resetPage()
        },
      },
      {
        id: 'status',
        ariaLabel: t('Status'),
        value: status || ALL_VALUE,
        triggerClassName: 'w-36',
        options: [
          { value: ALL_VALUE, label: t('All statuses') },
          ...(['active', 'paused', 'terminated'] as const).map((value) => ({
            value,
            label: labels.serviceStatus[value],
          })),
        ],
        onChange: (value) => {
          setStatus(value === ALL_VALUE ? '' : value)
          resetPage()
        },
      },
    ],
    [expiryBucket, itemType, labels.itemType, labels.serviceStatus, status, t]
  )

  const summary = servicesQuery.data?.summary
  const managing =
    managingId !== null
      ? (servicesQuery.data?.items.find((cs) => cs.id === managingId) ?? null)
      : null
  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: GUARDIAN_QUERY_KEYS.adminCustomerServices,
    })
  }

  return (
    <TitledCard
      title={t('Service profiles')}
      description={t(
        'Manage existing services, renewals and expiry reminders. Record offsite purchases under Orders.'
      )}
      disableHoverEffect
      action={
        <div className='flex flex-wrap items-center gap-3'>
          <label className='flex items-center gap-2 text-sm'>
            <Switch
              checked={!!reminderSetting.data?.enabled}
              disabled={reminderSetting.isPending || toggleReminders.isPending}
              onCheckedChange={(checked) => toggleReminders.mutate(checked)}
            />
            <span>{t('Expiry reminder emails (7/3/1d)')}</span>
          </label>
          <DropdownMenu
            modal={false}
            open={creation === 'menu'}
            onOpenChange={(open) =>
              setCreation((current) => {
                if (open) return 'menu'
                return current === 'menu' ? null : current
              })
            }
          >
            <DropdownMenuTrigger
              render={<Button type='button' variant='outline' size='sm' />}
            >
              {t('More')}
              <ChevronDown aria-hidden='true' data-icon='inline-end' />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align='end'
              className='w-64 max-w-[calc(100vw-2rem)]'
            >
              <DropdownMenuGroup>
                <DropdownMenuItem
                  className='items-start gap-2.5 px-2.5 py-2'
                  onClick={() => setCreation('profile')}
                >
                  <FolderPlus aria-hidden='true' className='mt-0.5' />
                  <span className='grid min-w-0 gap-0.5'>
                    <span className='font-medium'>
                      {t('Create profile without order')}
                    </span>
                    <span className='text-muted-foreground text-xs'>
                      {t(
                        'For existing services with no order or payment to record.'
                      )}
                    </span>
                  </span>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      }
    >
      {summary && (
        <div className='mb-4 grid gap-3 sm:grid-cols-4'>
          <div className='rounded-lg border p-3'>
            <p className='text-muted-foreground text-xs'>
              {t('Active renewable items')}
            </p>
            <p className='mt-1 text-xl font-semibold tabular-nums'>
              {formatNumber(summary.active_items, locale)}
            </p>
          </div>
          <button
            type='button'
            onClick={() => {
              setExpiryBucket('expiring_7d')
              resetPage()
            }}
            className='hover:bg-muted/40 rounded-lg border p-3 text-left transition-colors'
          >
            <p className='text-muted-foreground text-xs'>
              {t('Expiring in 7 days')}
            </p>
            <p className='mt-1 text-xl font-semibold tabular-nums'>
              {formatNumber(summary.expiring_7d, locale)}
            </p>
          </button>
          <button
            type='button'
            onClick={() => {
              setExpiryBucket('expired')
              resetPage()
            }}
            className='hover:bg-muted/40 rounded-lg border p-3 text-left transition-colors'
          >
            <p className='text-muted-foreground text-xs'>{t('Expired')}</p>
            <p className='text-destructive mt-1 text-xl font-semibold tabular-nums'>
              {formatNumber(summary.expired_items, locale)}
            </p>
          </button>
          <div className='rounded-lg border p-3'>
            <p className='text-muted-foreground text-xs'>
              {t('Pending renewal orders')}
            </p>
            <p className='mt-1 text-xl font-semibold tabular-nums'>
              {formatNumber(summary.pending_renewals, locale)}
            </p>
          </div>
        </div>
      )}

      <OrderFilterBar
        embedded
        className='mb-4'
        searchValue={keywordInput}
        onSearchValueChange={setKeywordInput}
        onSearchSubmit={(trimmed) => {
          setKeyword(trimmed)
          resetPage()
        }}
        onSearchClear={() => {
          if (keyword) {
            setKeyword('')
            resetPage()
          }
        }}
        searchPlaceholder={t('Username, asset ID, item label or order number')}
        searchAriaLabel={t('Search service profiles')}
        selectFilters={selectFilters}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
      />

      <div className='space-y-3' aria-busy={servicesQuery.isFetching}>
        {servicesQuery.isPending && <LoadingState />}
        {servicesQuery.isError && (
          <ErrorState
            title={t('Failed to load service profiles')}
            onRetry={() => void servicesQuery.refetch()}
          />
        )}
        {servicesQuery.isSuccess && servicesQuery.data.items.length === 0 && (
          <EmptyState
            title={t('No service profiles found')}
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
        {servicesQuery.isSuccess && servicesQuery.data.items.length > 0 && (
          <StaticDataTable tableClassName='min-w-[920px]'>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Service')}</TableHead>
                <TableHead>{t('User')}</TableHead>
                <TableHead>{t('Renewable items')}</TableHead>
                <TableHead>{t('Profile status')}</TableHead>
                <TableHead>{t('Actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {servicesQuery.data.items.map((cs) => (
                <TableRow key={cs.id}>
                  <TableCell className='max-w-52'>
                    <TruncatedCell className='max-w-48 font-medium'>
                      {cs.title}
                    </TruncatedCell>
                    <div className='text-muted-foreground text-xs'>
                      #{cs.id}
                      {cs.asset_label && ` · ${cs.asset_label}`}
                      {!cs.initial_order_id && ` · ${t('No linked order')}`}
                      {!!cs.initial_order_id &&
                        cs.source === 'backfill' &&
                        ` · ${t('Backfilled')}`}
                    </div>
                    {cs.initial_trade_no && (
                      <TruncatedCell className='text-muted-foreground max-w-48 font-mono text-xs'>
                        {cs.initial_trade_no}
                      </TruncatedCell>
                    )}
                  </TableCell>
                  <TableCell>
                    <div>{cs.username || '-'}</div>
                    <div className='text-muted-foreground text-xs'>
                      #{cs.user_id}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className='space-y-1.5'>
                      {(cs.items ?? []).map((item) => (
                        <div
                          key={item.id}
                          className='flex flex-wrap items-center gap-1.5 text-xs'
                        >
                          <Badge variant='outline' className='text-[11px]'>
                            {labels.itemType[item.item_type]}
                          </Badge>
                          <span className='font-medium'>{item.label}</span>
                          <ServiceItemExpiryBadge
                            item={item}
                            unsetLabel={t('Not set')}
                          />
                          {!!item.pending_order_id && (
                            <Badge variant='secondary' className='text-[11px]'>
                              {item.pending_order_status === 'pending_payment'
                                ? t('Renewal awaiting payment')
                                : t('Renewal in progress')}
                            </Badge>
                          )}
                          {item.expires_at > 0 && (
                            <span className='text-muted-foreground font-mono'>
                              {formatBeijingTimestamp(item.expires_at)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant='outline'>
                      {labels.serviceStatus[cs.status] ?? cs.status}
                    </Badge>
                    {cs.status === 'active' &&
                      !cs.items?.some((item) => item.status === 'active') && (
                        <p className='text-muted-foreground mt-1 text-xs'>
                          {t('No active items')}
                        </p>
                      )}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant='outline'
                      size='sm'
                      onClick={() => setManagingId(cs.id)}
                    >
                      {t('Manage')}
                    </Button>
                    {cs.status === 'active' &&
                      cs.items?.some(
                        (item) =>
                          item.item_type !== 'ip' &&
                          item.status === 'active' &&
                          !item.pending_order_id
                      ) && (
                        <Button
                          className='ms-1'
                          size='sm'
                          variant='secondary'
                          onClick={() => setRenewing(cs)}
                        >
                          {t('Renew')}
                        </Button>
                      )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </StaticDataTable>
        )}
        {servicesQuery.isSuccess && (
          <DataTablePagination table={table} compact />
        )}
      </div>

      {renewing && (
        <OffsiteOrderDialog
          service={renewing}
          onClose={() => setRenewing(undefined)}
        />
      )}
      {managing && (
        <CustomerServiceDetailDialog
          key={managing.id}
          service={managing}
          onClose={() => setManagingId(null)}
          onSaved={refresh}
        />
      )}
      {creation === 'profile' && (
        <BackfillCustomerServiceDialog
          onClose={() => setCreation(null)}
          onSaved={refresh}
        />
      )}
    </TitledCard>
  )
}
