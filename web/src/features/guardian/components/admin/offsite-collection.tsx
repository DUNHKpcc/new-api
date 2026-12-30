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
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import type { z } from 'zod'

import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel, FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  NativeSelect,
  NativeSelectOption as Option,
} from '@/components/ui/native-select'
import { getExternalRevenue } from '@/features/revenue/api'
import type { ExternalRevenueRecord } from '@/features/revenue/types'
import { useDebounce } from '@/hooks/use-debounce'
import { formatMinorCurrency } from '@/lib/format'

import type { offsiteSchema } from '../../lib/offsite'
import { formatBeijingTimestamp } from '../../lib/price'

export function OffsiteCollection(props: {
  linkOnly?: boolean
  record?: ExternalRevenueRecord
  select: (record?: ExternalRevenueRecord) => void
}) {
  const { t } = useTranslation()

  const form = useFormContext<z.infer<typeof offsiteSchema>>()
  const {
    register,
    watch,
    formState: { errors },
  } = form
  const linked = watch('linked')
  const [keyword, setKeyword] = useState('')
  const search = useDebounce(keyword.trim(), 300)
  const [page, setPage] = useState(1)
  const records = useQuery({
    queryKey: ['revenue', 'available', search, page],
    queryFn: () =>
      getExternalRevenue({
        page,
        pageSize: 20,
        keyword: search,
        status: 'active',
      }),
    enabled: linked,
  })
  const labels = {
    wechat: t('WeChat transfer'),
    alipay: t('Alipay transfer'),
    xianyu: t('Xianyu'),
    other: t('Other'),
  }
  const choices =
    records.data?.data?.items.filter(
      (r) => !r.guardian_trade_no && r.currency === 'CNY'
    ) ?? []
  const receiptReference = props.record?.external_order_no || props.record?.note
  return (
    <section className='@container space-y-3 rounded-lg border p-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h3 className='text-sm font-medium'>{t('Offsite payment')}</h3>
        <NativeSelect
          disabled={props.linkOnly}
          aria-label={t('Payment record')}
          value={linked ? 'link' : 'new'}
          onChange={(e) => {
            props.select()
            form.setValue('linked', e.target.value === 'link')
          }}
        >
          <Option value='new'>{t('New payment record')}</Option>
          <Option value='link'>{t('Link existing revenue')}</Option>
        </NativeSelect>
      </div>
      {linked && (
        <>
          <Input
            aria-label={t('Search by transaction number or note')}
            placeholder={t('Search by transaction number or note')}
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value)
              setPage(1)
              props.select()
            }}
          />
          {records.isError && (
            <ErrorState onRetry={() => void records.refetch()} />
          )}
          <NativeSelect
            aria-label={t('External revenue')}
            className='w-full [&>select]:text-ellipsis'
            value={props.record?.id ?? ''}
            onChange={(e) =>
              props.select(choices.find((r) => r.id === Number(e.target.value)))
            }
          >
            <Option value=''>
              {records.isFetching
                ? t('Loading...')
                : t('Choose an unlinked CNY payment')}
            </Option>
            {choices.map((r) => (
              <Option key={r.id} value={r.id}>
                #{r.id} · {r.source_label || labels[r.source]} ·{' '}
                {formatMinorCurrency(r.amount_minor, r.currency)}
                {props.record?.id !== r.id && (
                  <>
                    {' · '}
                    {formatBeijingTimestamp(r.occurred_at)}
                    {(r.external_order_no || r.note) &&
                      ` · ${r.external_order_no || r.note}`}
                  </>
                )}
              </Option>
            ))}
          </NativeSelect>
          <div className='flex flex-wrap items-center justify-end gap-2'>
            {props.record && (
              <div className='text-muted-foreground min-w-0 flex-1 basis-full text-xs wrap-anywhere @xs:basis-0'>
                <p>{formatBeijingTimestamp(props.record.occurred_at)}</p>
                {receiptReference && <p>{receiptReference}</p>}
              </div>
            )}
            {[-1, 1].map((step) => (
              <Button
                type='button'
                key={step}
                size='sm'
                variant='outline'
                disabled={
                  step < 0
                    ? page === 1
                    : page * 20 >= (records.data?.data?.total ?? 0)
                }
                onClick={() => {
                  props.select()
                  setPage(page + step)
                }}
              >
                {step < 0 ? t('Previous') : t('Next')}
              </Button>
            ))}
          </div>
        </>
      )}
      {!linked && (
        <div className='grid grid-cols-1 gap-3 @min-[22rem]:grid-cols-2'>
          <Field>
            <FieldLabel htmlFor='offsite-channel'>
              {t('Payment channel')}
            </FieldLabel>
            <NativeSelect id='offsite-channel' {...register('source')}>
              {Object.entries(labels).map(([code, label]) => (
                <Option key={code} value={code}>
                  {label}
                </Option>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor='offsite-amount'>
              {t('Amount received (CNY)')}
            </FieldLabel>
            <Input
              id='offsite-amount'
              inputMode='decimal'
              placeholder='0.00'
              {...register('amount')}
            />
            {errors.amount && (
              <FieldError>
                {t('Enter a valid positive amount with up to two decimals')}
              </FieldError>
            )}
          </Field>
          {watch('source') === 'other' && (
            <Field className='@max-md:col-span-full'>
              <FieldLabel htmlFor='offsite-label'>
                {t('Source name')}
              </FieldLabel>
              <Input
                id='offsite-label'
                maxLength={64}
                {...register('source_label')}
              />
              {errors.source_label && (
                <FieldError>{t('Enter a source name')}</FieldError>
              )}
            </Field>
          )}
          <Field className='@max-md:col-span-full'>
            <FieldLabel htmlFor='offsite-date'>
              {t('Received at (Beijing time)')}
            </FieldLabel>
            <Input
              id='offsite-date'
              type='datetime-local'
              {...register('received_at')}
            />
            {errors.received_at && (
              <FieldError>
                {t('Enter a valid payment time in the past')}
              </FieldError>
            )}
          </Field>
          <Field className='@max-md:col-span-full'>
            <FieldLabel htmlFor='offsite-trade'>
              {t('External order number')}
            </FieldLabel>
            <Input
              id='offsite-trade'
              maxLength={128}
              {...register('external_order_no')}
            />
          </Field>
        </div>
      )}
    </section>
  )
}
