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
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Mail,
  MessageSquareText,
  Monitor,
  Terminal,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { TruncatedText } from '@/components/truncated-text'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  getBeijingRemainingDays,
  resolveMacSshCommand,
  type MacDeliveryData,
} from '../lib/mac-delivery'

export function CompactValueRow(props: {
  label: string
  value: string
  mono?: boolean
}) {
  const { t } = useTranslation()

  return (
    <div className='min-w-0'>
      <dt className='text-[11px] text-[var(--g-ink-soft)]'>{props.label}</dt>
      <dd className='mt-0.5 flex min-w-0 items-center gap-1'>
        <TruncatedText
          text={props.value}
          maxWidth='max-w-full flex-1'
          className={cn(
            'text-[var(--g-ink)]',
            props.mono ? 'g-mono text-xs font-medium' : 'text-xs font-medium'
          )}
        />
        <CopyButton
          value={props.value}
          variant='ghost'
          size='icon'
          className='g-delivery-action size-6 shrink-0'
          iconClassName='size-3'
          tooltip={t('Copy')}
          aria-label={t('Copy {{label}}', { label: props.label })}
        />
      </dd>
    </div>
  )
}

export function CompactSecretRow(props: { label: string; value: string }) {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)

  return (
    <div className='min-w-0'>
      <dt className='text-[11px] text-[var(--g-ink-soft)]'>{props.label}</dt>
      <dd className='mt-0.5 flex min-w-0 items-center gap-1'>
        {visible ? (
          <TruncatedText
            text={props.value}
            maxWidth='max-w-full flex-1'
            className='g-mono text-xs font-medium text-[var(--g-ink)]'
          />
        ) : (
          <span className='g-mono flex-1 truncate text-xs font-medium text-[var(--g-ink)]'>
            ••••••••
          </span>
        )}
        <Button
          type='button'
          variant='ghost'
          size='icon'
          className='g-delivery-action size-6 shrink-0'
          aria-pressed={visible}
          aria-label={
            visible
              ? t('Hide {{label}}', { label: props.label })
              : t('Show {{label}}', { label: props.label })
          }
          onClick={() => setVisible((prev) => !prev)}
        >
          {visible ? (
            <EyeOff className='size-3' aria-hidden='true' />
          ) : (
            <Eye className='size-3' aria-hidden='true' />
          )}
        </Button>
        <CopyButton
          value={props.value}
          variant='ghost'
          size='icon'
          className='g-delivery-action size-6 shrink-0'
          iconClassName='size-3'
          tooltip={t('Copy')}
          aria-label={t('Copy {{label}}', { label: props.label })}
        />
      </dd>
    </div>
  )
}

function CompactNoteLine(props: { text: string; className?: string }) {
  return (
    <TruncatedText
      text={props.text}
      maxWidth='max-w-full'
      className={cn('text-[11px] text-[var(--g-ink-soft)]', props.className)}
    />
  )
}

function ConnectionPanel(props: { data: MacDeliveryData }) {
  const { t } = useTranslation()
  const data = props.data
  const sshCommand = resolveMacSshCommand(data)
  const hasUu = Boolean(data.uuCode || data.uuPassword)
  const hasSsh = Boolean(data.sshIp || sshCommand)
  const hasAdmin = Boolean(data.adminUser || data.adminPassword)
  if (!hasUu && !hasSsh && !hasAdmin && !data.connectionNote) return null

  return (
    <section className='space-y-2'>
      <h4 className='flex items-center gap-1.5 text-xs font-medium tracking-[0.06em] text-[var(--g-ink-soft)] uppercase'>
        <Terminal
          className='size-3.5 text-[var(--g-accent)]'
          aria-hidden='true'
        />
        {t('Connection')}
      </h4>
      <div className='grid gap-2.5 sm:grid-cols-3'>
        {hasUu && (
          <div className='g-rule space-y-2 rounded-lg border bg-[var(--g-paper)] p-3'>
            <p className='text-xs font-medium text-[var(--g-ink)]'>
              {t('UU Remote')}
            </p>
            <dl className='space-y-2'>
              {data.uuCode && (
                <CompactValueRow
                  label={t('Connection code')}
                  value={data.uuCode}
                  mono
                />
              )}
              {data.uuPassword && (
                <CompactSecretRow
                  label={t('UU Remote password')}
                  value={data.uuPassword}
                />
              )}
            </dl>
          </div>
        )}
        {hasSsh && (
          <div className='g-rule space-y-2 rounded-lg border bg-[var(--g-paper)] p-3'>
            <p className='text-xs font-medium text-[var(--g-ink)]'>SSH</p>
            <dl className='space-y-2'>
              {data.sshIp && (
                <CompactValueRow label={t('Mac IP')} value={data.sshIp} mono />
              )}
              {sshCommand && (
                <CompactValueRow
                  label={t('SSH command')}
                  value={sshCommand}
                  mono
                />
              )}
            </dl>
          </div>
        )}
        {hasAdmin && (
          <div className='g-rule space-y-2 rounded-lg border bg-[var(--g-paper)] p-3'>
            <p className='text-xs font-medium text-[var(--g-ink)]'>
              {t('Administrator')}
            </p>
            <dl className='space-y-2'>
              {data.adminUser && (
                <CompactValueRow
                  label={t('Admin account')}
                  value={data.adminUser}
                  mono
                />
              )}
              {data.adminPassword && (
                <CompactSecretRow
                  label={t('Admin password')}
                  value={data.adminPassword}
                />
              )}
            </dl>
          </div>
        )}
      </div>
      {data.connectionNote && <CompactNoteLine text={data.connectionNote} />}
    </section>
  )
}

