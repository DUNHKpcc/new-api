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
import { Mail } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { handleServerError } from '@/lib/handle-server-error'

import {
  getAdminGuardianOrderEmails,
  sendAdminGuardianDeliveryEmail,
  sendGuardianReceipt,
} from '../../api'
import { GUARDIAN_QUERY_KEYS } from '../../constants'
import { useGuardianLabels } from '../../hooks/use-guardian-labels'
import type { GuardianOrderEmailStatus } from '../../types'
import { ReceiptLink } from '../receipt-link'

const kinds = ['receipt', 'delivery'] as const
type EmailKind = (typeof kinds)[number]

function isProcessing(state: GuardianOrderEmailStatus) {
  return ['pending', 'sending'].includes(state.email_status)
}

export function GuardianOrderEmailsPanel(props: {
  orderId: number
  paid: boolean
  renewal: boolean
}) {
  const { t } = useTranslation()
  const labels = useGuardianLabels()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<EmailKind | null>(null)
  const emails = useQuery({
    queryKey: [...GUARDIAN_QUERY_KEYS.adminOrders, props.orderId, 'emails'],
    queryFn: () => getAdminGuardianOrderEmails(props.orderId),
    enabled: open,
    refetchInterval: (query) => {
      const data = query.state.data
      if (!data || !open) return false
      let delay = Infinity
      for (const kind of kinds) {
        const state = data[kind]
        if (!state) continue
        if (isProcessing(state)) {
          delay = Math.min(delay, 15)
        } else if (state.retry_after > 0) {
          delay = Math.min(delay, state.retry_after)
        }
      }
      return Number.isFinite(delay) ? delay * 1000 : false
    },
  })
  const send = useMutation({
    mutationFn: (kind: EmailKind) =>
      kind === 'receipt'
        ? sendGuardianReceipt(props.orderId, true)
        : sendAdminGuardianDeliveryEmail(props.orderId),
    onSuccess: () => {
      toast.success(t('Order email queued'))
      setSelected(null)
    },
    onError: (error) =>
      handleServerError(error, t('Could not queue the order email')),
    onSettled: () => emails.refetch(),
  })
  const names = {
    receipt: t('Payment receipt'),
    delivery: props.renewal
      ? t('Renewal confirmation')
      : t('Delivery notification'),
  }
  const data = emails.data
  const current = selected && data?.[selected]
  return (
    <Collapsible open={open} onOpenChange={setOpen} className='space-y-3'>
      <div className='flex flex-wrap gap-2'>
        {props.paid && (
          <ReceiptLink
            orderId={props.orderId}
            admin
            size='sm'
            className='mt-0'
          />
        )}
        <CollapsibleTrigger
          render={<Button type='button' variant='outline' size='sm' />}
        >
          <Mail aria-hidden />
          {t('Order emails')}
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        {emails.isPending && <LoadingState className='min-h-20' />}
        {emails.isError && (
          <ErrorState
            className='min-h-24'
            onRetry={() => void emails.refetch()}
          />
        )}
        {emails.isSuccess && (
          <div className='divide-y rounded-lg border px-3 text-sm'>
            <div className='text-muted-foreground flex flex-wrap justify-between gap-1 py-2'>
              <span>{t('Account email')}</span>
              <span className='text-foreground break-all'>
                {data?.recipient || t('No account email')}
              </span>
            </div>
            {kinds.map((kind) => {
              const state = data?.[kind]
              if (!state) return null
              const first = ['not_requested', 'no_email'].includes(
                state.email_status
              )
              const action = first ? t('Send') : t('Resend')
              return (
                <div
                  className='flex items-center justify-between gap-2 py-2.5'
                  key={kind}
                >
                  <div className='min-w-0'>
                    <p className='font-medium'>{names[kind]}</p>
                    <p role='status' className='text-muted-foreground text-xs'>
                      {labels.emailStatus[state.email_status]}
                      {state.retry_after > 0 &&
                        !isProcessing(state) &&
                        data?.recipient && (
                          <> · {t('Please wait before resending')}</>
                        )}
                    </p>
                  </div>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    aria-label={`${action} ${names[kind].toLowerCase()}`}
                    disabled={
                      !data?.recipient ||
                      send.isPending ||
                      isProcessing(state) ||
                      state.retry_after > 0
                    }
                    onClick={() => setSelected(kind)}
                  >
                    {action}
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </CollapsibleContent>
      {selected && current && (
        <ConfirmDialog
          open
          onOpenChange={(show) => {
            if (!show) setSelected(null)
          }}
          title={names[selected]}
          desc={
            <>
              <p>
                {t('Send this email to {{email}}?', { email: data?.recipient })}
              </p>
              {current.email_status === 'uncertain' && (
                <p className='mt-2'>
                  {t(
                    'The previous email may have arrived. Resending could send a duplicate.'
                  )}
                </p>
              )}
            </>
          }
          disabled={
            !data?.recipient || isProcessing(current) || current.retry_after > 0
          }
          isLoading={send.isPending}
          confirmText={t('Send')}
          handleConfirm={() => send.mutate(selected)}
        />
      )}
    </Collapsible>
  )
}
