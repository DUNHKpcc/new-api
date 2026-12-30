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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, useEffect } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { z } from 'zod'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import {
  NativeSelect,
  NativeSelectOption as Option,
} from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import type { ExternalRevenueRecord } from '@/features/revenue/types'
import { toIntlLocale } from '@/i18n/languages'
import { handleServerError } from '@/lib/handle-server-error'

import {
  getAdminOffsiteQuote,
  listAdminGuardianServices,
  registerOffsiteOrder,
} from '../../api'
import { GUARDIAN_QUERY_KEYS } from '../../constants'
import { useGuardianLabels } from '../../hooks/use-guardian-labels'
import { EMPTY_MAC_DELIVERY } from '../../lib/mac-delivery'
import {
  collectionLabel,
  deliveryPayload,
  offsiteSchema,
  type OffsiteOrderInput,
} from '../../lib/offsite'
import {
  centsToYuanInput,
  formatBeijingTimestamp,
  formatCny,
  guardianPeriodPrice,
  parseBeijingTimestampInput,
  yuanToCents,
} from '../../lib/price'
import {
  claudePlanName,
  withRenewalTier,
  renewalRequestTier,
} from '../../lib/renewal-tier'
import type {
  GuardianBillingPeriod,
  GuardianCustomerService,
} from '../../types'
import { GuardianPeriodSelector } from '../period-selector'
import { RenewalTierSelect } from '../renewal-tier-select'
import {
  guardianDialogLayout,
  guardianDialogLeft,
  guardianDialogRight,
} from './guardian-dialog-layout'
import { OffsiteCollection } from './offsite-collection'
import { OffsiteCustomer, type Buyer } from './offsite-customer'
import { PrivateDeliveryFields } from './private-delivery-fields'

