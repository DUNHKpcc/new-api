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
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldTitle } from '@/components/ui/field'
import { cn } from '@/lib/utils'

export function CheckoutTerms(props: {
  terms?: string
  loading?: boolean
  compact?: boolean
  accepted: boolean
  onChange: (terms: string) => void
}) {
  const { t } = useTranslation()
  const checkbox = useRef<HTMLSpanElement>(null)
  const [highlight, setHighlight] = useState(false)
  const terms = props.terms
  const invalid = !!terms && !props.accepted && highlight

  return (
    <Field data-invalid={invalid} className='[--destructive:var(--g-tier-c)]'>
      <FieldTitle className='text-foreground'>
        {t('After-sales terms')}
      </FieldTitle>
      {terms ? (
        <>
          <div
            className={cn(
              'text-foreground overflow-y-auto rounded-lg border p-3 whitespace-pre-wrap',
              props.compact ? 'max-h-36 text-xs' : 'max-h-48 text-sm'
            )}
            tabIndex={0}
          >
            {terms}
          </div>
          <label
            className='flex cursor-pointer items-start gap-3 text-sm'
            onInvalid={(event) => {
              // Base UI validates a hidden input. Focus its visible checkbox.
              event.preventDefault()
              setHighlight(true)
              checkbox.current?.focus({ preventScroll: true })
              checkbox.current?.scrollIntoView?.({ block: 'center' })
            }}
          >
            <Checkbox
              ref={checkbox}
              required
              checked={props.accepted}
              aria-invalid={invalid}
              onCheckedChange={(checked) => {
                setHighlight(false)
                props.onChange(checked ? terms : '')
              }}
            />
            <span>{t('I have read and agree to the after-sales terms')}</span>
          </label>
        </>
      ) : (
        <p className='text-muted-foreground text-sm'>
          {props.loading
            ? t('Loading...')
            : t(
                'After-sales terms are unavailable. Ordering is temporarily disabled.'
              )}
        </p>
      )}
    </Field>
  )
}
