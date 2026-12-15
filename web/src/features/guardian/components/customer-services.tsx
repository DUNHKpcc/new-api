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
import { useMutation, useQuery } from '@tanstack/react-query'
import { MessageSquareText } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { handleServerError } from '@/lib/handle-server-error'

import {
  getGuardianCustomerServiceRenewalQuote,
  listMyGuardianCustomerServices,
} from '../api'
import { GUARDIAN_QUERY_KEYS } from '../constants'
import { useGuardianLabels } from '../hooks/use-guardian-labels'
import { formatBeijingTimestamp } from '../lib/price'
import { claudePlanName } from '../lib/renewal-tier'
import type { GuardianCustomerServiceRenewalQuoteResponse } from '../types'
import { GuardianConnectDialog } from './connect-dialog'
import { PrivateDelivery } from './private-delivery'
import { RenewalCheckoutDialog } from './renewal-checkout-dialog'
import { ServiceItemExpiryBadge } from './service-item-expiry-badge'

export function GuardianCustomerServices() {
  const { t } = useTranslation()
  const labels = useGuardianLabels()
  const [selectedByService, setSelectedByService] = useState<
    Record<number, number[]>
  >({})
  const [contact, setContact] = useState('')
  const [activeDialog, setActiveDialog] = useState<{
    data: GuardianCustomerServiceRenewalQuoteResponse
    initialItemIds: number[]
  } | null>(null)

  const services = useQuery({
    queryKey: GUARDIAN_QUERY_KEYS.customerServices,
    queryFn: listMyGuardianCustomerServices,
  })

  const openQuote = useMutation({
    mutationFn: async (params: {
      serviceId: number
      initialItemIds: number[]
    }) => ({
      data: await getGuardianCustomerServiceRenewalQuote(params.serviceId),
      initialItemIds: params.initialItemIds,
    }),
    onSuccess: (result) => {
      setActiveDialog(result)
    },
    onError: (error) =>
      handleServerError(error, t('Failed to load renewal quote')),
  })

  if (services.isError) {
    return <ErrorState onRetry={() => void services.refetch()} />
  }
  if (!services.data?.length) return null

  const toggleItem = (
    customerServiceId: number,
    itemId: number,
    checked: boolean
  ) => {
    setSelectedByService((prev) => {
      const current = prev[customerServiceId] ?? []
      return {
        ...prev,
        [customerServiceId]: checked
          ? [...new Set([...current, itemId])]
          : current.filter((id) => id !== itemId),
      }
    })
  }

  return (
    <section
      id='services'
      data-renewals={
        services.data.some((service) => service.items?.length) || undefined
      }
      className='my-6 min-w-0 scroll-mt-24 space-y-4'
    >
      <div className='flex flex-wrap items-baseline justify-between gap-2'>
        <h2 className='text-xl font-semibold'>
          {t('My services and renewals')}
        </h2>
        <p className='text-muted-foreground text-xs'>
          {t(
            'Select a single item or multiple items under the same service to renew together.'
          )}
        </p>
      </div>
      <div className='space-y-4'>
        {services.data.map((service) => {
          const items = service.items ?? []
          const nonIpItems = items.filter((item) => item.item_type !== 'ip')
          const selectableIds = items
            .filter(
              (item) =>
                service.status === 'active' &&
                item.status === 'active' &&
                !item.pending_order_id
            )
            .map((item) => item.id)
          const checkedIds = (selectedByService[service.id] ?? []).filter(
            (id) => selectableIds.includes(id)
          )
          const contactSummary =
            nonIpItems.length === 1
              ? `${service.title} #${service.id} · ${nonIpItems[0].label} #${nonIpItems[0].id} · ${t('Renewal')}`
              : `${service.title} #${service.id} · ${nonIpItems.map((item) => `${item.label} #${item.id}`).join(' / ')} · ${t('Renewal')}`

          return (
            <article
              key={service.id}
              className='g-rule rounded-2xl border bg-[var(--g-paper-raised)] p-4 sm:p-5'
            >
              <div className='flex flex-wrap items-start justify-between gap-3'>
                <div className='min-w-0 flex-1 space-y-1'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <h3 className='g-heading text-lg'>{service.title}</h3>
                    {service.asset_label && (
                      <span className='g-mono text-xs text-[var(--g-ink-soft)]'>
                        {service.asset_label}
                      </span>
                    )}
                    <Badge variant='outline'>
                      {labels.serviceStatus[service.status] ?? service.status}
                    </Badge>
                  </div>
                  <div className='text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs'>
                    <span>
                      {t('Customer service ID')}: #{service.id} ·{' '}
                      {service.reseller_id
                        ? t('Reseller renewal')
                        : t('Direct renewal')}
                    </span>
                    {!service.reseller_id &&
                      nonIpItems.length > 0 &&
                      service.status !== 'terminated' && (
                        <>
                          <span aria-hidden='true'>·</span>
                          <Button
                            size='xs'
                            variant='link'
                            className='h-auto gap-1 p-0 text-xs font-normal text-[var(--g-ink-soft)] hover:text-[var(--g-ink)]'
                            onClick={() => setContact(contactSummary)}
                          >
                            <MessageSquareText
                              className='size-3'
                              aria-hidden='true'
                            />
                            {t('Contact to renew')}
                          </Button>
                        </>
                      )}
                  </div>
                </div>
                {(service.initial_order_id || selectableIds.length > 1) && (
                  <div className='flex shrink-0 flex-wrap items-center gap-2'>
                    {service.initial_order_id && (
                      <PrivateDelivery
                        orderId={service.initial_order_id}
                        mac={service.kind === 'mac_mini'}
                      />
                    )}
                    {selectableIds.length > 1 && (
                      <Button
                        size='sm'
                        variant='default'
                        disabled={openQuote.isPending}
                        onClick={() =>
                          openQuote.mutate({
                            serviceId: service.id,
                            initialItemIds:
                              checkedIds.length > 0
                                ? checkedIds
                                : selectableIds,
                          })
                        }
                      >
                        {checkedIds.length > 0
                          ? t('Renew selected ({{count}})', {
                              count: checkedIds.length,
                            })
                          : t('Renew all')}
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {items.length > 0 && (
                <div className='mt-4 divide-y border-t'>
                  {items.map((item) => {
                    const isSelectable = selectableIds.includes(item.id)
                    const isChecked = checkedIds.includes(item.id)
                    return (
                      <div
                        key={item.id}
                        className='flex flex-wrap items-center justify-between gap-3 py-3 first:pt-3 last:pb-0'
                      >
                        <div className='flex min-w-0 basis-full items-start gap-2.5 sm:flex-1'>
                          {selectableIds.length > 1 && (
                            <Checkbox
                              className='mt-0.5'
                              checked={isChecked}
                              disabled={!isSelectable}
                              aria-label={item.label}
                              onCheckedChange={(value) =>
                                toggleItem(service.id, item.id, !!value)
                              }
                            />
                          )}
                          <div className='min-w-0 space-y-1'>
                            <div className='flex flex-wrap items-center gap-1.5'>
                              <span className='text-sm font-medium'>
                                {item.label}
                              </span>
                              <Badge variant='outline' className='text-[11px]'>
                                {labels.itemType[item.item_type]}
                              </Badge>
                              {claudePlanName(item.plan_code) &&
                                item.label !==
                                  claudePlanName(item.plan_code) && (
                                  <Badge variant='secondary'>
                                    {claudePlanName(item.plan_code)}
                                  </Badge>
                                )}
                              <ServiceItemExpiryBadge item={item} />
                              {item.pending_order_id && (
                                <Badge
                                  variant='secondary'
                                  className='text-[11px]'
                                >
                                  {item.pending_order_status ===
                                  'pending_payment'
                                    ? t('Renewal awaiting payment')
                                    : t('Renewal in progress')}
                                </Badge>
                              )}
                            </div>
                            <p className='text-muted-foreground text-xs'>
                              {item.resource_ref && (
                                <span className='g-mono mr-2'>
                                  {item.resource_ref}
                                </span>
                              )}
                              {item.expires_at > 0 &&
                                t('Expires: {{date}} (Beijing time)', {
                                  date: formatBeijingTimestamp(item.expires_at),
                                })}
                            </p>
                            {item.pending_order_trade_no && (
                              <div className='text-muted-foreground flex flex-wrap items-center gap-1 text-xs'>
                                <span>{t('Renewal order')}:</span>
                                <span className='g-mono'>
                                  {item.pending_order_trade_no}
                                </span>
                                <CopyButton
                                  value={item.pending_order_trade_no}
                                  size='icon'
                                  className='size-5'
                                  iconClassName='size-3'
                                  aria-label={t('Copy order number')}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                        {isSelectable && (
                          <Button
                            size='sm'
                            variant={
                              selectableIds.length > 1 ? 'outline' : 'default'
                            }
                            disabled={openQuote.isPending}
                            onClick={() =>
                              openQuote.mutate({
                                serviceId: service.id,
                                initialItemIds: [item.id],
                              })
                            }
                          >
                            {t('Renew')}
                          </Button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </article>
          )
        })}
      </div>

      {contact && (
        <GuardianConnectDialog
          open
          renewal={contact}
          onOpenChange={(v) => {
            if (!v) setContact('')
          }}
        />
      )}
      {activeDialog && (
        <RenewalCheckoutDialog
          data={activeDialog.data}
          initialItemIds={activeDialog.initialItemIds}
          onClose={() => setActiveDialog(null)}
        />
      )}
    </section>
  )
}
