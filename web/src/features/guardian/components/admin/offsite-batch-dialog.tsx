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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { handleServerError } from '@/lib/handle-server-error'

import { importOffsiteOrders } from '../../api'
import type { HistoricalOrder } from '../../lib/offsite'
import { formatCny, formatBeijingTimestamp } from '../../lib/price'
import {
  guardianDialogLayout,
  guardianDialogLeft,
  guardianDialogRight,
} from './guardian-dialog-layout'
import { OffsiteOrderDialog } from './offsite-order-dialog'

export function OffsiteBatchDialog(props: { onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const client = useQueryClient()
  const [rows, setRows] = useState<HistoricalOrder[]>([])
  const [adding, setAdding] = useState(false)
  const [confirm, setConfirm] = useState<'save' | 'discard'>()
  const save = useMutation({
    mutationFn: () => importOffsiteOrders(rows.map((row) => row.input)),
    retry: false,
    gcTime: 0,
    onSuccess: () => {
      toast.success(t('Historical orders registered'))
      void client.invalidateQueries({ queryKey: ['guardian'] })
      void client.invalidateQueries({ queryKey: ['revenue'] })
      props.onClose()
    },
    onError: (error) => {
      setConfirm(undefined)
      handleServerError(error, t('Batch was not saved'))
    },
  })
  function close() {
    if (save.isPending) return
    if (rows.length) setConfirm('discard')
    else props.onClose()
  }
  if (adding) {
    return (
      <OffsiteOrderDialog
        onClose={() => setAdding(false)}
        onStage={(row) => {
          if (rows.some((r) => r.input.revenue_id === row.input.revenue_id)) {
            toast.error(t('This payment is already in the batch'))
            return
          }
          setRows([...rows, row])
          setAdding(false)
        }}
      />
    )
  }
  const summary = t('Orders: {{count}} · Linked receipts: {{amount}}', {
    count: rows.length,
    amount: formatCny(
      rows.reduce((sum, row) => sum + row.amount, 0),
      locale
    ),
  })
  return (
    <Dialog
      open
      title={t('Historical orders')}
      onOpenChange={(open) => {
        if (!open) close()
      }}
      {...guardianDialogLayout}
      footer={
        <>
          <Button variant='outline' onClick={close}>
            {t('Cancel')}
          </Button>
          <Button
            disabled={!rows.length || save.isPending}
            onClick={() => setConfirm('save')}
          >
            {t('Review batch')}
          </Button>
        </>
      }
    >
      <section aria-label={t('Batch summary')} className={guardianDialogLeft}>
        <h3 className='font-medium'>{summary}</h3>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Link up to 20 delivered purchases to existing receipts. Enter the original expiry dates. All rows are saved together.'
          )}
        </p>
        <Button
          variant='outline'
          disabled={rows.length >= 20}
          onClick={() => setAdding(true)}
        >
          {t('Add historical order')}
        </Button>
      </section>
      <section
        aria-label={t('Historical orders')}
        className={guardianDialogRight}
      >
        {rows.length === 0 && (
          <p className='text-muted-foreground rounded-lg border border-dashed px-3 py-8 text-center text-sm'>
            {t('No orders yet')}
          </p>
        )}
        {rows.map((row, i) => (
          <div
            key={row.input.request_id}
            className='flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm'
          >
            <div className='min-w-0 break-words'>
              <strong>
                {i + 1}. {row.buyer} #{row.input.user_id} · {row.title}
              </strong>
              <p>
                {t('External revenue')} #{row.input.revenue_id} ·{' '}
                {formatCny(row.amount, locale)}
              </p>
              {row.input.provision_items?.map((item) => (
                <p
                  key={item.item_type}
                  className='text-muted-foreground text-xs'
                >
                  {item.item_type === 'mac_machine'
                    ? t('Overseas Mac mini')
                    : t('Account')}{' '}
                  · {formatBeijingTimestamp(item.expires_at)}
                </p>
              ))}
            </div>
            <Button
              size='sm'
              variant='ghost'
              onClick={() => setRows(rows.filter((r) => r !== row))}
            >
              {t('Remove')}
            </Button>
          </div>
        ))}
      </section>
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open) setConfirm(undefined)
        }}
        title={
          confirm === 'save' ? t('Review batch') : t('Discard unsaved orders?')
        }
        desc={summary}
        confirmText={
          confirm === 'save' ? t('Payment verified, register') : t('Discard')
        }
        destructive={confirm === 'discard'}
        isLoading={save.isPending}
        handleConfirm={() => {
          if (confirm === 'save') save.mutate()
          else props.onClose()
        }}
      />
    </Dialog>
  )
}
