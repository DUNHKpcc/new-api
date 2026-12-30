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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  confirmAdminGuardianRenewalOrder,
  getPrivateDelivery,
  listAdminGuardianServices,
  updateAdminGuardianOrder,
} from '../../api'
import {
  GUARDIAN_ADMIN_TRANSITIONS,
  GUARDIAN_QUERY_KEYS,
} from '../../constants'
import { useGuardianLabels } from '../../hooks/use-guardian-labels'
import {
  MAX_GUARDIAN_ADMIN_NOTE,
  parseMacDelivery,
  serializeMacDelivery,
  type MacDeliveryData,
  EMPTY_MAC_DELIVERY,
} from '../../lib/mac-delivery'
import { collectionLabel, deliveryPayload } from '../../lib/offsite'
import {
  computeRecommendedRenewalExpiry,
  formatBeijingTimestamp,
  formatCny,
  parseBeijingTimestampInput,
} from '../../lib/price'
import {
  claudePlanName,
  orderAccountPlan,
  renewalDescription,
} from '../../lib/renewal-tier'
import type { AdminGuardianOrder, GuardianOrderStatus } from '../../types'
import { DiscoveryLabel } from '../discovery-options'
import { OrderStatusBadge } from '../order-status-badge'
import { PrivateDelivery } from '../private-delivery'
import {
  BackfillCustomerServiceDialog,
  type DraftProvisionItem,
} from './backfill-customer-service-dialog'
import {
  guardianDialogLayout,
  guardianDialogLeft,
  guardianDialogRight,
} from './guardian-dialog-layout'
import { MacDeliveryFields } from './mac-delivery-fields'
import { OffsiteRefund } from './offsite-refund'
import { GuardianOrderEmailsPanel } from './order-emails'
import { GuardianOrderHistory } from './order-history'
import { PrivateDeliveryFields } from './private-delivery-fields'

const MAX_ADMIN_NOTE = MAX_GUARDIAN_ADMIN_NOTE

