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
import { ArrowUpRight } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { StaticDataTable } from '@/components/data-table'
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'

import { GUARDIAN_SERVICE_CONTAINER } from '../constants'
import { GuardianSection, SectionHeading } from './section-heading'

export function CvpDefenseGuide() {
  const { t } = useTranslation()
  const plans = [
    {
      plan: t('Pro, Max and Ultra'),
      scope: t('Only the approved individual can use it.'),
    },
    { plan: 'Team', scope: t('All members of the approved team have access.') },
    { plan: 'Enterprise', scope: t('Admins assign access by role.') },
    {
      plan: 'Claude Console (API)',
      scope: t('Admins assign access by workspace.'),
    },
  ]
  return (
    <GuardianSection
      id='cvp-defense'
      className={cn(
        GUARDIAN_SERVICE_CONTAINER,
        'py-10 [--g-accent:color-mix(in_srgb,var(--g-button)_60%,var(--g-ink))] lg:py-12'
      )}
    >
      <SectionHeading
        id='cvp-defense'
        className='mx-auto text-center'
        eyebrow='CVP · Defense Access'
        title={
          <>
            <img
              src='/images/guardian/claude-color.png'
              alt=''
              aria-hidden='true'
              width={40}
              height={40}
              className='mr-[0.28em] inline-block size-[0.95em] object-contain align-[-0.13em]'
            />
            <Trans
              t={t}
              i18nKey='Claude Mythos for blue teams'
              components={{
                brand: <span className='whitespace-nowrap' />,
                scope: <span className='whitespace-nowrap' />,
              }}
            />
          </>
        }
        lede={t(
          'Individuals and organizations can apply for defensive work such as security monitoring and incident response.'
        )}
      />
      <div className='mx-auto mt-7 max-w-3xl'>
        <StaticDataTable
          className='g-rule rounded-none border-x-0 border-y'
          tableProps={{
            'aria-labelledby': 'cvp-defense-title',
            withContainer: false,
          }}
          tableClassName='table-fixed leading-6 [&_td]:font-normal [&_td]:text-[var(--g-ink-soft)] [&_th]:whitespace-normal [&_th]:px-3 sm:[&_th]:px-5'
        >
          <TableHeader>
            <TableRow className='g-rule bg-[var(--g-paper-sunk)]'>
              <TableHead scope='col' className='w-2/5 py-2 sm:w-1/3'>
                {t('Plan or platform')}
              </TableHead>
              <TableHead scope='col' className='py-2'>
                {t('Access after approval')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className='[&>tr]:h-auto'>
            {plans.map(({ plan, scope }) => (
              <TableRow
                key={plan}
                className='g-rule bg-[var(--g-paper-raised)]'
              >
                <TableHead scope='row' className='h-auto py-3 font-semibold'>
                  {plan}
                </TableHead>
                <TableCell className='px-3 py-3 whitespace-normal sm:px-5'>
                  {scope}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </StaticDataTable>
        <div className='mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm leading-6'>
          <p className='text-[var(--g-ink-soft)]'>
            {t(
              'Anthropic reviews applications. Work for clients requires separate approval.'
            )}
          </p>
          <a
            href='https://support.claude.com/en/articles/14604842-cyber-verification-program'
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex min-h-9 items-center gap-1 font-medium text-[var(--g-accent)] underline-offset-4 hover:underline'
          >
            {t('Official documentation')}
            <ArrowUpRight aria-hidden='true' className='size-4' />
          </a>
        </div>
      </div>
    </GuardianSection>
  )
}
