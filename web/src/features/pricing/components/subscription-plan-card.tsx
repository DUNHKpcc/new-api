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
import { CalendarDays } from 'lucide-react'
import { useId, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardContent, CardFooter } from '@/components/ui/card'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  formatDuration,
  formatResetPeriod,
  formatSubscriptionPrice,
} from '@/features/subscriptions/lib'
import type { SubscriptionPlan } from '@/features/subscriptions/types'
import { formatQuota } from '@/lib/format'

import { SubscriptionPlanEstimateDialog } from './subscription-plan-estimate'

export type SubscriptionPlanCardProps = {
  plan: SubscriptionPlan
  recommended?: boolean
  metaItems?: string[]
} & (
  | {
      source: '/pricing'
      subscribeLink: ReactElement
    }
  | { source: '/wallet'; onSubscribe: () => void; limitMessage?: string }
)

export function SubscriptionPlanCard(props: SubscriptionPlanCardProps) {
  const { t } = useTranslation()
  const plan = props.plan
  const title = plan.title || t('Subscription Plans')
  const headingId = useId()

  const limitMessage =
    props.source === '/wallet' ? props.limitMessage : undefined
  const subscribeLabel = limitMessage ? t('Limit Reached') : t('Subscribe Now')
  const subscribe = (
    <Button
      variant={limitMessage ? 'outline' : 'default'}
      className='min-w-24'
      aria-label={`${subscribeLabel} ${title}`}
      render={props.source === '/pricing' ? props.subscribeLink : undefined}
      onClick={props.source === '/wallet' ? props.onSubscribe : undefined}
      disabled={Boolean(limitMessage)}
    >
      {subscribeLabel}
    </Button>
  )

  let quotaLabel = t('Total Quota')
  switch (plan.quota_reset_period) {
    case 'daily':
      quotaLabel = t('Daily quota')
      break
    case 'weekly':
      quotaLabel = t('Weekly quota')
      break
    case 'monthly':
      quotaLabel = t('Monthly quota')
      break
    case 'custom':
      quotaLabel = t('Quota every {{period}}', {
        period: formatResetPeriod(plan, t),
      })
      break
  }

  return (
    <Card
      size='sm'
      role='article'
      aria-labelledby={headingId}
      data-card-hover='false'
      data-subscription-plan-id={plan.id}
      data-subscription-plan-card='unified'
      className='min-w-0 shrink-0 gap-3 max-lg:min-h-60'
    >
      <CardHeader className='flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <h3
            id={headingId}
            className='text-lg leading-tight font-semibold tracking-tight break-words'
          >
            {title}
          </h3>
          {plan.subtitle && (
            <p className='text-muted-foreground mt-1 text-[13px] leading-5 break-words'>
              {plan.subtitle}
            </p>
          )}
        </div>
        {props.recommended && (
          <Badge variant='outline'>{t('Recommended')}</Badge>
        )}
      </CardHeader>
      <CardContent className='flex flex-1 flex-col justify-center gap-3'>
        <p className='flex flex-wrap items-baseline gap-x-1.5 gap-y-1 break-words'>
          <strong className='text-[1.75rem] leading-tight font-semibold tracking-tight tabular-nums'>
            {formatSubscriptionPrice(plan.price_amount)}
          </strong>
          <span className='text-muted-foreground text-sm'>
            / {formatDuration(plan, t)}
          </span>
        </p>
        <div className='text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]'>
          <span className='inline-flex min-w-0 items-center gap-1.5'>
            <CalendarDays className='size-3.5 shrink-0' aria-hidden='true' />
            {plan.total_amount > 0 ? (
              <>
                {quotaLabel}{' '}
                <strong className='text-foreground font-semibold tabular-nums'>
                  {formatQuota(plan.total_amount)}
                </strong>
              </>
            ) : (
              t('Unlimited Quota')
            )}
          </span>
          {props.metaItems?.map((label) => (
            <span key={label} className='min-w-0 break-words'>
              {label}
            </span>
          ))}
        </div>
      </CardContent>
      <CardFooter className='mt-auto border-0 bg-transparent pt-0'>
        <div className='border-border/60 flex w-full flex-wrap items-center justify-between gap-2 border-t pt-3'>
          <SubscriptionPlanEstimateDialog plan={plan} />
          {limitMessage ? (
            <Tooltip>
              <TooltipTrigger
                render={<div tabIndex={0} aria-label={limitMessage} />}
              >
                {subscribe}
              </TooltipTrigger>
              <TooltipContent>{limitMessage}</TooltipContent>
            </Tooltip>
          ) : (
            subscribe
          )}
        </div>
      </CardFooter>
    </Card>
  )
}
