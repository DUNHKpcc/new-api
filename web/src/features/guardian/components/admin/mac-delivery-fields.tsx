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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { PasswordInput } from '@/components/password-input'
import { TruncatedText } from '@/components/truncated-text'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import {
  hasStructuredMacDeliveryFields,
  resolveMacSshCommand,
  type MacDeliveryData,
} from '../../lib/mac-delivery'

function MacDeliveryTabForm(props: {
  value: MacDeliveryData
  lockExpiry?: boolean
  onChange: (next: MacDeliveryData) => void
  serializedLength: number
  maxLength: number
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const value = props.value
  const tooLong = props.serializedLength > props.maxLength
  const derivedSsh = resolveMacSshCommand({
    sshCommand: '',
    adminUser: value.adminUser,
    sshIp: value.sshIp,
  })

  const update = (key: keyof MacDeliveryData, nextValue: string) => {
    props.onChange({ ...value, [key]: nextValue })
  }

  return (
    <div className='space-y-3'>
      <div className='flex items-center justify-between gap-2'>
        <p className='text-muted-foreground text-xs'>
          {t(
            'Structured delivery fields shown on the customer order page. Empty fields are hidden.'
          )}
        </p>
        <span
          className={
            tooLong
              ? 'text-destructive shrink-0 font-mono text-xs'
              : 'text-muted-foreground shrink-0 font-mono text-xs'
          }
        >
          {formatNumber(props.serializedLength, locale)} /{' '}
          {formatNumber(props.maxLength, locale)}
        </span>
      </div>

      <Tabs defaultValue='connection' className='space-y-3'>
        <TabsList className='w-full sm:w-auto'>
          <TabsTrigger value='connection'>
            {t('Machine & connection')}
          </TabsTrigger>
          <TabsTrigger value='account'>{t('Machine & account')}</TabsTrigger>
          <TabsTrigger value='mailbox'>{t('Login mailbox')}</TabsTrigger>
        </TabsList>

        <TabsContent value='connection' className='space-y-3'>
          <div className='grid gap-3 sm:grid-cols-3'>
            <Field>
              <FieldLabel htmlFor='mac-delivery-id'>
                {t('Machine ID')}
              </FieldLabel>
              <Input
                id='mac-delivery-id'
                placeholder='kr-mac-064'
                value={value.machineId}
                onChange={(event) => update('machineId', event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-status'>
                {t('Machine status')}
              </FieldLabel>
              <Input
                id='mac-delivery-status'
                placeholder={t('Ready')}
                value={value.machineStatus}
                onChange={(event) =>
                  update('machineStatus', event.target.value)
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-expires'>
                {t('Expires at (Beijing time)')}
              </FieldLabel>
              <Input
                id='mac-delivery-expires'
                disabled={props.lockExpiry}
                placeholder='2027-01-02 23:59'
                value={value.expiresAt}
                onChange={(event) => update('expiresAt', event.target.value)}
              />
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor='mac-delivery-spec'>
              {t('Machine specification')}
            </FieldLabel>
            <Input
              id='mac-delivery-spec'
              placeholder='Claude Max + Mac mini M4 (16GB RAM · 256GB SSD)'
              value={value.machineSpec}
              onChange={(event) => update('machineSpec', event.target.value)}
            />
          </Field>

          <div className='grid gap-3 sm:grid-cols-2'>
            <Field>
              <FieldLabel htmlFor='mac-delivery-uu-code'>
                {t('UU Remote code')}
              </FieldLabel>
              <Input
                id='mac-delivery-uu-code'
                placeholder='917497006'
                value={value.uuCode}
                onChange={(event) => update('uuCode', event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-uu-password'>
                {t('UU Remote password')}
              </FieldLabel>
              <PasswordInput
                id='mac-delivery-uu-password'
                value={value.uuPassword}
                onChange={(event) => update('uuPassword', event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-ssh-ip'>
                {t('Mac IP')}
              </FieldLabel>
              <Input
                id='mac-delivery-ssh-ip'
                placeholder='203.236.50.94'
                value={value.sshIp}
                onChange={(event) => update('sshIp', event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-ssh-command'>
                {t('SSH command')}
              </FieldLabel>
              <Input
                id='mac-delivery-ssh-command'
                placeholder={derivedSsh || 'ssh hpc@203.236.50.94'}
                value={value.sshCommand}
                onChange={(event) => update('sshCommand', event.target.value)}
              />
              <FieldDescription>
                {t('Leave empty to derive from admin account and Mac IP.')}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-admin-user'>
                {t('Admin account')}
              </FieldLabel>
              <Input
                id='mac-delivery-admin-user'
                placeholder='hpc'
                value={value.adminUser}
                onChange={(event) => update('adminUser', event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-admin-password'>
                {t('Admin password')}
              </FieldLabel>
              <PasswordInput
                id='mac-delivery-admin-password'
                value={value.adminPassword}
                onChange={(event) =>
                  update('adminPassword', event.target.value)
                }
              />
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor='mac-delivery-connection-note'>
              {t('Connection guide')}
            </FieldLabel>
            <Input
              id='mac-delivery-connection-note'
              value={value.connectionNote}
              onChange={(event) => update('connectionNote', event.target.value)}
            />
          </Field>
        </TabsContent>

        <TabsContent value='account' className='space-y-3'>
          <div className='grid gap-3 sm:grid-cols-2'>
            <Field>
              <FieldLabel htmlFor='mac-delivery-region'>
                {t('Machine / Region')}
              </FieldLabel>
              <Input
                id='mac-delivery-region'
                placeholder='Mac mini M4 · KR'
                value={value.machineRegion}
                onChange={(event) =>
                  update('machineRegion', event.target.value)
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-tier'>
                {t('Account tier on machine')}
              </FieldLabel>
              <Input
                id='mac-delivery-tier'
                placeholder='Max · Configured'
                value={value.accountTier}
                onChange={(event) => update('accountTier', event.target.value)}
              />
            </Field>
            <Field className='sm:col-span-2'>
              <FieldLabel htmlFor='mac-delivery-claude-account'>
                {t('Claude account')}
              </FieldLabel>
              <Input
                id='mac-delivery-claude-account'
                placeholder='user@example.com'
                value={value.claudeAccount}
                onChange={(event) =>
                  update('claudeAccount', event.target.value)
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-login-at'>
                {t('Latest login link time')}
              </FieldLabel>
              <Input
                id='mac-delivery-login-at'
                placeholder='2026-12-03 18:54:38'
                value={value.loginLinkAt}
                onChange={(event) => update('loginLinkAt', event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-login-url'>
                {t('Latest login link URL')}
              </FieldLabel>
              <Input
                id='mac-delivery-login-url'
                placeholder='https://...'
                value={value.loginLinkUrl}
                onChange={(event) => update('loginLinkUrl', event.target.value)}
              />
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor='mac-delivery-account-note'>
              {t('Account & subscription note')}
            </FieldLabel>
            <Textarea
              id='mac-delivery-account-note'
              rows={2}
              value={value.accountNote}
              onChange={(event) => update('accountNote', event.target.value)}
            />
          </Field>

          <Field data-invalid={tooLong}>
            <FieldLabel htmlFor='guardian-order-note'>
              {t('Additional message')}
            </FieldLabel>
            <Textarea
              id='guardian-order-note'
              rows={2}
              value={value.extraNote}
              aria-invalid={tooLong}
              onChange={(event) => update('extraNote', event.target.value)}
            />
          </Field>
        </TabsContent>

        <TabsContent value='mailbox' className='space-y-3'>
          <div className='grid gap-3 sm:grid-cols-2'>
            <Field className='sm:col-span-2'>
              <FieldLabel htmlFor='mac-delivery-mail-url'>
                {t('Mailbox login URL')}
              </FieldLabel>
              <Input
                id='mac-delivery-mail-url'
                placeholder='https://example.com/mail/login'
                value={value.mailUrl}
                onChange={(event) => update('mailUrl', event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-mail-user'>
                {t('Mailbox username')}
              </FieldLabel>
              <Input
                id='mac-delivery-mail-user'
                placeholder='user@example.com'
                value={value.mailUser}
                onChange={(event) => update('mailUser', event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='mac-delivery-mail-password'>
                {t('Mailbox password')}
              </FieldLabel>
              <PasswordInput
                id='mac-delivery-mail-password'
                value={value.mailPassword}
                onChange={(event) => update('mailPassword', event.target.value)}
              />
            </Field>
            <Field className='sm:col-span-2'>
              <FieldLabel htmlFor='mac-delivery-mail-expires'>
                {t('Mailbox expires at (Beijing time)')}
              </FieldLabel>
              <Input
                id='mac-delivery-mail-expires'
                placeholder='2027-01-03 03:18:42'
                value={value.mailExpiresAt}
                onChange={(event) =>
                  update('mailExpiresAt', event.target.value)
                }
              />
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor='mac-delivery-mail-note'>
              {t('Mailbox guide')}
            </FieldLabel>
            <Textarea
              id='mac-delivery-mail-note'
              rows={2}
              value={value.mailNote}
              onChange={(event) => update('mailNote', event.target.value)}
            />
          </Field>
        </TabsContent>
      </Tabs>

      {tooLong && (
        <FieldError>
          {t('Delivery details exceed the 2000-character storage limit.')}
        </FieldError>
      )}
    </div>
  )
}

export function MacDeliveryFields(props: {
  value: MacDeliveryData
  lockExpiry?: boolean
  onChange: (next: MacDeliveryData) => void
  serializedLength: number
  maxLength: number
  defaultOpen?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [open, setOpen] = useState(Boolean(props.defaultOpen))
  const value = props.value
  const tooLong = props.serializedLength > props.maxLength
  const configured = hasStructuredMacDeliveryFields(value)
  const summaryParts = [
    value.machineId,
    value.machineStatus,
    value.expiresAt,
    value.claudeAccount,
  ].filter(Boolean)
  const summaryText = summaryParts.join(' · ')

  return (
    <>
      <div className='space-y-2 rounded-lg border p-3.5'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='min-w-0 flex-1 space-y-1'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='text-sm font-medium'>
                {t('Mac delivery details')}
              </span>
              <Badge variant={configured ? 'secondary' : 'outline'}>
                {configured ? t('Configured') : t('Not configured yet')}
              </Badge>
              <span
                className={
                  tooLong
                    ? 'text-destructive font-mono text-xs'
                    : 'text-muted-foreground font-mono text-xs'
                }
              >
                {formatNumber(props.serializedLength, locale)} /{' '}
                {formatNumber(props.maxLength, locale)}
              </span>
            </div>
            <TruncatedText
              text={
                summaryText ||
                value.extraNote ||
                t(
                  'Structured delivery fields shown on the customer order page. Empty fields are hidden.'
                )
              }
              maxWidth='max-w-full'
              className='text-muted-foreground text-xs'
            />
          </div>
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='shrink-0'
            onClick={() => setOpen(true)}
          >
            {t('Edit delivery details')}
          </Button>
        </div>
        {tooLong && (
          <FieldError>
            {t('Delivery details exceed the 2000-character storage limit.')}
          </FieldError>
        )}
      </div>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('Mac delivery details')}
        contentClassName='sm:max-w-2xl'
        footer={
          <Button type='button' onClick={() => setOpen(false)}>
            {t('Done')}
          </Button>
        }
      >
        <MacDeliveryTabForm
          lockExpiry={props.lockExpiry}
          value={value}
          onChange={props.onChange}
          serializedLength={props.serializedLength}
          maxLength={props.maxLength}
        />
      </Dialog>
    </>
  )
}