function MachineAccountCard(props: { data: MacDeliveryData }) {
  const { t } = useTranslation()
  const data = props.data
  const hasLoginLink = Boolean(data.loginLinkAt || data.loginLinkUrl)
  const hasContent = Boolean(
    data.machineRegion ||
    data.accountTier ||
    data.claudeAccount ||
    hasLoginLink ||
    data.accountNote
  )
  if (!hasContent) return null

  return (
    <section className='g-rule flex min-w-0 flex-col gap-2.5 rounded-lg border bg-[var(--g-paper)] p-3.5'>
      <h4 className='flex items-center gap-1.5 text-xs font-medium tracking-[0.06em] text-[var(--g-ink-soft)] uppercase'>
        <Monitor
          className='size-3.5 text-[var(--g-accent)]'
          aria-hidden='true'
        />
        {t('Machine & account')}
      </h4>
      <dl className='grid gap-2.5 sm:grid-cols-2'>
        {data.machineRegion && (
          <div className='min-w-0'>
            <dt className='text-[11px] text-[var(--g-ink-soft)]'>
              {t('Machine / Region')}
            </dt>
            <dd className='mt-0.5'>
              <TruncatedText
                text={data.machineRegion}
                maxWidth='max-w-full'
                className='text-xs font-medium text-[var(--g-ink)]'
              />
            </dd>
          </div>
        )}
        {data.accountTier && (
          <div className='min-w-0'>
            <dt className='text-[11px] text-[var(--g-ink-soft)]'>
              {t('Account tier on machine')}
            </dt>
            <dd className='mt-0.5'>
              <TruncatedText
                text={data.accountTier}
                maxWidth='max-w-full'
                className='text-xs font-medium text-[var(--g-ink)]'
              />
            </dd>
          </div>
        )}
        {data.claudeAccount && (
          <div className='min-w-0 sm:col-span-2'>
            <CompactValueRow
              label={t('Claude account')}
              value={data.claudeAccount}
              mono
            />
          </div>
        )}
        {hasLoginLink && (
          <div className='min-w-0 sm:col-span-2'>
            <dt className='text-[11px] text-[var(--g-ink-soft)]'>
              {t('Latest login link')}
            </dt>
            <dd className='mt-0.5 flex min-w-0 items-center gap-1'>
              {data.loginLinkAt && (
                <TruncatedText
                  text={`${data.loginLinkAt} (${t('Beijing time')})`}
                  maxWidth='max-w-full flex-1'
                  className='g-mono text-xs text-[var(--g-ink-soft)]'
                />
              )}
              {data.loginLinkUrl && (
                <CopyButton
                  value={data.loginLinkUrl}
                  variant='ghost'
                  size='icon'
                  className='g-delivery-action size-6 shrink-0'
                  iconClassName='size-3'
                  tooltip={t('Copy login link')}
                  aria-label={t('Copy login link')}
                />
              )}
            </dd>
          </div>
        )}
      </dl>
      {data.accountNote && (
        <CompactNoteLine
          text={data.accountNote}
          className='g-rule border-t pt-2'
        />
      )}
    </section>
  )
}

function MailboxCard(props: { data: MacDeliveryData }) {
  const { t } = useTranslation()
  const data = props.data
  const hasContent = Boolean(
    data.mailUrl ||
    data.mailUser ||
    data.mailPassword ||
    data.mailExpiresAt ||
    data.mailNote
  )
  if (!hasContent) return null

  return (
    <section className='g-rule flex min-w-0 flex-col gap-2.5 rounded-lg border bg-[var(--g-paper)] p-3.5'>
      <h4 className='flex items-center gap-1.5 text-xs font-medium tracking-[0.06em] text-[var(--g-ink-soft)] uppercase'>
        <Mail className='size-3.5 text-[var(--g-accent)]' aria-hidden='true' />
        {t('Login mailbox')}
      </h4>
      <p className='flex items-center gap-1.5 rounded-md bg-[var(--g-accent-wash)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--g-accent)]'>
        <AlertTriangle className='size-3.5 shrink-0' aria-hidden='true' />
        <span>
          {t(
            'Sign in to the mailbox and read emails on the overseas Mac only.'
          )}
        </span>
      </p>
      <dl className='grid gap-2.5 sm:grid-cols-2'>
        {data.mailUrl && (
          <div className='min-w-0 sm:col-span-2'>
            <CompactValueRow
              label={t('Mailbox login URL')}
              value={data.mailUrl}
              mono
            />
          </div>
        )}
        {data.mailUser && (
          <CompactValueRow
            label={t('Mailbox username')}
            value={data.mailUser}
            mono
          />
        )}
        {data.mailPassword && (
          <CompactSecretRow
            label={t('Mailbox password')}
            value={data.mailPassword}
          />
        )}
        {data.mailExpiresAt && (
          <div className='min-w-0 sm:col-span-2'>
            <dt className='text-[11px] text-[var(--g-ink-soft)]'>
              {t('Mailbox expires at')}
            </dt>
            <dd className='mt-0.5'>
              <TruncatedText
                text={`${data.mailExpiresAt} (${t('Beijing time')})`}
                maxWidth='max-w-full'
                className='g-mono text-xs text-[var(--g-ink)]'
              />
            </dd>
          </div>
        )}
      </dl>
      {data.mailNote && (
        <CompactNoteLine
          text={data.mailNote}
          className='g-rule border-t pt-2'
        />
      )}
    </section>
  )
}

