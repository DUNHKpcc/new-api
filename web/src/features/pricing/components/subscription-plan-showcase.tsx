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
import { Link } from '@tanstack/react-router'
import { Layers2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  sideDrawerContentClassName,
  sideDrawerFormClassName,
  sideDrawerHeaderClassName,
} from '@/components/drawer-layout'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import type { PlanRecord } from '@/features/subscriptions/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { SubscriptionPlanCard } from './subscription-plan-card'

export interface SubscriptionPlanShowcaseProps {
  plans: PlanRecord[]
  compact?: boolean
  isLoading?: boolean
  isAuthenticated: boolean
}

export function SubscriptionPlanShowcase(props: SubscriptionPlanShowcaseProps) {
  const { t, i18n } = useTranslation()

  if (!props.isLoading && props.plans.length === 0) {
    return null
  }

  const title = (
    <>
      <Layers2 className='size-4 shrink-0' aria-hidden='true' />
      {t('Subscription Plans')}
      {!props.isLoading && (
        <span className='text-muted-foreground text-xs font-normal tabular-nums'>
          {formatNumber(
            props.plans.length,
            toIntlLocale(i18n.resolvedLanguage || i18n.language)
          )}
        </span>
      )}
    </>
  )
  const cards = props.isLoading
    ? ['first', 'second', 'third'].map((key) => (
        <Skeleton key={key} className='h-60 w-full shrink-0 rounded-xl' />
      ))
    : props.plans.map(({ plan }) => (
        <SubscriptionPlanCard
          key={plan.id}
          plan={plan}
          source='/pricing'
          subscribeLink={
            props.isAuthenticated ? (
              <Link to='/wallet' />
            ) : (
              <Link to='/sign-in' search={{ redirect: '/wallet' }} />
            )
          }
        />
      ))

  if (props.compact) {
    return (
      <Sheet>
        <SheetTrigger
          render={
            <Button variant='outline' size='sm' className='h-10 rounded-lg' />
          }
        >
          {title}
        </SheetTrigger>
        <SheetContent
          side='right'
          className={sideDrawerContentClassName(
            'data-nested-dialog-open:brightness-90 data-nested-dialog-open:blur-xs sm:max-w-md'
          )}
        >
          <SheetHeader className={sideDrawerHeaderClassName()}>
            <SheetTitle className='flex items-center gap-2'>{title}</SheetTitle>
            <SheetDescription>
              {t('Subscribe to a plan for model access')}
            </SheetDescription>
          </SheetHeader>
          <div className={sideDrawerFormClassName('gap-3')}>{cards}</div>
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <aside
      className='sticky top-20 flex max-h-[calc(100dvh-6rem)] min-h-[min(26rem,calc(100dvh-6rem))] min-w-0 flex-col gap-4 self-stretch [contain:size]'
      aria-labelledby='pricing-subscription-plans-title'
      data-subscription-plan-showcase='true'
    >
      <h2
        id='pricing-subscription-plans-title'
        className='bg-card flex shrink-0 items-center rounded-xl border p-3 text-sm font-semibold'
      >
        <span className='flex min-h-8 items-center gap-2'>{title}</span>
      </h2>
      <div
        data-pricing-plan-grid=''
        className='hover-scrollbar grid min-h-0 auto-rows-[minmax(17rem,auto)] grid-cols-1 content-start gap-3 overflow-y-auto'
      >
        {cards}
      </div>
    </aside>
  )
}
