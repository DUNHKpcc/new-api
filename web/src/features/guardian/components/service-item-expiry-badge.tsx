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

import { Badge } from '@/components/ui/badge'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { getRemainingDaysFromUnix } from '../lib/price'
import type { GuardianCustomerServiceItem } from '../types'

export function ServiceItemExpiryBadge(props: {
  item: Pick<GuardianCustomerServiceItem, 'status' | 'expires_at'>
  unsetLabel?: string
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  if (props.item.status !== 'active') {
    return (
      <Badge variant='outline'>
        {props.item.status === 'paused' ? t('Paused') : t('Terminated')}
      </Badge>
    )
  }
  const days = getRemainingDaysFromUnix(props.item.expires_at)
  if (days === null) {
    return (
      <Badge variant='outline'>
        {props.unsetLabel ?? t('Expiry date pending confirmation')}
      </Badge>
    )
  }
  if (days <= 0) {
    return <Badge variant='destructive'>{t('Expired')}</Badge>
  }
  if (days <= 7) {
    return (
      <Badge className='border-transparent bg-[var(--g-accent-wash)] text-[var(--g-accent)]'>
        {t('{{days}} days remaining', { days: formatNumber(days, locale) })}
      </Badge>
    )
  }
  return (
    <Badge variant='secondary'>
      {t('{{days}} days remaining', { days: formatNumber(days, locale) })}
    </Badge>
  )
}
