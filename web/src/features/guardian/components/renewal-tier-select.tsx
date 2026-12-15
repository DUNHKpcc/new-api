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

import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { toIntlLocale } from '@/i18n/languages'

import { formatCny } from '../lib/price'
import { claudePlanName } from '../lib/renewal-tier'
import type { GuardianRenewalItemQuote } from '../types'

export function RenewalTierSelect({
  entry,
  value,
  onChange,
}: {
  entry: GuardianRenewalItemQuote
  value?: string
  onChange: (plan: string) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const current = entry.item.plan_code
  if (!entry.tiers || entry.tiers.length < 2) return null
  return (
    <div className='space-y-1.5'>
      <NativeSelect
        className='w-full'
        aria-label={t('Renewal tier for {{name}}', { name: entry.item.label })}
        value={value || current}
        onChange={(e) => onChange(e.target.value)}
      >
        {entry.tiers.map((tier) => (
          <NativeSelectOption key={tier.plan_code} value={tier.plan_code}>
            {tier.plan_code === current
              ? t('Keep {{tier}}', { tier: claudePlanName(current) })
              : t('Switch to {{tier}}', {
                  tier: claudePlanName(tier.plan_code),
                })}{' '}
            · {formatCny(tier.amount_cents, locale)} / {t('Month')}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {value && value !== current && (
        <p className='text-muted-foreground text-xs'>
          {t(
            'The new tier takes effect when the renewal is confirmed. The original order stays unchanged.'
          )}
        </p>
      )}
    </div>
  )
}
