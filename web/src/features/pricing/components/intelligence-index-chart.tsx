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
import { useQuery } from '@tanstack/react-query'
import { useLinkProps } from '@tanstack/react-router'
import { ArrowUpRight, CircleCheck } from 'lucide-react'
import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import aaLogo from '@/assets/brand-icons/artificial-analysis.svg'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { getIntelligenceIndex, type IntelligenceIndexModel } from '../api'
import type { FilterState } from '../hooks/use-filters'
import type { PricingModel } from '../types'

// The server refreshes the snapshot once a day. A tab may open partway
// through that day, or come back into focus after missing the refresh.
function nextIndexRefresh(updatedAt: number, since: number) {
  const day = 86_400_000
  return Math.min(day, Math.max(60_000, updatedAt * 1000 + day - since))
}

const creatorIcons: Record<string, string> = {
  Alibaba: 'Alibaba.Color',
  Amazon: 'Aws.Color',
  Anthropic: 'Anthropic',
  DeepSeek: 'DeepSeek.Color',
  Google: 'Google.Color',
  InclusionAI: 'AntGroup.Color',
  Kimi: 'Kimi.Color',
  Meta: 'Meta.Color',
  MiniMax: 'Minimax.Color',
  Mistral: 'Mistral.Color',
  NVIDIA: 'Nvidia.Color',
  OpenAI: 'OpenAI',
  SpaceXAI: 'XAI',
  StepFun: 'Stepfun',
  Tencent: 'Tencent.Color',
  Upstage: 'Upstage.Color',
  xAI: 'XAI',
  'Z.ai': 'ZAI',
}

// AA uses dashes in version numbers. Preserve every other identifier segment,
// including dates and edition names, so a different release never gets linked.
function modelKey(id: string) {
  return id
    .trim()
    .toLowerCase()
    .replaceAll(/(\d)\.(?=\d)/g, '$1-')
}

function IndexBar({
  row,
  modelId,
  ceiling,
  search,
}: {
  row: IntelligenceIndexModel
  modelId?: string
  ceiling: number
  search: FilterState
}) {
  const { t, i18n } = useTranslation()
  // Base UI attaches native hover listeners to the trigger at mount.
  // Keep the anchor as its direct ref while retaining router navigation.
  const pricingLink = useLinkProps({
    to: '/pricing/$modelId',
    params: { modelId: modelId ?? row.slug },
    search,
    preload: false,
  })
  const link = modelId
    ? pricingLink
    : {
        href: `https://artificialanalysis.ai/models/${encodeURIComponent(row.slug)}`,
        target: '_blank',
        rel: 'noopener noreferrer',
      }
  const score = formatNumber(
    Math.round(row.score),
    toIntlLocale(i18n.resolvedLanguage || i18n.language)
  )
  const label = row.name.replace(
    /\((\w+)(?:, Default Fallback)?\)$/i,
    (_, effort: string) => `(${effort.toLowerCase()})`
  )
  const icon = Object.hasOwn(creatorIcons, row.creator)
    ? creatorIcons[row.creator]
    : undefined
  const action = modelId
    ? t('View pricing for {{model}}', { model: modelId })
    : t('View on Artificial Analysis')

  return (
    <li className='min-w-0 flex-1'>
      <Tooltip trackCursorAxis='both' disableHoverablePopup>
        <TooltipTrigger
          delay={0}
          aria-label={`${row.name} · ${t('Intelligence Index')} ${score} · ${action}`}
          className='group hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-ring relative block rounded-t-sm pb-[7rem] focus-visible:outline-2 focus-visible:-outline-offset-2'
          render={<a {...link} />}
        >
          <div
            aria-hidden='true'
            className='flex h-44 items-end justify-center sm:h-56'
          >
            <span
              style={{
                height: `${(row.score / ceiling) * 100}%`,
                backgroundColor: row.color,
              }}
              className='relative flex min-h-4 w-[60%] items-center justify-center rounded-t-[4px] text-[11px] font-semibold text-white tabular-nums ring-inset text-shadow-sm group-hover:brightness-105 2xl:text-xs dark:ring-1 dark:ring-white/20'
            >
              {modelId && (
                <CircleCheck className='dark:text-background absolute -top-[19px] size-4 fill-emerald-600 text-white dark:fill-emerald-500' />
              )}
              {score}
            </span>
          </div>
          <div
            aria-hidden='true'
            className='absolute inset-x-0 bottom-[5.5rem] flex h-4 items-center justify-center text-xs font-semibold'
          >
            <div
              className={cn(
                'flex size-4 items-center justify-center',
                icon === 'Kimi.Color' && 'bg-black',
                !icon && 'rounded-sm text-[10px] text-white'
              )}
              style={icon ? undefined : { backgroundColor: row.color }}
            >
              {icon ? getLobeIcon(icon, 14) : row.creator.slice(0, 1)}
            </div>
          </div>
          <span
            aria-hidden='true'
            className={cn(
              'absolute z-[1] top-[calc(100%-5.125rem)] right-1/2 w-[5.5rem] origin-right -translate-y-1/2 -rotate-60 text-right text-[11px] leading-[1.12] text-balance [overflow-wrap:anywhere] group-hover:underline',
              modelId && 'font-semibold text-emerald-800 dark:text-emerald-300'
            )}
          >
            {label}
          </span>
        </TooltipTrigger>
        <TooltipContent
          role='tooltip'
          side='right'
          sideOffset={12}
          style={{ borderColor: row.color }}
          className='bg-popover text-popover-foreground pointer-events-none flex-col items-start gap-1 border px-3 py-2 font-sans shadow-md [&>div[aria-hidden=true]]:hidden'
        >
          <div className='flex items-center gap-1.5 font-medium'>
            {icon && (
              <div
                aria-hidden='true'
                className={cn(icon === 'Kimi.Color' && 'bg-black')}
              >
                {getLobeIcon(icon, 14)}
              </div>
            )}
            {row.name}
          </div>
          <p className='text-muted-foreground'>{row.creator}</p>
          <p>
            {t('Intelligence Index')} <strong>{score}</strong>
          </p>
          <p
            className={
              modelId
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-muted-foreground'
            }
          >
            {action}
          </p>
        </TooltipContent>
      </Tooltip>
    </li>
  )
}

