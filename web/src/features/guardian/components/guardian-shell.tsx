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
import { ArrowUpRight, Menu, UserRound } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { BrandWordmark } from '@/components/new-year/BrandWordmark'
import { useNewYearStage } from '@/components/new-year/new-year'
import { NotificationPopover } from '@/components/notification-popover'
import { ThemeSwitch } from '@/components/theme-switch'
import { Button } from '@/components/ui/button'
import { ButtonGroup, ButtonGroupSeparator } from '@/components/ui/button-group'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PccAgentLogo } from '@/features/desktop-authorization/pcc-agent-logo'
import { useSystemConfig } from '@/hooks/use-system-config'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { GUARDIAN_LINKS } from '../constants'

import '@/styles/guardian.css'

import { GuardianConnectDialog } from './connect-dialog'
import { PixelField } from './pixel-field'

const accountLinkClassName =
  'flex items-center px-2.5 max-[380px]:group-has-data-[notification-entry]/header:px-1.5 transition-colors outline-none hover:bg-[var(--g-paper-sunk)] focus-visible:inset-ring-2 focus-visible:inset-ring-[var(--g-accent)] sm:px-3'

function useSectionLinks() {
  const { t } = useTranslation()
  return [
    {
      to: '/guardian/services',
      label: t('Claude Suite'),
    },
    {
      to: '/guardian/services',
      search: { category: 'mac_mini' },
      label: t('Overseas Mac mini'),
    },
    { to: '/guardian/tutorial', label: t('Claude tutorial') },
    { to: '/guardian', hash: 'faq', label: t('FAQ') },
  ] as const
}

