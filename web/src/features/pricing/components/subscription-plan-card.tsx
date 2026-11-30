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
import { Crown, Gauge, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Card, CardContent } from '@/components/ui/card'
import {
  formatDuration,
  formatResetPeriod,
  formatSubscriptionPrice,
} from '@/features/subscriptions/lib'
import type { SubscriptionPlan } from '@/features/subscriptions/types'
import { formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { PricingModel } from '../types'
import { SubscriptionPlanEstimate } from './subscription-plan-estimate'

export interface SubscriptionPlanCardProps {
  plan: SubscriptionPlan
  models?: PricingModel[]
  quotaPerUnit?: number
  subscriptionDisplayModels?: string
  highlighted?: boolean
  badge?: ReactNode
  metaItems?: string[]
  action: ReactNode
  className?: string
}

export function SubscriptionPlanCard(props: SubscriptionPlanCardProps) {
  const { t } = useTranslation()
  const plan = props.plan
  const totalAmount = Number(plan.total_amount || 0)
  const quota = totalAmount > 0 ? formatQuota(totalAmount) : t('Unlimited')
  const metaItems = props.metaItems ?? []

  return (
    <Card
      size='sm'
      data-card-hover='false'
      data-subscription-plan-id={plan.id}
      data-subscription-plan-card='unified'
      className={cn(
        'bg-card/95 border-border/70 relative h-full min-w-0 gap-0 overflow-hidden rounded-xl border py-0 shadow-sm transition-shadow hover:shadow-md',
        props.highlighted && 'border-primary/70',
        props.className
      )}
    >
      <div className='bg-warning h-1 w-full' aria-hidden='true' />
      <CardContent className='flex flex-1 flex-col p-3.5'>
        <div className='flex min-w-0 items-start justify-between gap-2.5'>
          <div className='min-w-0'>
            <h3 className='line-clamp-2 text-base leading-snug font-semibold tracking-tight break-words'>
              {plan.title || t('Subscription Plans')}
            </h3>
            {plan.subtitle && (
              <p className='text-muted-foreground mt-0.5 line-clamp-2 text-xs leading-4 break-words'>
                {plan.subtitle}
              </p>
            )}
          </div>
          {props.badge ?? (
            <span className='bg-warning/12 text-warning flex size-7 shrink-0 items-center justify-center rounded-full'>
              <Crown className='size-3.5' aria-hidden='true' />
            </span>
          )}
        </div>

        <div className='mt-3 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5'>
          <span className='text-2xl leading-none font-semibold tracking-tight tabular-nums'>
            {formatSubscriptionPrice(plan.price_amount)}
          </span>
          <span className='text-muted-foreground text-[11px]'>
            / {formatDuration(plan, t)}
          </span>
        </div>

        <div className='border-border/60 mt-3 grid grid-cols-2 gap-3 border-y py-2.5'>
          <div className='min-w-0'>
            <span className='text-muted-foreground flex items-center gap-1 text-[11px] leading-none'>
              <Gauge className='size-3 shrink-0' aria-hidden='true' />
              <span className='truncate'>{t('Quota per reset')}</span>
            </span>
            <strong className='mt-1 block truncate text-sm font-semibold tabular-nums'>
              {quota}
            </strong>
          </div>
          <div className='min-w-0'>
            <span className='text-muted-foreground flex items-center gap-1 text-[11px] leading-none'>
              <RefreshCw className='size-3 shrink-0' aria-hidden='true' />
              <span className='truncate'>{t('Quota Reset')}</span>
            </span>
            <strong className='mt-1 block truncate text-sm font-semibold'>
              {formatResetPeriod(plan, t)}
            </strong>
          </div>
        </div>

        {metaItems.length > 0 && (
          <div
            className='border-border/60 text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 border-b py-2 text-[11px] leading-4'
            data-plan-meta='true'
          >
            {metaItems.map((label) => (
              <span key={label} className='min-w-0 break-words'>
                {label}
              </span>
            ))}
          </div>
        )}

        <SubscriptionPlanEstimate
          plan={plan}
          models={props.models}
          quotaPerUnit={props.quotaPerUnit}
          subscriptionDisplayModels={props.subscriptionDisplayModels}
        />

        <div className='mt-auto pt-3'>{props.action}</div>
      </CardContent>
    </Card>
  )
}
