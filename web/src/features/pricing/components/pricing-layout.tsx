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
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { AccountServiceLinks } from '@/components/account-recharge-link'
import type { PlanRecord } from '@/features/subscriptions/types'
import { useMediaQuery } from '@/hooks/use-media-query'
import { cn } from '@/lib/utils'

import { SearchBar } from './search-bar'
import { SubscriptionPlanShowcase } from './subscription-plan-showcase'

export interface PricingLayoutProps {
  sidebar: ReactNode
  children: ReactNode
  plans: PlanRecord[]
  plansLoading?: boolean
  isAuthenticated: boolean
  searchInput: string
  onSearchChange: (value: string) => void
  onClearSearch: () => void
}

export function PricingLayout(props: PricingLayoutProps) {
  const { t } = useTranslation()
  const compact = useMediaQuery('(width < 64rem)')
  const hasPlans = Boolean(props.plansLoading || props.plans.length)
  const catalog = useRef<HTMLDivElement>(null)

  // The sticky plan column scrolls independently, so it cannot use a CSS
  // row subgrid. Mirror the resolved model rows, allowing long plans to grow.
  useLayoutEffect(() => {
    if (compact || !hasPlans) return
    const grid = catalog.current?.querySelector<HTMLElement>(
      '[data-pricing-model-grid]'
    )
    const list = catalog.current?.querySelector<HTMLElement>(
      '[data-pricing-plan-grid]'
    )
    if (!grid || !list) return
    const alignRows = () => {
      const rows = getComputedStyle(grid).gridTemplateRows.split(' ')
      list.style.gridTemplateRows = Array.from(list.children, (_, index) => {
        const height = rows[index] ?? rows[0]
        return height.endsWith('px') ? `minmax(${height}, auto)` : 'auto'
      }).join(' ')
    }
    alignRows()
    const observer = new ResizeObserver(alignRows)
    observer.observe(grid)
    return () => {
      observer.disconnect()
      list.style.removeProperty('grid-template-rows')
    }
  }, [compact, hasPlans, props.children, props.plans.length])

  const subscriptions = hasPlans && (
    <SubscriptionPlanShowcase
      compact={compact}
      plans={props.plans}
      isLoading={props.plansLoading}
      isAuthenticated={props.isAuthenticated}
    />
  )

  return (
    <>
      <header
        id='pricing-models'
        tabIndex={-1}
        className='flex scroll-mt-20 flex-wrap items-center gap-3 focus:outline-none'
      >
        <SearchBar
          className='min-w-0 flex-[1_1_11rem] sm:basis-80'
          value={props.searchInput}
          onChange={props.onSearchChange}
          onClear={props.onClearSearch}
          placeholder={
            compact
              ? t('Search models')
              : t('Search model name, provider, endpoint, or tag...')
          }
        />
        {compact && subscriptions}
        <AccountServiceLinks className='[&>a]:h-10 [&>a]:rounded-lg' />
      </header>
      <div
        ref={catalog}
        className={cn(
          'grid grid-cols-1 items-start gap-4',
          hasPlans
            ? 'lg:grid-cols-3 lg:gap-x-3 xl:grid-cols-[15rem_repeat(3,minmax(0,1fr))] min-[100rem]:grid-cols-[16rem_repeat(4,minmax(0,1fr))]'
            : 'xl:grid-cols-[17.5rem_minmax(0,1fr)]'
        )}
      >
        {props.sidebar}
        <main
          className={cn(
            'min-w-0 space-y-4',
            hasPlans && 'lg:col-span-2 min-[100rem]:col-span-3'
          )}
        >
          {props.children}
        </main>
        {!compact && subscriptions}
      </div>
    </>
  )
}
