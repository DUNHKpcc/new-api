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
import { useTranslation } from 'react-i18next'

import { PasswordInput } from '@/components/password-input'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { serializeMacDelivery } from '../../lib/mac-delivery'
import { accountFields, type DeliveryDraft } from '../../lib/offsite'
import { MacDeliveryFields } from './mac-delivery-fields'

export function PrivateDeliveryFields(props: {
  value: DeliveryDraft
  onChange: (draft: DeliveryDraft) => void
  editing?: boolean
  historical?: boolean
  mac: boolean
  plan: string
}) {
  const { t } = useTranslation()
  const { data, accountExpiry } = props.value
  const expiryHint = props.historical
    ? t(
        'Only the customer and administrators can open these details. Enter the original expiry date for each item.'
      )
    : t(
        'Only the customer and administrators can open these details. Leave expiry blank to start the purchased term on delivery.'
      )
  return (
    <section className='space-y-3 rounded-lg border p-4'>
      <h3 className='text-sm font-medium'>{t('Private delivery')}</h3>
      <p className='text-muted-foreground text-xs'>
        {props.editing
          ? t('To change expiry dates, use the customer service record.')
          : expiryHint}
      </p>
      {props.mac && (
        <MacDeliveryFields
          value={data}
          lockExpiry={props.editing}
          onChange={(next) => props.onChange({ data: next, accountExpiry })}
          serializedLength={serializeMacDelivery(data).length}
          maxLength={2000}
        />
      )}
      {!props.mac && (
        <div className='grid gap-3 sm:grid-cols-2'>
          {accountFields.map(([key, label]) => {
            const Control = key.endsWith('Password') ? PasswordInput : Input
            const update = (value: string) =>
              props.onChange({ data: { ...data, [key]: value }, accountExpiry })
            return (
              <Field key={key}>
                <FieldLabel htmlFor={key}>{t(label)}</FieldLabel>
                {key === 'extraNote' ? (
                  <Textarea
                    id={key}
                    value={data[key]}
                    onChange={(e) => update(e.target.value)}
                  />
                ) : (
                  <Control
                    id={key}
                    value={data[key]}
                    autoComplete='off'
                    onChange={(e) => update(e.target.value)}
                  />
                )}
              </Field>
            )
          })}
        </div>
      )}
      {!props.editing && (!props.mac || props.plan) && (
        <Field>
          <FieldLabel htmlFor='private-expiry'>
            {t('Account expiry (Beijing time)')}
          </FieldLabel>
          <Input
            type='datetime-local'
            id='private-expiry'
            value={accountExpiry}
            onChange={(e) =>
              props.onChange({ data, accountExpiry: e.target.value })
            }
          />
        </Field>
      )}
    </section>
  )
}
