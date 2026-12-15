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
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { handleServerError } from '@/lib/handle-server-error'

import { recordOffsiteRefund } from '../../api'
import {
  formatCny,
  formatBeijingTimestamp,
  parseBeijingTimestampInput,
  yuanToCents,
  centsToYuanInput,
} from '../../lib/price'
import type { AdminGuardianOrder } from '../../types'

export function OffsiteRefund(props: {
  order: AdminGuardianOrder
  onSaved: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { order } = props
  const [amount, setAmount] = useState(centsToYuanInput(order.amount_cents))
  const [when, setWhen] = useState('')
  const [proof, setProof] = useState('')
  const [confirm, setConfirm] = useState(false)
  const at = parseBeijingTimestampInput(when)
  const cents = yuanToCents(amount)
  const save = useMutation({
    mutationFn: () =>
      recordOffsiteRefund(order.id, {
        amount_cents: cents ?? 0,
        occurred_at: at ?? 0,
        evidence: proof,
      }),
    onSuccess: () => {
      toast.success(t('Refund recorded'))
      props.onSaved()
    },
    onError: (error) => handleServerError(error, t('Failed to record refund')),
  })
  if (order.actual_refund_at) {
    return (
      <p className='text-sm break-words'>
        {t('Actual refund')} ·{' '}
        {formatCny(order.actual_refund_cents ?? 0, locale)} ·{' '}
        {formatBeijingTimestamp(order.actual_refund_at)} ·{' '}
        {order.collection?.refund_evidence} · #
        {order.collection?.refund_recorded_by}
      </p>
    )
  }
  return (
    <div className='space-y-3 rounded-lg border p-3'>
      <p className='text-sm'>{t('Refund marked, transfer not verified')}</p>
      <label className='text-sm'>
        {t('Actual refund')}
        <Input
          inputMode='decimal'
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <label className='text-sm'>
        {t('Refund time (Beijing time)')}
        <Input
          type='datetime-local'
          step='1'
          value={when}
          onChange={(e) => setWhen(e.target.value)}
        />
      </label>
      <Input
        aria-label={t('Refund reference')}
        placeholder={t('Refund reference')}
        maxLength={256}
        value={proof}
        onChange={(e) => setProof(e.target.value)}
      />
      <Button
        size='sm'
        variant='outline'
        disabled={
          !proof.trim() ||
          !cents ||
          cents > order.amount_cents ||
          !at ||
          at < order.paid_at ||
          at > Date.now() / 1000
        }
        onClick={() => setConfirm(true)}
      >
        {t('Record actual refund')}
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('Record actual refund')}
        desc={t(
          'Record the completed transfer once. This does not send money or deduct gross revenue.'
        )}
        isLoading={save.isPending}
        handleConfirm={() => save.mutate()}
      />
    </div>
  )
}
