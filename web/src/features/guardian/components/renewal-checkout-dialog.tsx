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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import { Dialog } from '@/components/dialog'
import { PaymentMethodIcon } from '@/components/payment-method-icon'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { submitPaymentForm } from '@/features/wallet/lib/payment'
import { toIntlLocale } from '@/i18n/languages'
import { handleServerError } from '@/lib/handle-server-error'
import { useAuthStore } from '@/stores/auth-store'

import { createGuardianRenewalOrder } from '../api'
import { GUARDIAN_QUERY_KEYS } from '../constants'
import { useGuardianLabels } from '../hooks/use-guardian-labels'
import { formatBeijingTimestamp, formatCny } from '../lib/price'
import { withRenewalTier, renewalRequestTier } from '../lib/renewal-tier'
import { guardianContactSchema } from '../lib/schema'
import type {
  GuardianBillingPeriod,
  GuardianCustomerServiceRenewalQuoteResponse,
} from '../types'
import { GuardianContactFields } from './contact-fields'
import { RenewalTierSelect } from './renewal-tier-select'

const FORM_ID = 'guardian-renewal-checkout'

const renewalFormSchema = guardianContactSchema.extend({
  payment_method: z.string().min(1, 'Choose a payment method'),
  invoice_information: z
    .string()
    .trim()
    .max(2000, 'Message must be at most 2000 characters')
    .optional(),
})
type RenewalFormValues = z.infer<typeof renewalFormSchema>

