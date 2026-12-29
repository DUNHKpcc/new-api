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
import { ChevronRight, MessageSquareText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Badge } from '@/components/ui/badge'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { toIntlLocale } from '@/i18n/languages'
import { formatTimestampToDate } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  GUARDIAN_ORDER_TRACK,
  GUARDIAN_RENEWAL_ORDER_TRACK,
} from '../constants'
import { useGuardianLabels } from '../hooks/use-guardian-labels'
import { parseMacDelivery } from '../lib/mac-delivery'
import { formatBeijingTimestamp, formatCny } from '../lib/price'
import { renewalDescription } from '../lib/renewal-tier'
import type { GuardianOrder, GuardianQueueState } from '../types'
import { EditGuardianContact } from './contact-dialog'
import { DiscoveryLabel } from './discovery-options'
import { MacDeliveryCard } from './mac-delivery-card'
import { OrderActions } from './order-actions'
import { OrderStatusBadge } from './order-status-badge'
import { PrivateDelivery } from './private-delivery'
import { QueueTracker } from './queue-tracker'
import { ReceiptLink } from './receipt-link'

function OrderProgress(props: { order: GuardianOrder }) {
  const { t } = useTranslation()
  const labels = useGuardianLabels()
  const isRenewal = props.order.order_kind === 'renewal'
  const steps = isRenewal ? GUARDIAN_RENEWAL_ORDER_TRACK : GUARDIAN_ORDER_TRACK
  const track =
    props.order.payment_source === 'external' ? steps.slice(1) : steps
  const current = track.indexOf(props.order.status)
  if (current === -1) return null

  return (
    <ol
      aria-label={t('Order progress')}
      className={cn('grid gap-2', {
        'grid-cols-3': track.length === 3,
        'grid-cols-4': track.length === 4,
        'grid-cols-5': track.length === 5,
      })}
    >
      {track.map((step, index) => (
        <li
          key={step}
          aria-current={index === current ? 'step' : undefined}
          className='min-w-0'
        >
          <span
            aria-hidden='true'
            className={cn(
              'block h-1 rounded-full',
              index <= current ? 'bg-[var(--g-accent)]' : 'bg-[var(--g-rule)]'
            )}
          />
          <span
            className={cn(
              'mt-2 block truncate text-xs',
              index === current
                ? 'font-medium text-[var(--g-ink)]'
                : 'text-[var(--g-ink-soft)]'
            )}
          >
            {labels.status[step]}
          </span>
        </li>
      ))}
    </ol>
  )
}