export const IntelligenceIndexChart = memo(function IntelligenceIndexChart({
  models,
  search,
}: {
  models: Pick<PricingModel, 'model_name'>[]
  search: FilterState
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { data, isPending, isRefetchError } = useQuery({
    queryKey: ['pricing', 'intelligence-index'],
    queryFn: async () => {
      const response = requireServerSuccess(await getIntelligenceIndex())
      return response?.data?.models?.length ? response.data : null
    },
    staleTime: ({ state }) =>
      state.data && !state.data.stale && !state.error
        ? nextIndexRefresh(state.data.updated_at, state.dataUpdatedAt)
        : 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: ({ state }) => {
      if (state.error || !state.data || state.data.stale) {
        return state.errorUpdateCount > 1 || state.dataUpdateCount > 1
          ? 15 * 60_000
          : 60_000
      }
      return nextIndexRefresh(state.data.updated_at, Date.now())
    },
    retry: false,
    meta: { errorToast: false },
  })
  const bars = useMemo(() => {
    const exact = new Set(models.map((model) => model.model_name))
    const catalog = new Map<string, string | undefined>()
    for (const { model_name } of models) {
      const key = modelKey(model_name)
      catalog.set(key, catalog.has(key) ? undefined : model_name)
    }
    return (
      data?.models.map((row) => ({
        row,
        modelId: exact.has(row.slug)
          ? row.slug
          : catalog.get(modelKey(row.slug)),
      })) ?? []
    )
  }, [data, models])
  const available = bars.filter((bar) => bar.modelId).length
  const ceiling = Math.max(
    80,
    Math.ceil(((bars[0]?.row.score ?? 0) + 10) / 20) * 20
  )

  return (
    <Card
      data-card-hover='false'
      className='relative gap-3 px-3 pt-3 pb-1 sm:px-5 sm:pt-4 sm:pb-0'
    >
      <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-2'>
        <div className='min-w-0'>
          <h1 className='text-base font-semibold tracking-tight sm:text-lg'>
            <a
              href='https://artificialanalysis.ai/#artificial-analysis-intelligence-index-chart'
              target='_blank'
              rel='noopener noreferrer'
              className='inline-flex items-center gap-2 hover:underline'
            >
              <img src={aaLogo} alt='' width={18} height={18} />
              {t('Artificial Analysis Intelligence Index')}
              <ArrowUpRight
                className='text-muted-foreground size-4 shrink-0'
                aria-hidden='true'
              />
            </a>
          </h1>
          {data && (
            <p className='text-muted-foreground mt-0.5 text-xs'>
              {t('Top {{total}} by highest score per model', {
                total: formatNumber(bars.length, locale),
              })}{' '}
              · v{data.version}
            </p>
          )}
        </div>
        {data && (
          <div className='text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs'>
            {available > 0 && (
              <span className='inline-flex items-center gap-1.5 font-medium text-emerald-800 dark:text-emerald-300'>
                <CircleCheck
                  className='dark:text-background size-4 fill-emerald-600 text-white dark:fill-emerald-500'
                  aria-hidden='true'
                />
                {t('{{available}} available here · Select to view pricing', {
                  available: formatNumber(available, locale),
                })}
              </span>
            )}
            <span>
              {t('Last updated')}{' '}
              <time dateTime={new Date(data.updated_at * 1000).toISOString()}>
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(data.updated_at * 1000)}
              </time>
            </span>
          </div>
        )}
      </div>
      {(data?.stale || (data && isRefetchError)) && (
        <p role='status' className='text-warning text-xs'>
          {t('Refresh failed. Showing the last successful snapshot.')}
        </p>
      )}
      {isPending && <Skeleton className='h-[18rem] sm:h-[21rem]' />}
      {data && (
        <>
          <a
            className='focus:bg-popover sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10 focus:p-2'
            href='#pricing-models'
          >
            {t('Skip to model search')}
          </a>
          <div className='overflow-x-auto overflow-y-hidden overscroll-x-contain pb-2 font-sans'>
            <div className='relative min-w-[72rem] pr-1 pl-8'>
              <div
                aria-hidden='true'
                className='pointer-events-none absolute inset-x-0 top-0 flex h-44 flex-col justify-between sm:h-56'
              >
                {[0, 1, 2, 3, 4].map((line) => (
                  <div
                    key={line}
                    className='border-foreground/20 border-t border-dashed'
                  />
                ))}
              </div>
              <ol
                className='relative flex'
                aria-label={t('Artificial Analysis Intelligence Index')}
              >
                {bars.map(({ row, modelId }) => (
                  <IndexBar
                    key={row.slug}
                    row={row}
                    modelId={modelId}
                    ceiling={ceiling}
                    search={search}
                  />
                ))}
              </ol>
            </div>
          </div>
        </>
      )}
      {!data && !isPending && (
        <p className='text-muted-foreground pb-1 text-sm'>
          {t(
            'Rankings are temporarily unavailable. View the index on Artificial Analysis.'
          )}
        </p>
      )}
    </Card>
  )
})
