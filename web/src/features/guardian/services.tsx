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
import { useNavigate } from '@tanstack/react-router'
import { gsap } from 'gsap'
import { Activity } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { SiApple } from 'react-icons/si'

import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  TabsIndicator,
} from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

import { GuardianAccountStatisticsPanel } from './account-statistics'
import { AccountSetupGuide } from './components/AccountSetupGuide'
import { CvpDefenseGuide } from './components/CvpDefenseGuide'
import { ServicesFaqSection } from './components/faq-section'
import { GuardianShell } from './components/guardian-shell'
import { MacMiniDelivery } from './components/mac-mini-delivery'
import { ServiceProcessSection } from './components/service-process-section'
import { ServicesSection } from './components/services-section'
import { GUARDIAN_SERVICE_CONTAINER } from './constants'
import type { ServiceFilter } from './lib/service-category'
import type { GuardianBillingPeriod } from './types'

function ServicesIntro(props: { macMini: boolean; accountStatus: boolean }) {
  const { t } = useTranslation()
  const macMiniRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const product = macMiniRef.current
    if (!props.macMini || !product) return

    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from(product.children, {
        autoAlpha: 0,
        y: 28,
        scale: 0.97,
        duration: 0.85,
        stagger: 0.12,
        ease: 'power3.out',
        clearProps: 'transform,opacity,visibility',
      })
    })
    return () => media.revert()
  }, [props.macMini])

  const promises = [
    t('Payment and sign-in stay with you'),
    t('No passwords in the order form'),
    t('Risky steps wait for your approval'),
  ]

  return (
    <div className='flex flex-col items-center text-center'>
      {props.accountStatus && (
        <h1
          id='services-title'
          className='g-display text-[2.25rem] sm:text-[2.75rem] lg:text-[3.25rem]'
        >
          {t('Purchased user account status')}
        </h1>
      )}
      {!props.accountStatus && (
        <h1
          id='services-title'
          className='g-display max-w-5xl text-[2.25rem] sm:text-[2.75rem] lg:text-[3.25rem]'
        >
          <span className='block'>
            {props.macMini ? (
              <Trans
                t={t}
                i18nKey='Claude on an overseas Mac mini'
                components={{
                  brand: (
                    <span className='inline-flex items-center gap-2 align-baseline whitespace-nowrap' />
                  ),
                  logo: (
                    <img
                      src='/images/guardian/claude-color.png'
                      alt=''
                      aria-hidden='true'
                      width={640}
                      height={640}
                      className='size-[0.85em] shrink-0 object-contain'
                    />
                  ),
                }}
              />
            ) : (
              t('Rather have someone do it with you?')
            )}
          </span>
          <span className='g-fade-text block'>
            {props.macMini
              ? t('Remote access. Hosted overseas.')
              : t('We set it up together, on your machine.')}
          </span>
        </h1>
      )}
      {props.macMini && (
        <div
          ref={macMiniRef}
          className='mt-8 flex w-full max-w-2xl flex-col items-center gap-4'
        >
          <p className='flex items-center gap-2 text-sm font-medium tracking-wide text-[var(--g-ink-soft)]'>
            <SiApple
              aria-hidden='true'
              className='size-4 text-[var(--g-ink)]'
            />
            <span>Mac mini M4/M6</span>
          </p>
          <img
            src='/images/guardian/mac-mini-front.jpg'
            alt='Mac mini'
            width={1048}
            height={420}
            className='g-mac-mini-cutout h-auto w-full'
            fetchPriority='high'
          />
        </div>
      )}

      {!props.accountStatus && !props.macMini && (
        <ul className='mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-[var(--g-ink-soft)]'>
          {promises.map((promise) => (
            <li key={promise} className='flex items-center gap-2'>
              <span
                aria-hidden='true'
                className='w-3 border-t border-[var(--g-accent)]'
              />
              {promise}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function GuardianServices(props: {
  openCommunity?: boolean
  filter?: ServiceFilter
  requestedBillingPeriod?: GuardianBillingPeriod
  requestedClaudeMax?: boolean
  requestedClaudePro?: boolean
  requestedClaudeUltra?: boolean
  requestedServiceId?: number
  category?: 'setup' | 'mac_mini' | 'account_status'
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const isSuite = !props.category || props.category === 'setup'
  const filter = isSuite ? props.filter : undefined
  const showSetup =
    isSuite && (!filter || filter === 'setup' || filter === 'bundle')
  const showAccount =
    props.category === 'account_status' ||
    filter === 'account' ||
    filter === 'bundle'
  const clearRequest = useCallback(() => {
    void navigate({
      to: '/guardian/services',
      search: { category: props.category, filter },
      hash: 'catalog',
      replace: true,
    })
  }, [navigate, props.category, filter])

  return (
    <GuardianShell openCommunity={props.openCommunity}>
      <section
        aria-labelledby='services-title'
        className={cn(
          GUARDIAN_SERVICE_CONTAINER,
          'flex flex-col gap-10 pt-14 lg:pt-10',
          !filter &&
            props.category !== 'account_status' &&
            'pb-14 lg:min-h-[calc(100svh-4rem)] lg:pb-10'
        )}
      >
        <Tabs
          className='gap-10'
          value={props.category ?? 'setup'}
          onValueChange={(value) => {
            void navigate({
              to: '/guardian/services',
              search: {
                category: value as 'setup' | 'mac_mini' | 'account_status',
              },
              replace: true,
            })
          }}
        >
          <TabsList
            className='g-service-tabs relative mx-auto grid w-full max-w-[27rem] grid-cols-3 gap-0.5 p-[3px] group-data-horizontal/tabs:h-auto [&_[data-slot=tabs-trigger]]:h-full [&_[data-slot=tabs-trigger]]:min-h-8 [&_[data-slot=tabs-trigger]]:min-w-0 [&_[data-slot=tabs-trigger]]:px-1 [&_[data-slot=tabs-trigger]]:py-1 [&_[data-slot=tabs-trigger]]:whitespace-normal max-sm:[&_[data-slot=tabs-trigger]]:text-xs sm:[&_[data-slot=tabs-trigger]]:px-2'
            aria-label={t('Service category')}
          >
            <TabsIndicator className='g-service-tab-indicator' />
            <TabsTrigger
              value='account_status'
              title={t('View real user account status')}
            >
              <Activity
                aria-hidden='true'
                className='hidden size-4 text-[var(--g-accent)] sm:block'
              />
              {t('Real account status')}
            </TabsTrigger>
            <TabsTrigger value='setup'>{t('Claude Suite')}</TabsTrigger>
            <TabsTrigger value='mac_mini'>{t('Overseas Mac mini')}</TabsTrigger>
          </TabsList>
          <TabsContent className='g-service-panel' value='account_status'>
            <div className='mb-10'>
              <ServicesIntro macMini={false} accountStatus />
            </div>
            <GuardianAccountStatisticsPanel />
          </TabsContent>
          {(['setup', 'mac_mini'] as const).map((category) => (
            <TabsContent
              className='g-service-panel'
              key={category}
              value={category}
            >
              <div className='mb-10'>
                <ServicesIntro
                  macMini={category === 'mac_mini'}
                  accountStatus={false}
                />
              </div>
              {category === 'mac_mini' && (
                <p className='mb-6 text-center text-sm text-[var(--g-ink-soft)]'>
                  {t(
                    'Choose a hosting plan. Hardware, location and service period are listed in each plan.'
                  )}
                </p>
              )}
              <ServicesSection
                category={category}
                filter={category === 'setup' ? filter : undefined}
                onFilterChange={(value) => {
                  void navigate({
                    to: '/guardian/services',
                    search: (prev) => ({ ...prev, filter: value }),
                    replace: true,
                    resetScroll: false,
                  })
                }}
                requestedBillingPeriod={props.requestedBillingPeriod}
                requestedClaudeMax={props.requestedClaudeMax}
                requestedClaudePro={props.requestedClaudePro}
                requestedClaudeUltra={props.requestedClaudeUltra}
                requestedServiceId={props.requestedServiceId}
                onRequestHandled={clearRequest}
              />
            </TabsContent>
          ))}
        </Tabs>
      </section>
      {showAccount && <AccountSetupGuide />}
      {filter === 'cvp' && <CvpDefenseGuide />}
      {props.category === 'mac_mini' && <MacMiniDelivery />}
      {showSetup && (
        <>
          <ServiceProcessSection
            id={filter === 'bundle' ? 'setup-process' : undefined}
            className={cn(
              GUARDIAN_SERVICE_CONTAINER,
              filter && 'py-12 lg:py-16'
            )}
          />
          <ServicesFaqSection />
        </>
      )}
    </GuardianShell>
  )
}
