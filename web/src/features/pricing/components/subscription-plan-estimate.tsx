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
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StaticDataTable } from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  formatDuration,
  formatSubscriptionPrice,
  formatResetPeriod,
} from '@/features/subscriptions/lib'
import type { SubscriptionPlan } from '@/features/subscriptions/types'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { formatQuota } from '@/lib/format'
import { DEFAULT_CURRENCY_CONFIG } from '@/stores/system-config-store'

import { usePricingData } from '../hooks/use-pricing-data'
import {
  estimateSubscriptionTokens,
  formatEstimatedTokenCount,
  getSubscriptionResetCount,
  getSubscriptionTotalBudgetUsd,
  resolveSubscriptionDisplayModels,
} from '../lib/subscription-estimate'
import type { PricingModel } from '../types'

export function SubscriptionPlanEstimateDialog({
  plan,
}: {
  plan: SubscriptionPlan
}) {
  const { t } = useTranslation()
  const title = plan.title || t('Subscription Plans')
  const label = t('Usage estimates')
  return (
    <Dialog
      trigger={
        <Button
          variant='ghost'
          size='sm'
          aria-label={`${label} ${title}`}
          className='text-muted-foreground -ms-2'
        >
          {label}
          <ChevronRight data-icon='inline-end' aria-hidden='true' />
        </Button>
      }
      title={t('Model usage estimates')}
      description={
        <>
          {title} · {formatSubscriptionPrice(plan.price_amount)} /{' '}
          {formatDuration(plan, t)}
        </>
      }
      descriptionClassName='[overflow-wrap:anywhere]'
      contentClassName='sm:max-w-xl'
    >
      <PlanUsage plan={plan} />
    </Dialog>
  )
}

function PlanUsage({ plan }: { plan: SubscriptionPlan }) {
  const { t } = useTranslation()
  const catalog = usePricingData()
  if (catalog.isLoading) return <LoadingState />
  if (catalog.error) {
    return (
      <ErrorState
        title={t('Usage estimates are unavailable.')}
        onRetry={() => void catalog.refetch()}
      />
    )
  }
  return (
    <SubscriptionPlanEstimate
      plan={plan}
      models={catalog.models}
      quotaPerUnit={catalog.quotaPerUnit}
      subscriptionDisplayModels={catalog.subscriptionDisplayModels}
    />
  )
}

export interface SubscriptionPlanEstimateProps {
  plan: SubscriptionPlan
  models?: PricingModel[]
  quotaPerUnit?: number
  subscriptionDisplayModels?: string
}

export function SubscriptionPlanEstimate(props: SubscriptionPlanEstimateProps) {
  const { t } = useTranslation()
  const totalAmount = Number(props.plan.total_amount || 0)
  const quotaPerUnit =
    props.quotaPerUnit ?? DEFAULT_CURRENCY_CONFIG.quotaPerUnit
  const resetCount = getSubscriptionResetCount(props.plan)
  const totalBudgetUsd = getSubscriptionTotalBudgetUsd(props.plan, quotaPerUnit)
  const displayModels = resolveSubscriptionDisplayModels(
    props.subscriptionDisplayModels,
    props.models || []
  )
  const estimateRows = displayModels.map((entry) => ({
    ...entry,
    estimate: entry.model
      ? estimateSubscriptionTokens(
          props.plan,
          entry.model,
          quotaPerUnit,
          props.plan.upgrade_group
        )
      : null,
  }))

  return (
    <div className='flex min-w-0 flex-col gap-4'>
      <dl
        className='bg-muted/60 grid gap-3 rounded-lg p-3 text-sm sm:auto-cols-fr sm:grid-flow-col'
        data-subscription-total-budget={
          totalBudgetUsd === null ? 'unlimited' : totalBudgetUsd
        }
        data-subscription-reset-count={resetCount}
      >
        {props.plan.quota_reset_period !== 'never' && totalAmount > 0 && (
          <div className='flex flex-wrap items-center justify-between gap-1 sm:flex-col sm:items-start'>
            <dt className='text-muted-foreground'>{t('Quota per reset')}</dt>
            <dd className='font-medium tabular-nums'>
              {formatQuota(totalAmount)}
            </dd>
          </div>
        )}
        <div className='flex flex-wrap items-center justify-between gap-1 sm:flex-col sm:items-start'>
          <dt className='text-muted-foreground'>{t('Quota Reset')}</dt>
          <dd className='font-medium'>
            {formatResetPeriod(props.plan, t)}
            {totalAmount > 0 && resetCount > 1 && (
              <span className='text-muted-foreground font-normal'>
                {' '}
                · {t('{{count}} reset periods', { count: resetCount })}
              </span>
            )}
          </dd>
        </div>
        <div className='flex flex-wrap items-center justify-between gap-1 sm:flex-col sm:items-start'>
          <dt className='text-muted-foreground'>
            {t('Total quota over validity')}
          </dt>
          <dd className='font-semibold tabular-nums'>
            {totalBudgetUsd === null
              ? t('Unlimited')
              : formatBillingCurrencyFromUSD(totalBudgetUsd, {
                  digitsLarge: 2,
                  digitsSmall: 2,
                  abbreviate: false,
                })}
          </dd>
        </div>
      </dl>
      <section
        className='flex min-w-0 flex-col gap-3'
        data-subscription-token-estimates='true'
      >
        {estimateRows.length > 0 && (
          <p className='text-sm leading-relaxed text-balance'>
            {t(
              'All models are available. Estimates are shown for a few models as examples.'
            )}
          </p>
        )}
        <StaticDataTable
          data={estimateRows}
          getRowKey={(row) => row.name}
          tableClassName='table-fixed'
          tableProps={{ 'aria-label': t('Model usage estimates') }}
          emptyContent={t('No estimates available for this plan.')}
          columns={[
            {
              id: 'model',
              header: t('Model'),
              className: 'w-[55%] px-3',
              cellClassName:
                'px-3 py-3.5 whitespace-normal [overflow-wrap:anywhere]',
              cell: (row) => (
                <span
                  className='[overflow-wrap:anywhere] whitespace-normal'
                  data-subscription-estimate-model={row.name}
                >
                  {row.name}
                </span>
              ),
            },
            {
              id: 'tokens',
              header: t('Estimated tokens'),
              className: 'px-3 text-right whitespace-normal',
              cellClassName:
                'px-3 py-3.5 text-right font-semibold tabular-nums whitespace-normal',
              cell: ({ estimate }) => {
                if (estimate?.reason === 'ok' && estimate.tokens !== null) {
                  return `${formatEstimatedTokenCount(estimate.tokens)} ${t('tokens')}`
                }
                if (
                  estimate?.reason === 'unlimited' ||
                  estimate?.reason === 'free'
                ) {
                  return t('Unlimited')
                }
                return t('Not available')
              },
            },
          ]}
        />
        {estimateRows.length > 0 && (
          <p className='text-muted-foreground text-sm leading-relaxed'>
            {t(
              'Each estimate assumes the entire plan quota is spent on one model. Actual usage depends on input, output and cache hits.'
            )}
          </p>
        )}
      </section>
    </div>
  )
}