export function OffsiteOrderDialog(props: {
  onStage?: (row: import('../../lib/offsite').HistoricalOrder) => void
  service?: GuardianCustomerService
  initialItemId?: number
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const labels = useGuardianLabels()
  const client = useQueryClient()
  const cs = props.service
  const [requestId] = useState(() => crypto.randomUUID())
  const [buyer, setBuyer] = useState<Buyer | undefined>(
    cs ? { id: cs.user_id, username: cs.username ?? '' } : undefined
  )
  const [productId, setProductId] = useState(cs?.service_id ?? 0)
  const [plan, setPlan] = useState('')
  const [period, setPeriod] = useState<GuardianBillingPeriod>('monthly')
  const [chosenPeriods, setPeriods] =
    useState<Record<number, GuardianBillingPeriod | undefined>>()
  const [record, setRecord] = useState<ExternalRevenueRecord>()
  const [draft, setDraft] = useState({
    data: EMPTY_MAC_DELIVERY,
    accountExpiry: '',
  })
  const [similar, setSimilar] = useState('')
  const [review, setReview] = useState<OffsiteOrderInput>()
  const form = useForm<z.infer<typeof offsiteSchema>>({
    resolver: zodResolver(offsiteSchema),
    defaultValues: {
      contact_type: 'wechat',
      contact: '',
      internal_note: '',
      source: 'wechat',
      source_label: '',
      external_order_no: '',
      amount: '',
      received_at: formatBeijingTimestamp(Date.now() / 1000).replace(' ', 'T'),
      status: props.onStage ? 'delivered' : 'paid',
      allow_similar: false,
      linked: !!props.onStage,
      renewal: !!cs,
    },
  })
  const catalog = useQuery({
    queryKey: GUARDIAN_QUERY_KEYS.adminServices,
    queryFn: listAdminGuardianServices,
    enabled: !cs,
  })
  const quote = useQuery({
    queryKey: [...GUARDIAN_QUERY_KEYS.adminCustomerServices, 'offsite', cs?.id],
    queryFn: () => getAdminOffsiteQuote(cs?.id ?? 0),
    enabled: !!cs,
  })
  const products =
    catalog.data?.filter(
      (s) => s.route === 'mac_mini' || s.renewable_account_enabled
    ) ?? []
  const product = products.find((s) => s.id === productId)
  const mac = product?.route === 'mac_mini'
  const addons = [
    ['claude_pro', 'Claude Pro', product?.claude_pro_price_cents],
    ['claude_max', 'Claude Max', product?.claude_max_price_cents],
    ['claude_ultra', 'Claude Ultra', product?.claude_ultra_price_cents],
  ] as const
  const [plans, setPlans] = useState<Record<number, string>>({})
  const entries =
    quote.data?.map((entry) => withRenewalTier(entry, plans[entry.item.id])) ??
    []
  let single = entries.length === 1 ? entries[0] : undefined
  if (props.initialItemId) {
    single = entries.find((entry) => entry.item.id === props.initialItemId)
  }
  const periods =
    chosenPeriods ??
    (single ? { [single.item.id]: single.periods[0]?.billing_period } : {})
  const selections = entries.flatMap((entry) => {
    const selected = entry.periods.find(
      (p) => p.billing_period === periods[entry.item.id]
    )
    return selected && entry.renewable && entry.item.item_type !== 'ip'
      ? [{ ...entry, selected }]
      : []
  })
  let reference = 0
  if (product) {
    reference =
      guardianPeriodPrice(product, period).total +
      (addons.find(([code]) => code === plan)?.[2] ?? 0)
  }
  if (cs) {
    reference = selections.reduce(
      (sum, row) => sum + row.selected.amount_cents,
      0
    )
  }
  const [usedQuote, setUsedQuote] = useState<number>()
  useEffect(() => {
    if (usedQuote === undefined || usedQuote === reference) return
    if (form.getValues('amount') === centsToYuanInput(usedQuote)) {
      form.setValue('amount', '')
    }
    setUsedQuote(undefined)
  }, [reference, usedQuote, form])
  const lines = selections.map(({ item, target, selected }) => {
    const current = claudePlanName(item.plan_code)
    const label =
      ['mac_account', 'finished_account'].includes(item.item_type) && current
        ? current
        : labels.itemType[item.item_type]
    const change = target ? ` → ${claudePlanName(target.plan_code)}` : ''
    return [
      label + change,
      labels.billingPeriod[selected.billing_period],
      formatCny(selected.amount_cents, locale),
      t('Expires: {{date}} (Beijing time)', {
        date: formatBeijingTimestamp(selected.recommended_expires_at),
      }),
    ].join(' · ')
  })
  const quoteText = [
    `${t('Renewal quote')} · ${cs?.title}`,
    ...lines,
    `${t('Total')} · ${formatCny(reference, locale)}`,
  ].join('\n')
  const status = form.watch('status')
  const paymentKey = JSON.stringify(
    form.watch([
      'amount',
      'received_at',
      'source',
      'external_order_no',
      'linked',
    ])
  )
  const save = useMutation({
    mutationFn: registerOffsiteOrder,
    gcTime: 0,
    retry: false,
    onSuccess: (result) => {
      toast.success(t('Offsite payment recorded'), {
        description: result.trade_no,
      })
      for (const key of ['guardian', 'revenue', 'external-revenue']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
      props.onClose()
    },
    onError: (error) => {
      setReview(undefined)
      if (
        (error.cause as { code?: string } | undefined)?.code ===
        'guardian_similar_payment'
      ) {
        setSimilar(paymentKey)
      }
      form.setValue('allow_similar', false)
      handleServerError(error, t('Failed to record payment'))
    },
  })
  const prepare = form.handleSubmit((values) => {
    if (!buyer || !productId || reference <= 0) return
    const input: OffsiteOrderInput = {
      user_id: buyer.id,
      service_id: productId,
      request_id: requestId,
      received: true,
      internal_note: values.internal_note,
      status: values.status,
    }
    if (cs) {
      input.customer_service_id = cs.id
      input.expected_reference_cents = reference
      input.items = selections.map((entry) => ({
        ...renewalRequestTier(entry),
        customer_service_item_id: entry.item.id,
        billing_period: entry.selected.billing_period,
      }))
    } else {
      input.account_plan = plan
      input.billing_period = mac ? period : ''
      input.contact = values.contact
      input.contact_type = values.contact_type
      if (values.status === 'delivered') {
        const details = deliveryPayload(draft, mac, plan)
        if (!details) {
          toast.error(t('Check delivery details and expiry dates'))
          return
        }
        Object.assign(input, details)
      }
    }
    if (values.linked) {
      if (!record) return
      input.revenue_id = record.id
      input.revenue_version = record.version
    } else {
      input.allow_similar = similar === paymentKey && values.allow_similar
      input.revenue = {
        source: values.source,
        source_label: values.source_label,
        amount_minor: String(yuanToCents(values.amount)),
        currency: 'CNY',
        external_order_no: values.external_order_no,
        occurred_at: parseBeijingTimestampInput(values.received_at) ?? 0,
        note: '',
      }
    }
    if (props.onStage && record && product) {
      if (!input.provision_items?.every((item) => item.expires_at > 0)) {
        toast.error(t('Enter all original expiry dates'))
        return
      }
      props.onStage({
        input,
        buyer: buyer.username,
        title: product.title,
        amount: Number(record.amount_minor),
      })
      return
    }
    setReview(input)
  })
  const amount = Number(
    review?.revenue?.amount_minor ?? record?.amount_minor ?? 0
  )
  let title = t('Record offsite order')
  let description = t(
    'Register a sale after receiving payment outside the platform.'
  )
  if (cs) {
    title = t('Renewal quote and payment')
    description = `${buyer?.username} #${cs.user_id} · ${cs.title} #${cs.id}`
  } else if (props.onStage) {
    title = t('Add historical order')
    description = t('Link an existing payment. No delivery email.')
  }
  const internalNote = (
    <Field>
      <FieldLabel htmlFor='staff-note'>{t('Internal note')}</FieldLabel>
      <Textarea
        id='staff-note'
        rows={2}
        maxLength={500}
        {...form.register('internal_note')}
      />
    </Field>
  )
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) props.onClose()
      }}
      title={title}
      description={description}
      {...guardianDialogLayout}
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
            onClick={() => void prepare()}
            disabled={
              !buyer ||
              !reference ||
              save.isPending ||
              (form.watch('linked') && !record)
            }
          >
            {props.onStage ? t('Add to batch') : t('Review payment')}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <section
          aria-label={cs ? t('Renewal quote') : t('Order information')}
          className={guardianDialogLeft}
        >
          {!cs && (
            <>
              <OffsiteCustomer
                buyer={buyer}
                onChange={(next) => {
                  setBuyer(next)
                  setDraft({
                    data: {
                      ...EMPTY_MAC_DELIVERY,
                      accountTier: claudePlanName(
                        plan || product?.finished_account_plan || ''
                      ),
                    },
                    accountExpiry: '',
                  })
                }}
              />
              {catalog.isError && (
                <ErrorState onRetry={() => void catalog.refetch()} />
              )}
              <Field>
                <FieldLabel htmlFor='product'>{t('Service')}</FieldLabel>
                <NativeSelect
                  id='product'
                  value={productId}
                  onChange={(e) => {
                    setProductId(Number(e.target.value))
                    setPlan('')
                    setPeriod('monthly')
                    const selected = products.find(
                      (p) => p.id === Number(e.target.value)
                    )
                    setDraft({
                      data: {
                        ...EMPTY_MAC_DELIVERY,
                        accountTier: claudePlanName(
                          selected?.finished_account_plan ?? ''
                        ),
                      },
                      accountExpiry: '',
                    })
                  }}
                >
                  <Option value={0}>{t('Choose a service')}</Option>
                  {products.map((s) => (
                    <Option key={s.id} value={s.id}>
                      {s.route === 'mac_mini'
                        ? t('Overseas Mac mini')
                        : t('Finished account')}{' '}
                      · {s.title}
                    </Option>
                  ))}
                </NativeSelect>
              </Field>
              {mac && (
                <>
                  <GuardianPeriodSelector
                    prices={product}
                    value={period}
                    onChange={setPeriod}
                    label={t('Billing period')}
                  />
                  <NativeSelect
                    aria-label={t('Account add-on')}
                    className='w-full'
                    value={plan}
                    onChange={(e) => {
                      const next = e.target.value
                      setPlan(next)
                      setDraft({
                        ...draft,
                        data: {
                          ...draft.data,
                          accountTier: claudePlanName(next),
                        },
                        accountExpiry: next ? draft.accountExpiry : '',
                      })
                    }}
                  >
                    <Option value=''>{t('No account add-on')}</Option>
                    {addons.map(([code, label, price]) =>
                      price ? (
                        <Option key={code} value={code}>
                          {label} · {formatCny(price, locale)}
                        </Option>
                      ) : null
                    )}
                  </NativeSelect>
                </>
              )}
            </>
          )}
          {cs && quote.isPending && <LoadingState />}
          {cs && quote.isError && (
            <ErrorState onRetry={() => void quote.refetch()} />
          )}
          {cs &&
            entries.map((entry) => {
              const {
                item,
                periods: prices,
                renewable,
                unavailable_reason,
              } = entry
              const value = periods[item.id]
              const selected = prices.find((p) => p.billing_period === value)
              const available = renewable && item.item_type !== 'ip'
              return (
                <div key={item.id} className='space-y-2 rounded-lg border p-3'>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <label className='flex min-w-0 items-center gap-2 text-sm'>
                      <Checkbox
                        checked={!!selected}
                        disabled={!available}
                        onCheckedChange={(checked) =>
                          setPeriods({
                            ...periods,
                            [item.id]: checked
                              ? prices[0]?.billing_period
                              : undefined,
                          })
                        }
                      />
                      <span className='break-all'>
                        {item.label} {item.resource_ref}
                      </span>
                    </label>
                    {available && selected && prices.length > 1 && (
                      <NativeSelect
                        aria-label={item.label}
                        value={value}
                        onChange={(e) =>
                          setPeriods({
                            ...periods,
                            [item.id]: e.target.value as GuardianBillingPeriod,
                          })
                        }
                      >
                        {prices.map((p) => (
                          <Option
                            key={p.billing_period}
                            value={p.billing_period}
                          >
                            {labels.billingPeriod[p.billing_period]} ·{' '}
                            {formatCny(p.amount_cents, locale)}
                          </Option>
                        ))}
                      </NativeSelect>
                    )}
                  </div>
                  {selected && (
                    <RenewalTierSelect
                      entry={entry}
                      value={entry.target?.plan_code}
                      onChange={(next) => {
                        setPlans({ ...plans, [item.id]: next })
                        setPeriods({ ...periods, [item.id]: 'monthly' })
                      }}
                    />
                  )}
                  {selected &&
                    prices.length === 1 &&
                    (entry.tiers?.length ?? 0) < 2 && (
                      <p className='text-sm'>
                        {labels.billingPeriod[selected.billing_period]} ·{' '}
                        {formatCny(selected.amount_cents, locale)}
                      </p>
                    )}
                  <p className='text-muted-foreground text-xs'>
                    {formatBeijingTimestamp(item.expires_at) ||
                      t('Expiry date pending confirmation')}{' '}
                    {selected &&
                      `→ ${formatBeijingTimestamp(selected.recommended_expires_at)}`}{' '}
                    · {t('Beijing time')}
                  </p>
                  {!available && (
                    <p className='text-muted-foreground text-xs'>
                      {unavailable_reason ||
                        t('Unavailable for offsite renewal')}
                    </p>
                  )}
                </div>
              )
            })}
          <div className='flex items-center justify-between gap-3 text-sm'>
            <span>{t('Platform reference price')}</span>
            <strong>{formatCny(reference, locale)}</strong>
          </div>
          {cs && reference > 0 && (
            <div className='flex flex-wrap gap-2'>
              <CopyButton
                size='sm'
                variant='outline'
                aria-label={t('Copy renewal quote')}
                value={quoteText}
              >
                {t('Copy renewal quote')}
              </CopyButton>
              {!form.watch('linked') && (
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  onClick={() => {
                    setUsedQuote(reference)
                    form.setValue('amount', centsToYuanInput(reference), {
                      shouldValidate: true,
                    })
                  }}
                >
                  {t('Use quoted amount')}
                </Button>
              )}
            </div>
          )}
          {!cs && internalNote}
        </section>
        <section
          aria-label={t('Payment and delivery')}
          className={guardianDialogRight}
        >
          <OffsiteCollection
            linkOnly={!!props.onStage}
            record={record}
            select={setRecord}
          />
          {similar === paymentKey && !form.watch('linked') && (
            <label className='flex items-center gap-2 text-sm'>
              <Checkbox
                checked={form.watch('allow_similar')}
                onCheckedChange={(v) => form.setValue('allow_similar', !!v)}
              />
              {t(
                'A similar payment exists. I verified that this is a separate transfer.'
              )}
            </label>
          )}
          {cs && internalNote}
          <Field>
            <FieldLabel htmlFor='offsite-next'>{t('Fulfillment')}</FieldLabel>
            <NativeSelect
              disabled={!!props.onStage}
              id='offsite-next'
              {...form.register('status')}
            >
              <Option value='paid'>
                {cs ? t('Paid, awaiting renewal') : t('Join delivery queue')}
              </Option>
              {!cs && (
                <Option value='in_progress'>{t('Start delivery now')}</Option>
              )}
              <Option value='delivered'>
                {cs ? t('Renewed, extend now') : t('Already delivered')}
              </Option>
            </NativeSelect>
          </Field>
          {status === 'delivered' && !cs && product && (
            <PrivateDeliveryFields
              historical={!!props.onStage}
              mac={mac}
              plan={plan}
              value={draft}
              onChange={setDraft}
            />
          )}
        </section>
      </FormProvider>
      <ConfirmDialog
        open={!!review}
        onOpenChange={(open) => {
          if (!open && !save.isPending) setReview(undefined)
        }}
        title={t('Confirm receipt of payment')}
        desc={
          <div className='space-y-2'>
            <p>
              {buyer?.username} #{buyer?.id} · {cs?.title || product?.title}
            </p>
            {cs && amount !== reference && (
              <p>
                {t('Platform reference price')} · {formatCny(reference, locale)}
              </p>
            )}
            {selections.map((row, i) => (
              <p key={row.item.id}>
                {row.item.label} · {lines[i]}
              </p>
            ))}
            <p>
              {review?.revenue_id && `#${review.revenue_id} · `}
              {collectionLabel(
                `external_${review?.revenue?.source ?? record?.source}`,
                t
              )}{' '}
              ·{' '}
              {formatBeijingTimestamp(
                review?.revenue?.occurred_at ?? record?.occurred_at ?? 0
              )}
            </p>
            <p className='font-medium'>
              {formatCny(amount, locale)} · {labels.status[status]}
            </p>
            <p>
              {review?.revenue_id
                ? t('Link existing revenue')
                : t(
                    'Create one external revenue entry. No online payment will be requested.'
                  )}
            </p>
          </div>
        }
        confirmText={t('Payment verified, register')}
        isLoading={save.isPending}
        handleConfirm={() => {
          if (review) save.mutate(review)
        }}
      />
    </Dialog>
  )
}