export function OrderCard(props: {
  order: GuardianOrder
  queue?: GuardianQueueState
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const labels = useGuardianLabels()
  const order = props.order
  const isRenewal = order.order_kind === 'renewal'
  const macDelivery =
    !isRenewal && order.route === 'mac_mini' && order.admin_note
      ? parseMacDelivery(order.admin_note)
      : null
  const details = [
    ...(order.ip_option_name
      ? [
          {
            label: t('IP add-ons'),
            value: (
              <span>
                {order.ip_option_name} ·{' '}
                {order.ip_billing_period && (
                  <>{labels.billingPeriod[order.ip_billing_period]} · </>
                )}
                {formatCny(order.ip_option_price_cents ?? 0, locale)}
                <span className='block text-xs whitespace-pre-wrap'>
                  {order.ip_option_description}
                </span>
              </span>
            ),
          },
        ]
      : []),
    {
      label: t('How did you hear about us?'),
      value: <DiscoveryLabel value={order.discovery_channel} />,
    },
    ...((order.claude_max_price_cents ?? 0) > 0
      ? [
          {
            label: t('Claude MAX subscription'),
            value: formatCny(order.claude_max_price_cents ?? 0, locale),
          },
        ]
      : []),
    ...((order.claude_pro_price_cents ?? 0) > 0
      ? [
          {
            label: t('Claude Pro subscription'),
            value: formatCny(order.claude_pro_price_cents ?? 0, locale),
          },
        ]
      : []),

    ...((order.claude_ultra_price_cents ?? 0) > 0
      ? [
          {
            label: t('Claude Ultra subscription'),
            value: formatCny(order.claude_ultra_price_cents ?? 0, locale),
          },
        ]
      : []),
    ...(order.billing_period
      ? [
          {
            label: t('Billing period'),
            value: labels.billingPeriod[order.billing_period],
          },
        ]
      : []),
    { label: t('Route'), value: labels.orderRoute[order.route] ?? order.route },
    { label: t('Operating system'), value: labels.os[order.os] ?? order.os },
    ...(order.contact
      ? [
          {
            label: t('Contact'),
            value: `${labels.contactType[order.contact_type] ?? order.contact_type} · ${order.contact}`,
          },
        ]
      : []),
    { label: t('Ordered at'), value: formatTimestampToDate(order.created_at) },
  ]

  return (
    <article className='g-rule rounded-2xl border bg-[var(--g-paper-raised)] p-5 sm:p-6'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-2'>
            <h2 className='g-heading text-xl break-words'>
              {order.service_title}
            </h2>
            {order.payment_source === 'external' && (
              <Badge variant='outline'>{t('Offsite payment')}</Badge>
            )}
            {order.account_plan && (
              <Badge variant='secondary'>
                {order.account_plan.replace('claude_', 'Claude ').toUpperCase()}
              </Badge>
            )}
            {isRenewal && <Badge variant='secondary'>{t('Renewal')}</Badge>}
          </div>
          <p className='g-mono mt-1 flex items-center gap-1 text-xs text-[var(--g-ink-soft)]'>
            <span className='truncate'>{order.trade_no}</span>
            <CopyButton
              value={order.trade_no}
              variant='ghost'
              size='icon'
              className='size-6'
              tooltip={t('Copy order number')}
            />
          </p>
        </div>
        <div className='flex items-center gap-3'>
          <span className='g-heading text-xl'>
            {formatCny(order.amount_cents, locale)}
          </span>
          <OrderStatusBadge status={order.status} order={order} />
        </div>
      </div>

      <div className='mt-6'>
        <OrderProgress order={order} />
      </div>

      {!isRenewal && <QueueTracker order={order} queue={props.queue} />}
      {isRenewal && order.renewal_items && order.renewal_items.length > 0 && (
        <div className='mt-4 space-y-2 rounded-xl border bg-[var(--g-paper-sunk)]/50 p-3.5 text-sm'>
          <p className='text-xs font-medium text-[var(--g-ink-soft)]'>
            {t('Renewal items')}
          </p>
          <ul className='space-y-1.5'>
            {order.renewal_items.map((item) => (
              <li
                key={item.id}
                className='flex flex-wrap items-center justify-between gap-2'
              >
                <span className='min-w-0'>
                  <span className='font-medium'>
                    {renewalDescription(item)}
                  </span>
                  {item.resource_ref && (
                    <span className='g-mono ml-1.5 text-xs text-[var(--g-ink-soft)]'>
                      {item.resource_ref}
                    </span>
                  )}
                  <span className='ml-1.5 text-xs text-[var(--g-ink-soft)]'>
                    · {labels.billingPeriod[item.billing_period]}
                  </span>
                  {item.applied_expires_at > 0 && (
                    <span className='block text-xs text-[var(--g-accent)]'>
                      {t('Extended to {{date}} (Beijing time)', {
                        date: formatBeijingTimestamp(item.applied_expires_at),
                      })}
                    </span>
                  )}
                </span>
                <span className='shrink-0 font-medium tabular-nums'>
                  {formatCny(item.amount_cents, locale)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!!order.actual_refund_at && (
        <p className='text-muted-foreground mt-3 text-xs'>
          {t('Actual refund')} ·{' '}
          {formatCny(order.actual_refund_cents ?? 0, locale)} ·{' '}
          {formatBeijingTimestamp(order.actual_refund_at)}
        </p>
      )}
      {order.payment_source === 'external' && order.status !== 'refunded' && (
        <p className='text-muted-foreground mt-3 text-xs'>
          {t('Payment confirmed by staff. No further payment is needed.')}
        </p>
      )}
      {((order.has_private_delivery && order.status === 'delivered') ||
        order.paid_at > 0) && (
        <div className='mt-4 flex flex-wrap items-center gap-2'>
          {order.has_private_delivery && order.status === 'delivered' && (
            <PrivateDelivery
              orderId={order.id}
              mac={order.route === 'mac_mini'}
            />
          )}
          {order.paid_at > 0 && (
            <ReceiptLink orderId={order.id} size='sm' className='' />
          )}
        </div>
      )}

      {order.status === 'pending_payment' && (
        <>
          <p className='mt-4 text-sm text-[var(--g-ink-soft)]'>
            {t(
              'If you have already paid, the status updates within a few minutes. Unpaid orders expire after two hours.'
            )}
          </p>
          <OrderActions order={order} />
        </>
      )}

      <Collapsible className='g-rule mt-5 border-t pt-3'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <CollapsibleTrigger className='group/details flex min-h-10 flex-1 items-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap hover:text-[var(--g-accent)] focus-visible:ring-2 focus-visible:ring-[var(--g-accent)] focus-visible:outline-none'>
            <ChevronRight
              aria-hidden='true'
              className='size-4 group-aria-expanded/details:rotate-90 motion-safe:transition-transform'
            />
            {t('Order information')}
          </CollapsibleTrigger>
          {['pending_payment', 'paid', 'scheduled', 'in_progress'].includes(
            order.status
          ) && <EditGuardianContact order={order} />}
        </div>
        <CollapsibleContent>
          <dl className='grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-x-8 gap-y-3 pt-3 text-sm'>
            {details.map((detail) => (
              <div key={detail.label} className='flex min-w-0 gap-3'>
                <dt className='w-24 shrink-0 text-[var(--g-ink-soft)]'>
                  {detail.label}
                </dt>
                <dd className='min-w-0 break-words'>{detail.value}</dd>
              </div>
            ))}
            {order.invoice_information && (
              <div className='col-span-full rounded-lg border p-4'>
                <dt className='mb-2 font-medium'>{t('Invoice information')}</dt>
                <dd className='break-words whitespace-pre-wrap'>
                  {order.invoice_information}
                </dd>
              </div>
            )}
            {order.note && (
              <div className='col-span-full flex min-w-0 gap-3'>
                <dt className='w-24 shrink-0 text-[var(--g-ink-soft)]'>
                  {t('Your note')}
                </dt>
                <dd className='min-w-0 break-words whitespace-pre-line'>
                  {order.note}
                </dd>
              </div>
            )}
          </dl>
        </CollapsibleContent>
      </Collapsible>

      {macDelivery?.structured ? (
        <MacDeliveryCard data={macDelivery.data} />
      ) : (
        order.admin_note && (
          <div className='mt-5 rounded-xl bg-[var(--g-accent-wash)] p-4'>
            <p className='flex items-center gap-2 text-sm font-medium text-[var(--g-accent)]'>
              <MessageSquareText className='size-4' aria-hidden='true' />
              {t('Message from support')}
            </p>
            <p className='mt-2 text-sm leading-6 break-words whitespace-pre-line'>
              {order.admin_note}
            </p>
          </div>
        )
      )}
    </article>
  )
}
