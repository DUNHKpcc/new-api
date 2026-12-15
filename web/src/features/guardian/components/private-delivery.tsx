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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { handleServerError } from '@/lib/handle-server-error'

import { getPrivateDelivery } from '../api'
import { parseMacDelivery } from '../lib/mac-delivery'
import { accountFields } from '../lib/offsite'
import {
  MacDeliveryCard,
  CompactValueRow,
  CompactSecretRow,
} from './mac-delivery-card'

export function PrivateDelivery(props: {
  orderId: number
  mac: boolean
  admin?: boolean
}) {
  const { t } = useTranslation()
  const [raw, setRaw] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  async function open() {
    setLoading(true)
    try {
      setRaw(await getPrivateDelivery(props.orderId, props.admin))
    } catch (error) {
      handleServerError(error, t('Failed to load delivery details'))
    } finally {
      setLoading(false)
    }
  }
  const { structured, data } = parseMacDelivery(raw ?? '')
  return (
    <>
      <Button
        variant='outline'
        size='sm'
        disabled={loading}
        onClick={() => void open()}
      >
        {t('View delivery details')}
      </Button>
      {raw !== null && (
        <Dialog
          open
          title={t('Delivery details')}
          onOpenChange={(v) => {
            if (!v) setRaw(null)
          }}
          contentClassName='guardian-root sm:max-w-2xl'
        >
          {!structured && (
            <p className='break-words whitespace-pre-wrap'>
              {raw || t('No delivery details available')}
            </p>
          )}
          {structured && props.mac && <MacDeliveryCard data={data} />}
          {structured && !props.mac && (
            <dl className='grid gap-4 sm:grid-cols-2'>
              {accountFields.map(([key, label]) => {
                if (!data[key]) return null
                if (key === 'extraNote') {
                  return (
                    <div key={key} className='sm:col-span-2'>
                      <dt>{t(label)}</dt>
                      <dd className='break-words whitespace-pre-wrap'>
                        {data[key]}
                      </dd>
                    </div>
                  )
                }
                const Row =
                  key.endsWith('Password') || key === 'loginLinkUrl'
                    ? CompactSecretRow
                    : CompactValueRow
                return <Row key={key} label={t(label)} value={data[key]} />
              })}
            </dl>
          )}
        </Dialog>
      )}
    </>
  )
}
