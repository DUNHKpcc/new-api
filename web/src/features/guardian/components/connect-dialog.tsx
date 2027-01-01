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
import { ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import environmentSetupQr from '@/assets/contact/qq-environment-setup.png'
import qqIcon from '@/assets/contact/qq-icon.png'
import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { Badge } from '@/components/ui/badge'
import { TelegramGroup } from '@/features/support/telegram-group'

import { GUARDIAN_QQ_GROUPS } from '../constants'

export function GuardianConnectDialog(props: {
  renewal?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const groups = [
    {
      id: 'group-2',
      label: t('Group 2'),
      number: GUARDIAN_QQ_GROUPS.second,
      full: false,
    },
    {
      id: 'group-1',
      label: t('Group 1'),
      number: GUARDIAN_QQ_GROUPS.first,
      full: true,
    },
  ]

  return (
    <Dialog
      contentClassName='guardian-root sm:max-w-lg'
      open={props.open}
      onOpenChange={props.onOpenChange}
      headerClassName='gap-1.5'
      title={
        <span className='flex flex-col gap-1.5'>
          <span className='g-eyebrow'>Connect to us</span>
          <span className='g-heading text-2xl'>
            {t('Claude & AI Community Group')}
          </span>
        </span>
      }
      description={t(
        'Join our QQ or Telegram group to discuss Claude, Codex, and AI environment setup with the community and team.'
      )}
    >
      <div className='space-y-4'>
        {props.renewal && (
          <div className='rounded-lg border p-3'>
            <p className='text-sm break-words'>{props.renewal}</p>
            <CopyButton
              value={props.renewal}
              size='sm'
              variant='outline'
              aria-label={t('Copy renewal details')}
            >
              {t('Copy renewal details')}
            </CopyButton>
          </div>
        )}
        <TelegramGroup compact />

        <figure className='g-rule rounded-xl border bg-[var(--g-paper-raised)] p-4 sm:p-5'>
          <div className='flex items-center gap-2.5'>
            <img
              src={qqIcon}
              alt=''
              aria-hidden='true'
              className='size-6 shrink-0 object-contain'
            />
            <div className='min-w-0'>
              <p className='g-mono text-[11px] font-medium tracking-[0.06em] text-[var(--g-ink-soft)] uppercase'>
                QQ
              </p>
              <p className='g-heading text-base'>
                {t('Environment Setup Exclusive Group')}
              </p>
            </div>
          </div>

          <div className='mx-auto mt-4 aspect-square w-48 overflow-hidden rounded-xl bg-white p-2 ring-1 ring-black/10 sm:w-52'>
            <img
              src={environmentSetupQr}
              alt={t('Environment setup group QR code')}
              className='size-full object-contain'
              draggable={false}
            />
          </div>

          <figcaption className='mt-3 text-center text-xs text-[var(--g-ink-soft)]'>
            {t('Scan with QQ to join the group.')}
          </figcaption>
        </figure>

        <ul className='space-y-2' aria-label={t('QQ group numbers')}>
          {groups.map((group) => (
            <li
              key={group.id}
              className='g-rule flex items-center justify-between gap-3 rounded-xl border bg-[var(--g-paper-raised)] px-3.5 py-2.5'
            >
              <div className='flex min-w-0 items-center gap-2.5'>
                <span className='text-sm font-medium text-[var(--g-ink)]'>
                  {group.label}
                </span>
                <span className='g-mono text-sm font-semibold text-[var(--g-ink)]'>
                  {group.number}
                </span>
                {group.full ? (
                  <Badge
                    variant='secondary'
                    className='border-[var(--g-rule-strong)] bg-[var(--g-paper-sunk)] text-[var(--g-ink-soft)]'
                  >
                    {t('Full')}
                  </Badge>
                ) : (
                  <Badge className='border-transparent bg-[var(--g-accent-wash)] text-[var(--g-accent)]'>
                    {t('Recommended')}
                  </Badge>
                )}
              </div>

              <CopyButton
                value={group.number}
                variant='ghost'
                size='icon'
                className='size-7'
                tooltip={t('Copy group number')}
              />
            </li>
          ))}
        </ul>

        <div className='flex justify-end'>
          <Link
            to='/support'
            onClick={() => props.onOpenChange(false)}
            className='g-link inline-flex items-center gap-1 text-sm'
          >
            {t('More support channels')}
            <ArrowUpRight className='size-3.5' aria-hidden='true' />
          </Link>
        </div>
      </div>
    </Dialog>
  )
}
