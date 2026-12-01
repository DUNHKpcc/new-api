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
import { Link } from '@tanstack/react-router'
import { ArrowUpRight, Menu } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ThemeSwitch } from '@/components/theme-switch'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PccAgentLogo } from '@/features/desktop-authorization/pcc-agent-logo'
import { useSystemConfig } from '@/hooks/use-system-config'
import { useAuthStore } from '@/stores/auth-store'

import { GUARDIAN_LINKS } from '../constants'

import '@/styles/guardian.css'

import { getGuardianReseller } from '../reseller-api'
import { GuardianConnectDialog } from './connect-dialog'
import { PixelField } from './pixel-field'

function useSectionLinks(resellerCode?: string) {
  const { t } = useTranslation()
  return [
    {
      to: '/guardian/services',
      search: { reseller: resellerCode },
      label: t('Claude Suite'),
    },
    {
      to: '/guardian/services',
      search: { category: 'mac_mini', reseller: resellerCode },
      label: t('Overseas Mac mini'),
    },
    { to: '/guardian/tutorial', label: t('Claude tutorial') },
    { to: '/guardian', hash: 'faq', label: t('FAQ') },
  ] as const
}

function GuardianHeader(props: { resellerCode?: string }) {
  const { t } = useTranslation()
  const [connectOpen, setConnectOpen] = useState(false)
  const user = useAuthStore((state) => state.auth.user)
  const reseller = useQuery({
    queryKey: ['guardian', 'reseller', 'self'],
    queryFn: () => getGuardianReseller(),
    enabled: !!user,
  })
  const sections = useSectionLinks(props.resellerCode)

  return (
    <header className='g-rule fixed inset-x-0 top-0 z-40 border-b bg-[color-mix(in_srgb,var(--g-paper)_88%,transparent)] backdrop-blur-md'>
      <div className='mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6 2xl:max-w-7xl'>
        <Link
          to='/guardian'
          className='group flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-1.5 text-[var(--g-ink)] transition-opacity outline-none hover:opacity-85 focus-visible:ring-3 focus-visible:ring-[var(--g-accent)]/40'
        >
          <PccAgentLogo className='size-8 transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none dark:invert' />
          <span className='g-heading text-[1.0625rem] font-semibold! tracking-tight'>
            Claude-Guardian
          </span>
        </Link>

        <nav
          aria-label={t('Page sections')}
          className='hidden items-center gap-1 lg:flex'
        >
          {sections.map((section) => (
            <Link
              key={section.label}
              to={section.to}
              search={'search' in section ? section.search : {}}
              hash={'hash' in section ? section.hash : undefined}
              activeOptions={{ exact: true, includeHash: true }}
              className='rounded-md px-3 py-1.5 text-sm text-[var(--g-ink-soft)] transition-colors hover:text-[var(--g-ink)] data-[status=active]:text-[var(--g-ink)]'
            >
              {section.label}
            </Link>
          ))}
          <button
            type='button'
            onClick={() => setConnectOpen(true)}
            className='rounded-md px-3 py-1.5 text-sm text-[var(--g-ink-soft)] transition-colors hover:text-[var(--g-ink)]'
          >
            {t('Connect to us')}
          </button>
        </nav>

        <div className='ml-auto flex items-center gap-2'>
          <Link
            to='/'
            className='hidden rounded-md px-3 py-1.5 text-sm text-[var(--g-ink-soft)] transition-colors hover:text-[var(--g-ink)] sm:inline-flex'
          >
            {t('Back to main site')}
          </Link>
          <ThemeSwitch />
          {reseller.data && (
            <Button
              variant='outline'
              className='hidden lg:inline-flex'
              render={<Link to='/guardian/reseller' />}
            >
              {t('Reseller center')}
            </Button>
          )}
          {user ? (
            <Button
              variant='outline'
              className='h-9 px-3.5'
              render={<Link to='/guardian/orders' />}
            >
              {t('My orders')}
            </Button>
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
                  className='size-9 lg:hidden'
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
              {reseller.data && (
                <DropdownMenuItem render={<Link to='/guardian/reseller' />}>
                  {t('Reseller center')}
                </DropdownMenuItem>
              )}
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
              Claude-Guardian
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
  resellerCode?: string
}) {
  return (
    <div className='guardian-root relative isolate flex min-h-svh flex-col pt-16'>
      <PixelField />
      <GuardianHeader resellerCode={props.resellerCode} />
      <main id='main-content' className='relative z-10 flex-1'>
        {props.children}
      </main>
      <div className='relative z-10'>
        <GuardianFooter />
      </div>
    </div>
  )
}