export function MacDeliveryCard(props: {
  data: MacDeliveryData
  defaultOpen?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [open, setOpen] = useState(Boolean(props.defaultOpen))
  const data = props.data
  const remainingDays = data.expiresAt
    ? getBeijingRemainingDays(data.expiresAt)
    : null

  const summarySubtitle =
    data.machineSpec ||
    [data.machineRegion, data.accountTier].filter(Boolean).join(' · ')

  let remainingLabel = ''
  if (remainingDays !== null) {
    remainingLabel =
      remainingDays > 0
        ? t('{{days}} days remaining', {
            days: formatNumber(remainingDays, locale),
          })
        : t('Expired')
  }

  return (
    <>
      <section
        aria-label={t('Mac delivery details')}
        className='g-rule mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-[var(--g-paper-sunk)]/55 px-4 py-3'
      >
        <div className='min-w-0 flex-1 space-y-1'>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='g-eyebrow'>{t('Mac delivery details')}</span>
            {data.machineId && (
              <span className='g-mono text-sm font-semibold text-[var(--g-ink)]'>
                {data.machineId}
              </span>
            )}
            {data.machineStatus && (
              <Badge className='border-transparent bg-[var(--g-accent-wash)] text-[var(--g-accent)]'>
                {data.machineStatus}
              </Badge>
            )}
            {remainingLabel && (
              <Badge
                variant='secondary'
                className='border-[var(--g-rule)] bg-[var(--g-paper-raised)] text-[var(--g-ink)]'
              >
                {remainingLabel}
              </Badge>
            )}
          </div>
          {summarySubtitle && (
            <TruncatedText
              text={summarySubtitle}
              maxWidth='max-w-full'
              className='text-xs text-[var(--g-ink-soft)]'
            />
          )}
        </div>

        <Button
          type='button'
          size='sm'
          className='h-8 shrink-0 px-3 text-xs'
          onClick={() => setOpen(true)}
        >
          {t('View delivery details')}
        </Button>
      </section>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        contentClassName='guardian-root sm:max-w-3xl'
        headerClassName='gap-1'
        title={
          <span className='flex flex-wrap items-center gap-2'>
            <span className='g-mono text-lg font-semibold text-[var(--g-ink)]'>
              {data.machineId || t('Mac delivery details')}
            </span>
            {data.machineStatus && (
              <Badge className='border-transparent bg-[var(--g-accent-wash)] text-[var(--g-accent)]'>
                {data.machineStatus}
              </Badge>
            )}
            {remainingLabel && (
              <Badge
                variant='secondary'
                className='border-[var(--g-rule)] bg-[var(--g-paper-sunk)] text-[var(--g-ink)]'
              >
                {remainingLabel}
              </Badge>
            )}
            {data.expiresAt && (
              <span className='g-mono text-xs font-normal text-[var(--g-ink-soft)]'>
                {data.expiresAt} ({t('Beijing time')})
              </span>
            )}
          </span>
        }
        description={
          summarySubtitle ? (
            <span
              title={summarySubtitle}
              className='block truncate text-xs text-[var(--g-ink-soft)]'
            >
              {summarySubtitle}
            </span>
          ) : undefined
        }
      >
        <div className='space-y-3.5'>
          <ConnectionPanel data={data} />

          <div className='grid gap-3 sm:grid-cols-2'>
            <MachineAccountCard data={data} />
            <MailboxCard data={data} />
          </div>

          {data.extraNote && (
            <div className='g-rule flex items-center gap-2 rounded-lg border bg-[var(--g-accent-wash)]/70 px-3 py-2'>
              <MessageSquareText
                className='size-3.5 shrink-0 text-[var(--g-accent)]'
                aria-hidden='true'
              />
              <TruncatedText
                text={data.extraNote}
                maxWidth='max-w-full flex-1'
                className='text-xs text-[var(--g-ink)]'
              />
            </div>
          )}
        </div>
      </Dialog>
    </>
  )
}
