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
import { useTranslation } from 'react-i18next'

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
import { useGuardianLabels } from '../hooks/use-guardian-labels'
import { GuardianSection, SectionHeading } from './section-heading'
import { ServiceProcessSection } from './service-process-section'

const photoDir = '/images/guardian/account-setup'

export function AccountSetupGuide() {
  const { t } = useTranslation()
  const labels = useGuardianLabels()
  const columns = [
    { key: 'delivery', label: t('What you get') },
    { key: 'fit', label: t('Best for') },
  ] as const
  // Each row keeps two tracks for its landscape photo and one per portrait.
  const photoRows = [
    {
      layout: 'grid-cols-2 md:grid-cols-[1.16fr_1.16fr_1fr_1fr]',
      photos: [
        {
          file: 'workstation',
          widths: [768, 1024],
          width: 1024,
          height: 768,
          label: t('Our workstation'),
          alt: t('Several MacBooks and Mac minis at the setup desk'),
        },
        {
          file: 'computers',
          widths: [432, 864],
          width: 1080,
          height: 1920,
          label: t('Mac mini computers'),
          alt: t('Two stacks of Mac minis beside a keyboard'),
        },
        {
          file: 't-mobile-store',
          widths: [432, 864],
          width: 1080,
          height: 1920,
          label: t('Home internet signup at T-Mobile'),
          alt: t('Boxed 5G gateway at the T-Mobile counter'),
        },
      ],
    },
    {
      layout:
        'grid-cols-[1.425fr_1fr] md:grid-cols-[1.34fr_1.34fr_1.425fr_1fr]',
      photos: [
        {
          file: 'gateways',
          widths: [768, 1440],
          width: 1920,
          height: 1080,
          label: t('T-Mobile 5G home gateways'),
          alt: t('Two home internet gateways after unboxing'),
        },
        {
          file: 'cards-first',
          widths: [432, 864],
          width: 949,
          height: 1024,
          label: t('Physical cards, first batch'),
          alt: t('First batch of physical cards with sensitive details masked'),
        },
        {
          file: 'cards',
          widths: [432, 636],
          width: 636,
          height: 978,
          label: t('Physical cards, second batch'),
          alt: t(
            'Second batch of physical cards with sensitive details masked'
          ),
        },
      ],
    },
  ]
  const services = [
    {
      name: labels.serviceCategory['guardian:account'],
      delivery: t(
        'A Claude account with your chosen subscription already active.'
      ),
      fit: t('Your device is ready and you only need an account.'),
    },
    {
      name: labels.serviceCategory['guardian:bundle'],
      delivery: t(
        'We set up your device and deliver an active Claude account.'
      ),
      fit: t('You want help setting up your own computer as well.'),
    },
    {
      name: labels.serviceRoute.mac_mini,
      delivery: t(
        'Remote access to a dedicated Mac mini. A Claude account is provided only if the plan includes it.'
      ),
      fit: t('You prefer a separate computer you can access remotely.'),
    },
  ]

  return (
    <>
      <GuardianSection
        id='account-photos'
        tone='sunk'
        className={cn(
          GUARDIAN_SERVICE_CONTAINER,
          'pt-10 pb-8 lg:pt-12 lg:pb-10'
        )}
      >
        <SectionHeading
          id='account-photos'
          eyebrow={t('On-site photos')}
          title={t('Where we set up Claude accounts')}
        />
        <div className='mt-6 grid gap-y-5'>
          {photoRows.map((row) => (
            <div
              key={row.layout}
              className={cn('grid gap-x-3 gap-y-5', row.layout)}
            >
              {row.photos.map((photo) => (
                <figure
                  key={photo.file}
                  className='flex min-w-0 flex-col first:col-span-2'
                >
                  <picture>
                    <source
                      type='image/webp'
                      sizes={
                        photo.width > photo.height
                          ? 'auto, (min-width: 48rem) min(54vw, 45rem), calc(100vw - 2rem)'
                          : 'auto, (min-width: 48rem) min(28vw, 24rem), 55vw'
                      }
                      srcSet={photo.widths
                        .map((w) => `${photoDir}/${photo.file}-${w}.webp ${w}w`)
                        .join(', ')}
                    />
                    <img
                      src={`${photoDir}/${photo.file}.jpg`}
                      alt={photo.alt}
                      width={photo.width}
                      height={photo.height}
                      loading='lazy'
                      decoding='async'
                      className='block h-auto w-full rounded-lg object-contain'
                    />
                  </picture>
                  <figcaption className='mt-auto pt-2 text-sm text-[var(--g-ink-soft)]'>
                    {photo.label}
                  </figcaption>
                </figure>
              ))}
            </div>
          ))}
        </div>
      </GuardianSection>

      <GuardianSection
        id='account-comparison'
        className={cn(GUARDIAN_SERVICE_CONTAINER, 'py-12 lg:py-16')}
      >
        <SectionHeading
          id='account-comparison'
          eyebrow={t('Product comparison')}
          title={t('Which service fits your needs?')}
        />
        <StaticDataTable
          className='g-rule @container mt-8 rounded-none border-x-0 border-y'
          tableProps={{
            'aria-labelledby': 'account-comparison-title',
            withContainer: false,
          }}
          tableClassName='table-fixed leading-6 [&_td]:font-normal [&_td]:text-[var(--g-ink-soft)]'
        >
          <TableHeader className='@max-2xl:sr-only'>
            <TableRow className='bg-[var(--g-paper-sunk)]'>
              <TableHead scope='col' className='w-1/5 px-4'>
                {t('Service')}
              </TableHead>
              {columns.map((column) => (
                <TableHead
                  key={column.key}
                  scope='col'
                  className='px-4 last:w-[35%]'
                >
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className='[&>tr]:h-auto'>
            {services.map((service) => (
              <TableRow
                key={service.name}
                className='bg-[var(--g-paper-raised)] @max-2xl:grid @max-2xl:gap-2 @max-2xl:p-4'
              >
                <TableHead
                  scope='row'
                  className='h-auto p-0 font-semibold whitespace-normal @2xl:px-4 @2xl:py-5'
                >
                  {service.name}
                </TableHead>
                {columns.map((column) => (
                  <TableCell
                    key={column.key}
                    className='p-0 whitespace-normal @max-2xl:grid @max-2xl:grid-cols-[5.5rem_1fr] @max-2xl:gap-x-3 @2xl:px-4 @2xl:py-5'
                  >
                    <span
                      aria-hidden='true'
                      className='text-[var(--g-ink)] @2xl:hidden'
                    >
                      {column.label}
                    </span>
                    {service[column.key]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </StaticDataTable>
      </GuardianSection>

      <ServiceProcessSection
        className={GUARDIAN_SERVICE_CONTAINER}
        title={t('How we prepare your account')}
        steps={[
          {
            title: t('Prepare the device'),
            body: t(
              'We initialize a dedicated Mac by hand and check its connection to a residential network in the US.'
            ),
          },
          {
            title: t('Register the account'),
            body: t(
              'We set up a separate mailbox on our domain for each account, test email delivery and complete the registration manually.'
            ),
          },
          {
            title: t('Activate the subscription'),
            body: t(
              'We check your choice of Pro, Max or Ultra, make the first payment with a physical card and confirm the subscription is active.'
            ),
          },
          {
            title: t('Check and deliver'),
            body: t(
              'We sign in again later to check the plan and expiry date. After delivery, open My orders and select View delivery details.'
            ),
          },
        ]}
      />
    </>
  )
}
