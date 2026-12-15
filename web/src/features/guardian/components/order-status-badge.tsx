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

import { useGuardianLabels } from '../hooks/use-guardian-labels'
import type { GuardianOrderStatus, GuardianOrder } from '../types'

const STATUS_VARIANT: Record<
  GuardianOrderStatus,
  'default' | 'secondary' | 'warning' | 'outline' | 'destructive'
> = {
  pending_payment: 'warning',
  paid: 'secondary',
  scheduled: 'secondary',
  in_progress: 'secondary',
  delivered: 'default',
  expired: 'outline',
  cancelled: 'outline',
  refunded: 'destructive',
}

export function OrderStatusBadge(props: {
  status: GuardianOrderStatus
  order?: GuardianOrder
}) {
  const labels = useGuardianLabels()
  const { t } = useTranslation()
  if (
    props.status === 'refunded' &&
    props.order?.payment_source === 'external' &&
    !props.order.actual_refund_at
  ) {
    return (
      <Badge variant='warning' className='whitespace-normal'>
        {t('Refund marked, transfer not verified')}
      </Badge>
    )
  }
  return (
    <Badge variant={STATUS_VARIANT[props.status] ?? 'outline'}>
      {labels.status[props.status] ?? props.status}
    </Badge>
  )
}
