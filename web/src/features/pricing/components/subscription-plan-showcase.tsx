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
import { ArrowRight, Crown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { AccountServiceLinks } from '@/components/account-recharge-link'
import { Button } from '@/components/ui/button'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel'
import { Skeleton } from '@/components/ui/skeleton'
import type { PlanRecord } from '@/features/subscriptions/types'

import type { PricingModel } from '../types'
import { SubscriptionPlanCard } from './subscription-plan-card'

export interface SubscriptionPlanShowcaseProps {
  plans: PlanRecord[]
  isLoading?: boolean
  isAuthenticated: boolean
  models?: PricingModel[]
  quotaPerUnit?: number
  subscriptionDisplayModels?: string
}

export function SubscriptionPlanShowcase(props: SubscriptionPlanShowcaseProps) {
  const { t } = useTranslation()

  if (!props.isLoading && props.plans.length === 0) {
    return null
  }

  return (
    <section
      className='mb-5 pt-5 sm:mb-8 sm:pt-10'
      aria-labelledby='pricing-subscription-plans-title'
      data-subscription-plan-showcase='true'
    >
      <Carousel
        opts={{ align: 'start', containScroll: 'trimSnaps' }}
        aria-label={t('Subscription Plans')}
        data-subscription-plan-carousel='true'
      >
        <div className='mb-3 flex min-w-0 items-end justify-between gap-4'>
          <div className='min-w-0'>
            <div className='flex min-w-0 flex-wrap items-center gap-3'>
              <h2
                id='pricing-subscription-plans-title'
                className='flex items-center gap-2 text-base font-semibold sm:text-lg'
              >
                <Crown
                  className='text-warning size-4 shrink-0'
                  aria-hidden='true'
                />
                {t('Subscription Plans')}
              </h2>
              <AccountServiceLinks />
            </div>
            <p className='text-muted-foreground mt-1 text-xs sm:text-sm'>
              {t('Subscribe to a plan for model access')}
            </p>
          </div>
          <div className='flex shrink-0 items-center gap-2'>
            <CarouselPrevious
              className='static translate-y-0'
              aria-label={t('Previous slide')}
            />
            <CarouselNext
              className='static translate-y-0'
              aria-label={t('Next slide')}
            />
          </div>
        </div>

        <CarouselContent
          className='-ml-2.5'
          data-subscription-plan-track='true'
        >
          {props.isLoading
            ? ['first', 'second', 'third', 'fourth'].map((key) => (
                <CarouselItem
                  key={key}
                  className='basis-[68%] pl-2.5 sm:basis-1/2 md:basis-1/3 xl:basis-1/4 2xl:basis-1/5'
                >
                  <Skeleton className='h-[15rem] w-full rounded-xl' />
                </CarouselItem>
              ))
            : props.plans.map((record) => {
                const subscribeLink = props.isAuthenticated ? (
                  <Link to='/wallet' />
                ) : (
                  <Link to='/sign-in' search={{ redirect: '/wallet' }} />
                )

                return (
                  <CarouselItem
                    key={record.plan.id}
                    className='basis-[68%] pl-2.5 sm:basis-1/2 md:basis-1/3 xl:basis-1/4 2xl:basis-1/5'
                  >
                    <SubscriptionPlanCard
                      plan={record.plan}
                      models={props.models}
                      quotaPerUnit={props.quotaPerUnit}
                      subscriptionDisplayModels={
                        props.subscriptionDisplayModels
                      }
                      action={
                        <Button
                          variant='default'
                          size='sm'
                          className='bg-foreground text-background hover:bg-foreground/90 w-full justify-between rounded-lg font-semibold shadow-sm'
                          render={subscribeLink}
                        >
                          <span>{t('Subscribe Now')}</span>
                          <ArrowRight
                            data-icon='inline-end'
                            aria-hidden='true'
                          />
                        </Button>
                      }
                    />
                  </CarouselItem>
                )
              })}
        </CarouselContent>
      </Carousel>
    </section>
  )
}