function GuardianHeader(props: { openCommunity?: boolean }) {
  const { t } = useTranslation()
  const [connectOpen, setConnectOpen] = useState(props.openCommunity ?? false)
  const user = useAuthStore((state) => state.auth.user)
  const sections = useSectionLinks()

  return (
    <header className='g-rule fixed inset-x-0 top-0 z-40 border-b bg-[color-mix(in_srgb,var(--g-paper)_88%,transparent)] backdrop-blur-md'>
      <div className='group/header mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 max-[380px]:has-data-[notification-entry]:px-2 sm:gap-4 sm:px-6 xl:has-data-[notification-entry]:max-w-7xl 2xl:max-w-7xl'>
        <Link
          to='/guardian'
          className='group flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-1.5 text-[var(--g-ink)] transition-opacity outline-none hover:opacity-85 focus-visible:ring-3 focus-visible:ring-[var(--g-accent)]/40'
        >
          <PccAgentLogo className='size-8 transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none dark:invert' />
          <span className='g-heading text-[1.0625rem] font-semibold! tracking-tight max-[550px]:group-has-data-[notification-entry]/header:sr-only max-[480px]:sr-only'>
            <BrandWordmark>Claude-Guardian</BrandWordmark>
          </span>
        </Link>

        <nav
          aria-label={t('Page sections')}
          className='hidden items-center whitespace-nowrap xl:flex 2xl:gap-1'
        >
          {sections.map((section) => (
            <Link
              key={section.label}
              to={section.to}
              search={'search' in section ? section.search : {}}
              hash={'hash' in section ? section.hash : undefined}
              activeOptions={{ exact: true, includeHash: true }}
              className='rounded-md px-2 py-1.5 text-sm text-[var(--g-ink-soft)] transition-colors hover:text-[var(--g-ink)] data-[status=active]:text-[var(--g-ink)] 2xl:px-3'
            >
              {section.label}
            </Link>
          ))}
          <button
            type='button'
            onClick={() => setConnectOpen(true)}
            className='rounded-md px-2 py-1.5 text-sm text-[var(--g-ink-soft)] transition-colors hover:text-[var(--g-ink)] 2xl:px-3'
          >
            {t('Connect to us')}
          </button>
        </nav>

        <div className='ml-auto flex min-w-0 items-center gap-1 max-[380px]:has-data-[notification-entry]:gap-0 sm:gap-2'>
          <Link
            to='/'
            className='hidden shrink-0 rounded-md px-1.5 py-1.5 text-sm text-[var(--g-ink-soft)] transition-colors hover:text-[var(--g-ink)] sm:inline-flex sm:max-md:group-has-data-[notification-entry]/header:hidden md:px-3'
          >
            {t('Back to main site')}
          </Link>
          <NotificationPopover site='guardian' />
          <ThemeSwitch />
          {user ? (
            <ButtonGroup
              aria-label={t('Account')}
              className='h-9 min-w-0 overflow-hidden rounded-[var(--g-radius)] border border-[var(--g-rule-strong)] text-sm font-medium text-[var(--g-ink)]'
            >
              <Link
                to='/profile'
                title={user.username}
                className={cn(accountLinkClassName, 'max-w-36 min-w-0 gap-1.5')}
              >
                <UserRound
                  aria-hidden
                  className='size-4 shrink-0 text-[var(--g-ink-soft)] max-[400px]:group-has-data-[notification-entry]/header:hidden max-[360px]:hidden'
                />
                <span className='truncate'>
                  {user.username || t('Profile')}
                </span>
              </Link>
              <ButtonGroupSeparator className='bg-[var(--g-rule-strong)] data-vertical:my-2' />
              <Link
                to='/guardian/orders'
                className={cn(accountLinkClassName, 'shrink-0')}
              >
                {t('My orders')}
              </Link>
            </ButtonGroup>
          ) : (
            <Button
              className='h-9 px-3.5'
              render={
                <Link to='/sign-in' search={{ redirect: '/guardian/orders' }} />
              }
            >
              {t('Sign in')}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant='ghost'
                  size='icon'
                  className='size-9 xl:hidden'
                  aria-label={t('Open section menu')}
                />
              }
            >
              <Menu />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='guardian-root w-48'>
              {sections.map((section) => (
                <DropdownMenuItem
                  key={section.label}
                  render={
                    <Link
                      to={section.to}
                      search={'search' in section ? section.search : {}}
                      hash={'hash' in section ? section.hash : undefined}
                    />
                  }
                >
                  {section.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem onClick={() => setConnectOpen(true)}>
                {t('Connect to us')}
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link to='/' />}>
                {t('Back to main site')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <GuardianConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </header>
  )
}

function GuardianFooter() {
  const { t } = useTranslation()
  const { systemName } = useSystemConfig()
  const links = [
    { href: GUARDIAN_LINKS.repo, label: 'GitHub' },
    { href: GUARDIAN_LINKS.wiki, label: t('Wiki') },
    { href: GUARDIAN_LINKS.issues, label: t('Report an issue') },
  ]

  return (
    <footer className='g-rule border-t'>
      <div className='mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr] 2xl:max-w-7xl'>
        <div className='space-y-4'>
          <div className='flex items-center gap-2.5'>
            <PccAgentLogo className='size-7 dark:invert' />
            <span className='g-heading text-lg font-semibold! tracking-tight'>
              <BrandWordmark>Claude-Guardian</BrandWordmark>
            </span>
          </div>
          <p className='max-w-md text-sm leading-6 text-[var(--g-ink-soft)]'>
            {t(
              'Claude-Guardian is an independent open-source project licensed under GPL-3.0-only. It is not affiliated with, endorsed by or sponsored by Anthropic. Claude is a trademark of Anthropic, PBC.'
            )}
          </p>
        </div>
        <div className='flex flex-col gap-6 md:items-end'>
          <ul className='flex flex-wrap gap-x-6 gap-y-2 text-sm'>
            {links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='g-link inline-flex items-center gap-1'
                >
                  {link.label}
                  <ArrowUpRight className='size-3.5' aria-hidden='true' />
                </a>
              </li>
            ))}
            <li>
              <Link
                to='/support'
                className='g-link inline-flex items-center gap-1'
              >
                {t('Customer Service')}
                <ArrowUpRight className='size-3.5' aria-hidden='true' />
              </Link>
            </li>
          </ul>
          <Link
            to='/'
            className='text-sm text-[var(--g-ink-soft)] transition-colors hover:text-[var(--g-ink)]'
          >
            {t('Services provided through {{name}}', {
              name: systemName || t('this site'),
            })}
          </Link>
        </div>
      </div>
    </footer>
  )
}

export function GuardianShell(props: {
  children: ReactNode
  openCommunity?: boolean
}) {
  const stage = useNewYearStage()
  return (
    <div
      ref={stage}
      className='guardian-root relative isolate flex min-h-svh flex-col pt-16'
    >
      <PixelField />
      <GuardianHeader openCommunity={props.openCommunity} />
      <main id='main-content' className='relative z-10 flex-1'>
        {props.children}
      </main>
      <div className='relative z-10'>
        <GuardianFooter />
      </div>
    </div>
  )
}