export function RenewalCheckoutDialog(props: {
  data: GuardianCustomerServiceRenewalQuoteResponse
  initialItemIds?: number[]
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const labels = useGuardianLabels()
  const queryClient = useQueryClient()
  const email = useAuthStore((state) => state.auth.user?.email)
  const maskedEmail = email ? email.replace(/^(.).*(@.*)$/, '$1***$2') : ''
  const quote = props.data.quote

  const [selectedIds, setSelectedIds] = useState<number[]>(() => {
    const renewableIds = quote.items
      .filter((entry) => entry.renewable)
      .map((entry) => entry.item.id)
    if (props.initialItemIds?.length) {
      const valid = props.initialItemIds.filter((id) =>
        renewableIds.includes(id)
      )
      if (valid.length > 0) return valid
    }
    return renewableIds.slice(0, 1)
  })

  const [periods, setPeriods] = useState<Record<number, GuardianBillingPeriod>>(
    () => {
      const map: Record<number, GuardianBillingPeriod> = {}
      for (const entry of quote.items) {
        if (entry.periods[0]) {
          map[entry.item.id] = entry.periods[0].billing_period
        }
      }
      return map
    }
  )

  const [acceptedResellerConsent, setAcceptedResellerConsent] = useState(false)
  const [acceptedTerms, setAcceptedTerms] = useState('')
  const terms = quote.after_sales_terms
  const termsAccepted = !!terms && acceptedTerms === terms

  const [plans, setPlans] = useState<Record<number, string>>({})
  const quotedItems = quote.items.map((entry) =>
    withRenewalTier(entry, plans[entry.item.id])
  )
  const selectedEntries = quotedItems.filter(
    (entry) => entry.renewable && selectedIds.includes(entry.item.id)
  )
  const hasNonIP = selectedEntries.some(
    (entry) => entry.item.item_type !== 'ip'
  )
  const isResellerSettlement = !!quote.reseller_code && hasNonIP
  const needsDirectConfirmation = quote.direct_confirmation_required && hasNonIP
  const needsConsent = isResellerSettlement || needsDirectConfirmation

  const availablePayMethods = props.data.pay_methods.filter(
    (method) => !isResellerSettlement || method.type === 'alipay'
  )

  const totalCents = selectedEntries.reduce((sum, entry) => {
    const chosenPeriod =
      periods[entry.item.id] ?? entry.periods[0]?.billing_period
    const option =
      entry.periods.find((p) => p.billing_period === chosenPeriod) ??
      entry.periods[0]
    return sum + (option?.amount_cents ?? 0)
  }, 0)

  const form = useForm<RenewalFormValues>({
    resolver: zodResolver(renewalFormSchema),
    defaultValues: {
      payment_method: availablePayMethods[0]?.type ?? '',
      contact_type: quote.default_contact_type ?? 'telegram',
      contact: quote.default_contact ?? '',
      note: '',
      invoice_information: '',
    },
  })
  const errors = form.formState.errors

  let consentMode: 'direct' | 'reseller' | 'none' = 'none'
  if (needsDirectConfirmation) {
    consentMode = 'direct'
  } else if (isResellerSettlement) {
    consentMode = 'reseller'
  }
  const payMethodsKey = availablePayMethods.map((m) => m.type).join(',')

  useEffect(() => {
    const current = form.getValues('payment_method')
    const allowed = payMethodsKey ? payMethodsKey.split(',') : []
    if (!allowed.includes(current)) {
      form.setValue('payment_method', allowed[0] ?? '', {
        shouldValidate: false,
      })
    }
  }, [form, payMethodsKey])

  useEffect(() => {
    setAcceptedResellerConsent(false)
  }, [consentMode])

  const submit = useMutation({
    mutationFn: (values: RenewalFormValues) => {
      const paymentMethod = availablePayMethods.some(
        (m) => m.type === values.payment_method
      )
        ? values.payment_method
        : (availablePayMethods[0]?.type ?? values.payment_method)
      return createGuardianRenewalOrder({
        customer_service_id: quote.customer_service.id,
        items: selectedEntries.map((entry) => ({
          customer_service_item_id: entry.item.id,
          ...renewalRequestTier(entry),
          billing_period:
            periods[entry.item.id] ??
            entry.periods[0]?.billing_period ??
            'monthly',
        })),
        expected_amount_cents: totalCents,
        payment_method: paymentMethod,
        contact_type: values.contact_type,
        contact: values.contact,
        note: values.note,
        invoice_information: quote.invoice_enabled
          ? values.invoice_information || undefined
          : undefined,
        accept_after_sales_terms: termsAccepted,
        after_sales_terms: acceptedTerms,
        accept_refund_fee: isResellerSettlement && acceptedResellerConsent,
        accept_direct_renewal:
          needsDirectConfirmation && acceptedResellerConsent,
      })
    },
    onSuccess: (result) => {
      submitPaymentForm(result.pay_url, result.pay_params)
      toast.success(t('Payment page opened'))
      void queryClient.invalidateQueries({
        queryKey: GUARDIAN_QUERY_KEYS.myOrders,
      })
      void queryClient.invalidateQueries({
        queryKey: GUARDIAN_QUERY_KEYS.customerServices,
      })
      props.onClose()
    },
    onError: (error) => handleServerError(error, t('Payment request failed')),
  })

  const toggleItem = (id: number, checked: boolean) => {
    setSelectedIds((prev) =>
      checked
        ? [...new Set([...prev, id])]
        : prev.filter((itemId) => itemId !== id)
    )
  }

  const canSubmit =
    props.data.purchase_enabled &&
    selectedEntries.length > 0 &&
    totalCents > 0 &&
    availablePayMethods.length > 0 &&
    termsAccepted &&
    (!needsConsent || acceptedResellerConsent) &&
    !submit.isPending

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !submit.isPending) props.onClose()
      }}
      title={t('Renew service')}
      description={
        quote.customer_service.asset_label
          ? `${quote.customer_service.title} · ${quote.customer_service.asset_label}`
          : quote.customer_service.title
      }
      contentClassName='guardian-root max-sm:w-[calc(100vw-1.5rem)] sm:max-w-2xl lg:max-w-4xl'
      titleClassName='g-heading text-xl'
      footer={
        <>
          <Button
            variant='outline'
            onClick={props.onClose}
            disabled={submit.isPending}
          >
            {t('Cancel')}
          </Button>
          <Button type='submit' form={FORM_ID} disabled={!canSubmit}>
            {submit.isPending
              ? t('Opening payment...')
              : t('Pay {{price}}', { price: formatCny(totalCents, locale) })}
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        className='grid gap-6 lg:grid-cols-2'
        onSubmit={form.handleSubmit((values) => {
          if (canSubmit) submit.mutate(values)
        })}
      >
        <div className='space-y-4'>
          <div>
            <h3 className='text-sm font-medium'>
              {t('Select items to renew')}
            </h3>
            <p className='text-muted-foreground mt-1 text-xs'>
              {t(
                'Renew one item or combine multiple items under this service in a single payment. Expiry dates extend after admin confirmation.'
              )}
            </p>
          </div>
          <div className='space-y-3'>
            {quotedItems.map((entry) => {
              const checked = selectedIds.includes(entry.item.id)
              const currentPeriod =
                periods[entry.item.id] ?? entry.periods[0]?.billing_period
              const periodQuote =
                entry.periods.find((p) => p.billing_period === currentPeriod) ??
                entry.periods[0]
              return (
                <div
                  key={entry.item.id}
                  className='space-y-2.5 rounded-lg border p-3.5 text-sm'
                >
                  <div className='flex items-start justify-between gap-3'>
                    <label className='flex min-w-0 flex-1 cursor-pointer items-start gap-2.5'>
                      <Checkbox
                        checked={checked}
                        disabled={!entry.renewable}
                        onCheckedChange={(value) =>
                          toggleItem(entry.item.id, !!value)
                        }
                      />
                      <span className='min-w-0 flex-1 space-y-1'>
                        <span className='flex flex-wrap items-center gap-1.5 font-medium'>
                          <span>{entry.item.label}</span>
                          <Badge variant='outline' className='text-[11px]'>
                            {labels.itemType[entry.item.item_type]}
                          </Badge>
                          {entry.pass_through && (
                            <Badge variant='secondary' className='text-[11px]'>
                              {t('Platform price')}
                            </Badge>
                          )}
                        </span>
                        {entry.item.resource_ref && (
                          <span className='text-muted-foreground g-mono block text-xs'>
                            {entry.item.resource_ref}
                          </span>
                        )}
                        <span className='text-muted-foreground block text-xs'>
                          {entry.item.expires_at > 0
                            ? t('Current expiry: {{date}} (Beijing time)', {
                                date: formatBeijingTimestamp(
                                  entry.item.expires_at
                                ),
                              })
                            : t('Expiry date pending confirmation')}
                        </span>
                      </span>
                    </label>
                    {entry.renewable && periodQuote && (
                      <span className='shrink-0 font-semibold tabular-nums'>
                        {formatCny(periodQuote.amount_cents, locale)}
                      </span>
                    )}
                  </div>
                  {!entry.renewable && entry.unavailable_reason && (
                    <p className='text-muted-foreground text-xs'>
                      {entry.unavailable_reason}
                    </p>
                  )}
                  {entry.renewable && checked && entry.periods.length > 0 && (
                    <div className='space-y-2 border-t pt-2.5'>
                      <RenewalTierSelect
                        entry={entry}
                        value={entry.target?.plan_code}
                        onChange={(plan) => {
                          setPlans({ ...plans, [entry.item.id]: plan })
                          setPeriods({ ...periods, [entry.item.id]: 'monthly' })
                          setAcceptedTerms('')
                        }}
                      />
                      {(entry.periods.length > 1 ||
                        !entry.tiers ||
                        entry.tiers.length < 2) && (
                        <Field>
                          <FieldLabel
                            htmlFor={`renewal-period-${entry.item.id}`}
                            className='text-xs'
                          >
                            {t('Renewal period')}
                          </FieldLabel>
                          <NativeSelect
                            id={`renewal-period-${entry.item.id}`}
                            value={currentPeriod}
                            onChange={(event) =>
                              setPeriods((prev) => ({
                                ...prev,
                                [entry.item.id]: event.target
                                  .value as GuardianBillingPeriod,
                              }))
                            }
                          >
                            {entry.periods.map((option) => (
                              <NativeSelectOption
                                key={option.billing_period}
                                value={option.billing_period}
                              >
                                {labels.billingPeriod[option.billing_period]} ·{' '}
                                {formatCny(option.amount_cents, locale)}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        </Field>
                      )}
                      {periodQuote && (
                        <p className='text-muted-foreground text-xs'>
                          {t('Estimated new expiry: {{date}} (Beijing time)', {
                            date: formatBeijingTimestamp(
                              periodQuote.recommended_expires_at
                            ),
                          })}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {selectedEntries.length > 0 && (
            <div className='bg-muted/40 flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-sm font-semibold'>
              <span>
                {t('Selected items: {{count}}', {
                  count: selectedEntries.length,
                })}
              </span>
              <span>{formatCny(totalCents, locale)}</span>
            </div>
          )}
        </div>

        <div className='space-y-4 lg:border-l lg:pl-6'>
          {needsConsent && (
            <label className='flex items-start gap-3 rounded-lg border p-3 text-sm'>
              <Checkbox
                checked={acceptedResellerConsent}
                onCheckedChange={(v) => setAcceptedResellerConsent(!!v)}
              />
              <span>
                {needsDirectConfirmation
                  ? t(
                      'The original reseller is suspended. I agree to renew directly with the platform; future renewals will also be direct.'
                    )
                  : t(
                      'I agree that all refunds deduct the actual payment fee not returned by the channel. The platform handles delivery and support.'
                    )}
              </span>
            </label>
          )}

          {quote.invoice_enabled && (
            <Field data-invalid={!!errors.invoice_information}>
              <FieldLabel htmlFor='guardian-renewal-invoice'>
                {t('Invoice information')}
              </FieldLabel>
              <Textarea
                id='guardian-renewal-invoice'
                aria-invalid={!!errors.invoice_information}
                maxLength={2000}
                rows={3}
                placeholder={t(
                  'Enter your invoice information if you need an invoice; otherwise leave blank.'
                )}
                {...form.register('invoice_information')}
              />
              {errors.invoice_information && (
                <FieldError>
                  {t('Message must be at most 2000 characters')}
                </FieldError>
              )}
            </Field>
          )}

          <p className='text-muted-foreground text-xs'>
            {maskedEmail
              ? t('Your payment receipt will be emailed to {{email}}.', {
                  email: maskedEmail,
                })
              : t(
                  'View your receipt in My orders after payment. Bind an account email to receive it by email.'
                )}
          </p>

          <FormProvider {...form}>
            <GuardianContactFields />
          </FormProvider>

          <Field>
            <FieldLabel>{t('After-sales terms')}</FieldLabel>
            {terms ? (
              <>
                <div
                  className='max-h-36 overflow-y-auto rounded-lg border p-3 text-xs whitespace-pre-wrap'
                  tabIndex={0}
                >
                  {terms}
                </div>
                <label className='flex items-start gap-3 text-sm'>
                  <Checkbox
                    checked={termsAccepted}
                    onCheckedChange={(checked) =>
                      setAcceptedTerms(checked ? terms : '')
                    }
                  />
                  <span>
                    {t('I have read and agree to the after-sales terms')}
                  </span>
                </label>
              </>
            ) : (
              <p className='text-muted-foreground text-sm'>
                {t(
                  'After-sales terms are unavailable. Ordering is temporarily disabled.'
                )}
              </p>
            )}
          </Field>

          <Field data-invalid={!!errors.payment_method}>
            <FieldLabel id='guardian-renewal-pay-label'>
              {t('Payment method')}
            </FieldLabel>
            {availablePayMethods.length === 0 ? (
              <Alert variant='destructive'>
                <AlertDescription>
                  {isResellerSettlement
                    ? t(
                        'Alipay is required for reseller renewal orders, but no Alipay payment method is currently available.'
                      )
                    : t('No payment methods are currently available.')}
                </AlertDescription>
              </Alert>
            ) : (
              <Controller
                control={form.control}
                name='payment_method'
                render={({ field }) => (
                  <RadioGroup
                    aria-labelledby='guardian-renewal-pay-label'
                    value={
                      availablePayMethods.some((m) => m.type === field.value)
                        ? field.value
                        : (availablePayMethods[0]?.type ?? '')
                    }
                    onValueChange={(value) => field.onChange(String(value))}
                    className='grid-cols-2'
                  >
                    {availablePayMethods.map((method) => (
                      <label
                        key={method.type}
                        className='g-rule flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm has-data-checked:border-[var(--g-ink)]'
                      >
                        <RadioGroupItem value={method.type} />
                        <PaymentMethodIcon
                          type={method.type}
                          icon={method.icon}
                          color={method.color}
                          name={method.name}
                          className='size-4 shrink-0'
                        />
                        <span>{method.name || method.type}</span>
                      </label>
                    ))}
                  </RadioGroup>
                )}
              />
            )}
            {errors.payment_method && (
              <FieldError>{t(errors.payment_method.message ?? '')}</FieldError>
            )}
          </Field>
        </div>
      </form>
    </Dialog>
  )
}