export function GuardianOrderDialog(props: {
  order: AdminGuardianOrder
  onClose: () => void
  onSaved: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const labels = useGuardianLabels()
  const order = props.order
  const isRenewal = order.order_kind === 'renewal'
  const isMacOrder = !isRenewal && order.route === 'mac_mini'
  const [status, setStatus] = useState<GuardianOrderStatus>(order.status)
  const external = order.payment_source === 'external'
  const checkAccount =
    !isRenewal &&
    !isMacOrder &&
    !external &&
    status === 'delivered' &&
    order.status !== 'delivered'
  const missingProfile =
    !isRenewal && order.status === 'delivered' && !order.customer_service_id
  const checkProfile =
    missingProfile && !isMacOrder && !external && !order.account_plan
  const catalog = useQuery({
    queryKey: GUARDIAN_QUERY_KEYS.adminServices,
    queryFn: listAdminGuardianServices,
    enabled: checkAccount || checkProfile,
  })
  const renewableAccount = catalog.data?.some(
    (product) =>
      product.id === order.service_id && product.renewable_account_enabled
  )
  const canAddPrivate = checkAccount && renewableAccount
  const profileHasAccount =
    !isMacOrder && (external || !!order.account_plan || renewableAccount)
  const canCreateProfile =
    missingProfile &&
    status === 'delivered' &&
    (isMacOrder ||
      profileHasAccount ||
      (order.ip_option_id && catalog.isSuccess))
  const canEditPrivate =
    !isRenewal &&
    status === 'delivered' &&
    (order.has_private_delivery || canAddPrivate)
  const [editingPrivate, setEditingPrivate] = useState(false)
  const secure =
    !isRenewal && (external || !!order.has_private_delivery || editingPrivate)
  const [draft, setDraft] = useState({
    data: {
      ...EMPTY_MAC_DELIVERY,
      accountTier: claudePlanName(order.account_plan ?? ''),
    },
    accountExpiry: '',
  })
  const editPrivate = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      if (order.has_private_delivery) {
        const raw = await getPrivateDelivery(order.id, true)
        setDraft({ data: parseMacDelivery(raw).data, accountExpiry: '' })
      }
      setEditingPrivate(true)
    },
    onError: (error) =>
      handleServerError(error, t('Failed to load delivery details')),
  })
  const [adminNote, setAdminNote] = useState(order.admin_note)
  const [macDelivery, setMacDelivery] = useState<MacDeliveryData>(() => {
    const original = parseMacDelivery(order.admin_note).data
    if (
      !isMacOrder ||
      order.status === 'delivered' ||
      original.accountTier ||
      !orderAccountPlan(order)
    ) {
      return original
    }
    return { ...original, accountTier: claudePlanName(orderAccountPlan(order)) }
  })
  const [renewalExpiryInputs, setRenewalExpiryInputs] = useState<
    Record<number, string>
  >({})
  const [backfillOpen, setBackfillOpen] = useState(false)
  const buildBackfillItems = (): DraftProvisionItem[] => {
    if (order.route === 'mac_mini') {
      const list: DraftProvisionItem[] = [
        {
          key: crypto.randomUUID(),
          item_type: 'mac_machine',
          plan_code: '',
          label: order.service_title,
          resource_ref: macDelivery.machineId || '',
          expires_at_input: macDelivery.expiresAt || '',
        },
      ]
      const originalPlan = orderAccountPlan(order)
      if (originalPlan) {
        list.push({
          key: crypto.randomUUID(),
          item_type: 'mac_account',
          plan_code: originalPlan,
          label: claudePlanName(originalPlan),
          resource_ref: macDelivery.claudeAccount || '',
          expires_at_input: '',
        })
      }
      return list
    }
    const list: DraftProvisionItem[] = []
    if (profileHasAccount) {
      list.push({
        key: crypto.randomUUID(),
        item_type: 'finished_account',
        plan_code: '',
        label: order.service_title,
        resource_ref: '',
        expires_at_input: '',
      })
    }
    if (order.ip_option_id) {
      list.push({
        key: crypto.randomUUID(),
        item_type: 'ip',
        plan_code: order.ip_option_id,
        label: order.ip_option_name || '',
        resource_ref: '',
        expires_at_input: '',
      })
    }
    return list
  }
  const allowedNext =
    isRenewal && order.status === 'paid'
      ? (['in_progress', 'delivered', 'refunded'] as GuardianOrderStatus[])
      : GUARDIAN_ADMIN_TRANSITIONS[order.status]
  const statusOptions = [order.status, ...allowedNext]
  const inheritedTier = claudePlanName(orderAccountPlan(order))
  const onlyDefaultTier =
    macDelivery.accountTier === inheritedTier &&
    !order.admin_note &&
    !serializeMacDelivery({ ...macDelivery, accountTier: '' })
  const serializedMacNote =
    isMacOrder && !secure && !onlyDefaultTier
      ? serializeMacDelivery(macDelivery)
      : ''
  const noteTooLong =
    isMacOrder && !secure
      ? serializedMacNote.length > MAX_ADMIN_NOTE
      : adminNote.length > MAX_ADMIN_NOTE
  const confirmRenewal = useMutation({
    mutationFn: () => {
      const items = (order.renewal_items ?? []).map((ri) => {
        const raw = renewalExpiryInputs[ri.id] ?? ''
        const parsed = parseBeijingTimestampInput(raw)
        if (parsed === null) {
          throw new Error(
            t(
              'Invalid Beijing date format. Use YYYY-MM-DD or YYYY-MM-DD HH:mm.'
            )
          )
        }
        return { renewal_item_id: ri.id, applied_expires_at: parsed }
      })
      return confirmAdminGuardianRenewalOrder(order.id, {
        admin_note: adminNote.trim(),
        items,
      })
    },
    onSuccess: () => {
      toast.success(t('Renewal confirmed and expiry extended'))
      props.onSaved()
      props.onClose()
    },
    onError: (error) =>
      handleServerError(error, t('Failed to confirm renewal')),
  })
  const save = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      let delivery = {}
      if (
        secure &&
        status === 'delivered' &&
        (!order.has_private_delivery || editingPrivate)
      ) {
        const payload = deliveryPayload(
          draft,
          isMacOrder,
          order.account_plan ?? ''
        )
        if (!payload) {
          throw new Error(t('Check delivery details and expiry dates'))
        }
        delivery = order.has_private_delivery
          ? { private_delivery: payload.private_delivery }
          : payload
      }
      return updateAdminGuardianOrder(order.id, {
        status,
        admin_note:
          isMacOrder && !secure ? serializedMacNote : adminNote.trim(),
        ...delivery,
      })
    },
    onSuccess: () => {
      toast.success(t('Order updated'))
      props.onSaved()
      props.onClose()
    },
    onError: (error) => handleServerError(error, t('Failed to update order')),
  })
  const details = [
    { label: t('Order number'), value: order.trade_no, highlight: true },
    {
      label: t('Contact'),
      value: `${labels.contactType[order.contact_type] ?? order.contact_type} · ${order.contact}`,
      highlight: true,
    },
    {
      label: t('Amount'),
      value: formatCny(order.amount_cents, locale),
      highlight: true,
      amount: true,
    },
    { label: t('User'), value: `${order.username} (#${order.user_id})` },
    {
      label: t('Payment method'),
      value: collectionLabel(order.payment_method, t) || '-',
    },
    ...(order.collection
      ? [
          {
            label: t('Platform reference price'),
            value: formatCny(order.collection.reference_amount_cents, locale),
          },
          {
            label: t('External revenue'),
            value: `#${order.collection.revenue_id}`,
          },
          {
            label: t('Registered by'),
            value: `#${order.collection.registered_by}`,
          },
          {
            label: t('Internal note'),
            value: order.collection.internal_note || '-',
          },
          {
            label: t('Account add-on'),
            value: claudePlanName(order.account_plan ?? '') || '-',
          },
        ]
      : []),
    { label: t('Route'), value: labels.orderRoute[order.route] ?? order.route },
    { label: t('Operating system'), value: labels.os[order.os] ?? order.os },
    {
      label: t('Discovery channel'),
      value: <DiscoveryLabel value={order.discovery_channel} />,
    },
    { label: t('Ordered at'), value: formatTimestampToDate(order.created_at) },
    { label: t('Paid at'), value: formatTimestampToDate(order.paid_at) },
    {
      label: t('Delivered at'),
      value: formatTimestampToDate(order.delivered_at),
    },
    {
      label: t('Marked refunded at'),
      value: formatTimestampToDate(order.refunded_at || 0),
    },
  ]

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) props.onClose()
      }}
      title={order.service_title}
      description={<OrderStatusBadge status={order.status} order={order} />}
      {...guardianDialogLayout}
      headerClassName='flex-row flex-wrap items-center gap-3 pr-6'
      footer={
        <>
          <Button
            variant='outline'
            onClick={props.onClose}
            disabled={save.isPending}
          >
            {t('Cancel')}
          </Button>
          <Button
            onClick={() => save.mutate()}
            disabled={save.isPending || noteTooLong}
          >
            {save.isPending ? t('Saving...') : t('Save')}
          </Button>
        </>
      }
    >
      <section
        aria-label={t('Order information')}
        className={guardianDialogLeft}
      >
        <dl className='grid gap-y-2.5 text-sm'>
          {details.map((detail) => (
            <div
              key={detail.label}
              className={cn(
                'grid grid-cols-[min(32%,7rem)_minmax(0,1fr)] items-baseline gap-3',
                detail.amount && 'mb-1 border-b pb-3'
              )}
            >
              <dt className='text-muted-foreground'>{detail.label}</dt>
              <dd
                className={cn(
                  detail.highlight &&
                    'font-semibold text-orange-800 dark:text-orange-300',
                  detail.amount && 'text-lg tabular-nums'
                )}
              >
                {detail.value}
              </dd>
            </div>
          ))}
        </dl>
        {order.invoice_information && (
          <section className='my-4 rounded-lg border p-4'>
            <h3 className='mb-2 font-medium'>{t('Invoice information')}</h3>
            <p className='break-words whitespace-pre-wrap'>
              {order.invoice_information}
            </p>
          </section>
        )}
        {order.note && (
          <div className='bg-muted/50 rounded-lg border p-3 text-sm whitespace-pre-line'>
            {order.note}
          </div>
        )}
      </section>
      <section aria-label={t('Order actions')} className={guardianDialogRight}>
        {isRenewal && order.renewal_items && order.renewal_items.length > 0 && (
          <section className='space-y-3 rounded-lg border p-3.5'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <h3 className='text-sm font-medium'>{t('Renewal items')}</h3>
              {(order.status === 'paid' || order.status === 'in_progress') && (
                <Button
                  size='sm'
                  disabled={confirmRenewal.isPending || noteTooLong}
                  onClick={() => confirmRenewal.mutate()}
                >
                  {confirmRenewal.isPending
                    ? t('Saving...')
                    : t('Confirm renewal & extend')}
                </Button>
              )}
            </div>
            <div className='space-y-2.5 text-xs'>
              {order.renewal_items.map((item) => (
                <div key={item.id} className='space-y-2 rounded border p-2.5'>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <span className='font-medium'>
                      {renewalDescription(item)} ·{' '}
                      {labels.billingPeriod[item.billing_period]}
                    </span>
                    <span className='font-semibold'>
                      {formatCny(item.amount_cents, locale)}
                    </span>
                  </div>
                  <p className='text-muted-foreground'>
                    {item.before_expires_at > 0
                      ? t('Before renewal: {{date}} (Beijing time)', {
                          date: formatBeijingTimestamp(item.before_expires_at),
                        })
                      : t('Expiry date pending confirmation')}
                    {item.applied_expires_at > 0 &&
                      ` → ${formatBeijingTimestamp(item.applied_expires_at)}`}
                  </p>
                  {(order.status === 'paid' ||
                    order.status === 'in_progress') && (
                    <>
                      <p className='text-xs font-medium text-[var(--g-accent)]'>
                        {t('Auto-extend target: {{date}} (Beijing time)', {
                          date: formatBeijingTimestamp(
                            computeRecommendedRenewalExpiry(
                              item.before_expires_at,
                              item.period_months
                            )
                          ),
                        })}
                      </p>
                      <Collapsible>
                        <CollapsibleTrigger
                          render={
                            <Button type='button' size='sm' variant='ghost' />
                          }
                        >
                          {t('Adjust expiry')}
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <Field>
                            <FieldLabel
                              htmlFor={`renewal-apply-${item.id}`}
                              className='text-xs'
                            >
                              {t(
                                'Override new expiry (optional, Beijing time)'
                              )}
                            </FieldLabel>
                            <Input
                              id={`renewal-apply-${item.id}`}
                              placeholder={t(
                                'Leave blank to auto-extend by purchased period'
                              )}
                              value={renewalExpiryInputs[item.id] ?? ''}
                              onChange={(e) =>
                                setRenewalExpiryInputs((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                            />
                          </Field>
                        </CollapsibleContent>
                      </Collapsible>
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {isRenewal && order.status === 'refunded' && order.delivered_at > 0 && (
          <Alert variant='destructive'>
            <AlertDescription>
              {t(
                'This renewal order was previously confirmed. Expiry dates are not automatically rolled back on refund — review and adjust the customer service profile manually if needed.'
              )}
            </AlertDescription>
          </Alert>
        )}

        {checkProfile && catalog.isError && (
          <ErrorState onRetry={() => void catalog.refetch()} />
        )}
        {canCreateProfile && (
          <div className='flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm'>
            <span className='text-muted-foreground text-xs'>
              {t('No renewable service profile linked to this order yet.')}
            </span>
            <Button
              size='sm'
              variant='outline'
              onClick={() => setBackfillOpen(true)}
            >
              {t('Create missing profile')}
            </Button>
          </div>
        )}

        <Field>
          <FieldLabel htmlFor='guardian-order-status'>{t('Status')}</FieldLabel>
          <NativeSelect
            id='guardian-order-status'
            value={status}
            disabled={statusOptions.length === 1}
            onChange={(event) =>
              setStatus(event.target.value as GuardianOrderStatus)
            }
          >
            {statusOptions.map((option) => (
              <NativeSelectOption key={option} value={option}>
                {labels.status[option]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {status === 'delivered' && order.status !== 'delivered' && (
            <FieldDescription>
              {t(
                'Saving delivery notifies the account email without including private details.'
              )}
            </FieldDescription>
          )}
          {statusOptions.length === 1 && (
            <FieldDescription>
              {t('This order is closed and its status can no longer change.')}
            </FieldDescription>
          )}
        </Field>

        {status === 'refunded' && order.status !== 'refunded' && (
          <Alert variant='destructive'>
            <AlertDescription>
              {external
                ? t(
                    'This only marks the order. Record the actual refund after transferring the money.'
                  )
                : t(
                    'Marking as refunded does not send money back. Refund the payment in the payment gateway merchant dashboard first.'
                  )}
            </AlertDescription>
          </Alert>
        )}

        {external && order.status === 'refunded' && (
          <OffsiteRefund
            order={order}
            onSaved={() => {
              props.onSaved()
              props.onClose()
            }}
          />
        )}
        {(order.has_private_delivery || canEditPrivate) && (
          <div className='flex flex-wrap items-center gap-2'>
            {order.has_private_delivery && (
              <PrivateDelivery orderId={order.id} admin mac={isMacOrder} />
            )}
            {canEditPrivate && (
              <Button
                size='sm'
                variant='outline'
                disabled={editPrivate.isPending}
                onClick={() => {
                  if (editingPrivate) {
                    setEditingPrivate(false)
                    setDraft({ data: EMPTY_MAC_DELIVERY, accountExpiry: '' })
                  } else editPrivate.mutate()
                }}
              >
                {editingPrivate ? t('Cancel') : t('Edit private delivery')}
              </Button>
            )}
          </div>
        )}
        {secure &&
          status === 'delivered' &&
          (!order.has_private_delivery || editingPrivate) && (
            <PrivateDeliveryFields
              editing={order.has_private_delivery}
              value={draft}
              onChange={setDraft}
              mac={isMacOrder}
              plan={order.account_plan ?? ''}
            />
          )}
        {isMacOrder && !secure ? (
          <MacDeliveryFields
            value={macDelivery}
            onChange={setMacDelivery}
            serializedLength={serializedMacNote.length}
            maxLength={MAX_ADMIN_NOTE}
          />
        ) : (
          <Field data-invalid={noteTooLong}>
            <FieldLabel htmlFor='guardian-order-note'>
              {t('Message to the customer')}
            </FieldLabel>
            <Textarea
              id='guardian-order-note'
              rows={4}
              value={adminNote}
              aria-invalid={noteTooLong}
              onChange={(event) => setAdminNote(event.target.value)}
            />
            <FieldDescription>
              {t(
                'Shown on the customer order page. Do not include credentials here either.'
              )}
            </FieldDescription>
            {noteTooLong && (
              <FieldError>
                {t('Message must be at most 2000 characters')}
              </FieldError>
            )}
          </Field>
        )}
        <GuardianOrderHistory orderId={order.id} />
        {(order.paid_at > 0 || order.status === 'delivered') && (
          <GuardianOrderEmailsPanel
            orderId={order.id}
            paid={order.paid_at > 0}
            renewal={isRenewal}
          />
        )}
      </section>
      {backfillOpen && (
        <BackfillCustomerServiceDialog
          order={order}
          initialAssetLabel={
            order.route === 'mac_mini' ? macDelivery.machineId : undefined
          }
          initialItems={buildBackfillItems()}
          onClose={() => setBackfillOpen(false)}
          onSaved={() => {
            props.onSaved()
            props.onClose()
          }}
        />
      )}
    </Dialog>
  )
}
