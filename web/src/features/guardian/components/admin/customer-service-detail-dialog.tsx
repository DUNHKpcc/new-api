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
import { useMutation, useQuery } from '@tanstack/react-query'
import { ChevronDown, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import {
  addAdminGuardianCustomerServiceItem,
  getAdminGuardianCustomerServiceEvents,
  listAdminGuardianServices,
  updateAdminGuardianCustomerService,
  updateAdminGuardianCustomerServiceItem,
} from '../../api'
import { GUARDIAN_QUERY_KEYS } from '../../constants'
import { useGuardianLabels } from '../../hooks/use-guardian-labels'
import {
  formatBeijingTimestamp,
  formatCny,
  parseBeijingTimestampInput,
} from '../../lib/price'
import { claudePlanName } from '../../lib/renewal-tier'
import type {
  GuardianCustomerService,
  GuardianCustomerServiceItem,
  GuardianCustomerServiceItemType,
  GuardianCustomerServiceStatus,
} from '../../types'
import { OrderStatusBadge } from '../order-status-badge'
import { ServiceItemExpiryBadge } from '../service-item-expiry-badge'
import {
  guardianDialogLayout,
  guardianDialogLeft,
  guardianDialogRight,
} from './guardian-dialog-layout'

const MAC_ITEM_TYPES: readonly GuardianCustomerServiceItemType[] = [
  'mac_machine',
  'mac_account',
]
const DEPLOYMENT_ITEM_TYPES: readonly GuardianCustomerServiceItemType[] = [
  'finished_account',
  'ip',
]

export function CustomerServiceDetailDialog(props: {
  service: GuardianCustomerService
  onClose: () => void
  onSaved: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const labels = useGuardianLabels()
  const allowedItemTypes =
    props.service.kind === 'mac_mini' ? MAC_ITEM_TYPES : DEPLOYMENT_ITEM_TYPES
  const defaultNewType: GuardianCustomerServiceItemType =
    props.service.kind === 'mac_mini' ? 'mac_account' : 'ip'

  const catalog = useQuery({
    queryKey: GUARDIAN_QUERY_KEYS.adminServices,
    queryFn: listAdminGuardianServices,
  })
  const catalogService = catalog.data?.find(
    (s) => s.id === props.service.service_id
  )
  const ipOptions = catalogService?.ip_options ?? []

  const [assetLabel, setAssetLabel] = useState(props.service.asset_label)
  const [status, setStatus] = useState<GuardianCustomerServiceStatus>(
    props.service.status || 'active'
  )
  const [adminNote, setAdminNote] = useState(props.service.admin_note ?? '')
  const [editingItem, setEditingItem] =
    useState<GuardianCustomerServiceItem | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [editRef, setEditRef] = useState('')
  const [editPlan, setEditPlan] = useState('')
  const [editStatus, setEditStatus] =
    useState<GuardianCustomerServiceStatus>('active')
  const [editExpires, setEditExpires] = useState('')
  const [editNote, setEditNote] = useState('')
  const [addingItem, setAddingItem] = useState(false)
  const [newItemType, setNewItemType] =
    useState<GuardianCustomerServiceItemType>(defaultNewType)
  const existingAccounts =
    props.service.items?.filter((item) => item.item_type === 'mac_account') ??
    []
  const originalPlan =
    (existingAccounts.length === 1
      ? existingAccounts[0].plan_code
      : props.service.initial_account_plan) ?? ''
  const [newItemPlan, setNewItemPlan] = useState(
    defaultNewType === 'mac_account' ? originalPlan : ''
  )
  const [newItemLabel, setNewItemLabel] = useState('')
  const [newItemRef, setNewItemRef] = useState('')
  const [newItemExpires, setNewItemExpires] = useState('')

  const [separateResource, setSeparateResource] = useState(false)
  const similarItem = props.service.items?.find(
    (item) =>
      item.item_type === newItemType &&
      (!newItemRef.trim() ||
        !item.resource_ref ||
        item.resource_ref.trim() === newItemRef.trim())
  )
  const [historyOpen, setHistoryOpen] = useState(false)
  const events = useQuery({
    enabled: historyOpen,
    queryKey: [
      'guardian',
      'admin',
      'customer-service-events',
      props.service.id,
    ],
    queryFn: () => getAdminGuardianCustomerServiceEvents(props.service.id),
  })

  const saveService = useMutation({
    mutationFn: () =>
      updateAdminGuardianCustomerService(props.service.id, {
        asset_label: assetLabel.trim(),
        status,
        admin_note: adminNote.trim(),
      }),
    onSuccess: () => {
      toast.success(t('Saved'))
      props.onSaved()
      if (historyOpen) void events.refetch()
    },
    onError: (err) => handleServerError(err, t('Failed to save service')),
  })

  const saveItem = useMutation({
    mutationFn: () => {
      if (!editingItem) throw new Error('No item selected')
      const ts = parseBeijingTimestampInput(editExpires)
      if (ts === null) {
        throw new Error(
          t('Invalid Beijing date format. Use YYYY-MM-DD or YYYY-MM-DD HH:mm.')
        )
      }
      return updateAdminGuardianCustomerServiceItem(editingItem.id, {
        label: editLabel.trim(),
        resource_ref: editRef.trim(),
        plan_code: editPlan.trim(),
        status: editStatus,
        expires_at: ts,
        note: editNote.trim(),
      })
    },
    onSuccess: () => {
      toast.success(t('Saved'))
      setEditingItem(null)
      props.onSaved()
      if (historyOpen) void events.refetch()
    },
    onError: (err) => handleServerError(err, t('Failed to save')),
  })

  const addItem = useMutation({
    retry: false,
    mutationFn: () => {
      const ts = parseBeijingTimestampInput(newItemExpires)
      if (ts === null) {
        throw new Error(
          t('Invalid Beijing date format. Use YYYY-MM-DD or YYYY-MM-DD HH:mm.')
        )
      }
      return addAdminGuardianCustomerServiceItem(props.service.id, {
        item_type: newItemType,
        plan_code: newItemPlan.trim(),
        label: newItemLabel.trim(),
        resource_ref: newItemRef.trim(),
        expires_at: ts,
      })
    },
    onSuccess: () => {
      toast.success(t('Renewable item added'))
      setAddingItem(false)
      setNewItemLabel('')
      setNewItemRef('')
      setNewItemExpires('')
      props.onSaved()
      if (historyOpen) void events.refetch()
    },
    onError: (err) => handleServerError(err, t('Failed to add item')),
  })

  const startEditItem = (item: GuardianCustomerServiceItem) => {
    setEditingItem(item)
    setEditLabel(item.label)
    setEditRef(item.resource_ref)
    setEditPlan(item.plan_code)
    setEditStatus(item.status)
    setEditExpires(formatBeijingTimestamp(item.expires_at))
    setEditNote('')
  }

  const saving =
    saveService.isPending || saveItem.isPending || addItem.isPending
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) props.onClose()
      }}
      title={`${props.service.title} (#${props.service.id})`}
      description={`${props.service.username || '-'} (#${props.service.user_id})`}
      {...guardianDialogLayout}
      footer={
        <Button variant='outline' disabled={saving} onClick={props.onClose}>
          {t('Close')}
        </Button>
      }
    >
      <section className={guardianDialogLeft} aria-label={t('Service profile')}>
        <h3 className='font-medium'>{t('Service profile')}</h3>
        {props.service.initial_trade_no && (
          <div className='text-muted-foreground text-sm'>
            {t('Original order')}{' '}
            <span className='font-mono font-semibold text-orange-800 dark:text-orange-300'>
              {props.service.initial_trade_no}
            </span>
          </div>
        )}
        <div className='grid gap-3 sm:grid-cols-2'>
          <Field>
            <FieldLabel htmlFor='cs-asset-label'>
              {t('Asset identifier')}
            </FieldLabel>
            <Input
              id='cs-asset-label'
              value={assetLabel}
              onChange={(e) => setAssetLabel(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor='cs-status'>{t('Profile status')}</FieldLabel>
            <NativeSelect
              id='cs-status'
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as GuardianCustomerServiceStatus)
              }
            >
              <NativeSelectOption value='active'>
                {labels.serviceStatus.active}
              </NativeSelectOption>
              <NativeSelectOption value='paused'>
                {labels.serviceStatus.paused}
              </NativeSelectOption>
              <NativeSelectOption value='terminated'>
                {labels.serviceStatus.terminated}
              </NativeSelectOption>
            </NativeSelect>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor='cs-admin-note'>
            {t('Internal admin note')}
          </FieldLabel>
          <Textarea
            id='cs-admin-note'
            rows={3}
            maxLength={500}
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
          />
        </Field>
        <Button
          size='sm'
          disabled={saving}
          onClick={() => saveService.mutate()}
        >
          {saveService.isPending ? t('Saving...') : t('Save profile')}
        </Button>
        <Collapsible
          className='border-t pt-3'
          open={historyOpen}
          onOpenChange={setHistoryOpen}
        >
          <CollapsibleTrigger
            render={<Button type='button' variant='ghost' size='sm' />}
          >
            {t('History & reminders')}
            <ChevronDown
              aria-hidden='true'
              className='transition-transform group-aria-expanded/button:rotate-180'
            />
          </CollapsibleTrigger>
          <CollapsibleContent className='pt-3'>
            {events.isPending && <LoadingState />}
            {events.isError && (
              <ErrorState onRetry={() => void events.refetch()} />
            )}
            {events.isSuccess && (
              <div className='space-y-4 text-sm'>
                <div className='space-y-2'>
                  <h4 className='font-medium'>{t('Related orders')}</h4>
                  {events.data.orders.length === 0 ? (
                    <p className='text-muted-foreground text-xs'>
                      {t('No orders yet')}
                    </p>
                  ) : (
                    events.data.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className='flex flex-wrap items-center justify-between gap-2 rounded border p-2.5 text-xs'
                      >
                        <span className='font-mono font-semibold text-orange-800 dark:text-orange-300'>
                          {ord.trade_no}
                        </span>
                        <span className='font-semibold text-orange-800 dark:text-orange-300'>
                          {formatCny(ord.amount_cents, locale)}
                        </span>
                        <OrderStatusBadge status={ord.status} />
                        <span className='text-muted-foreground'>
                          {formatTimestampToDate(ord.created_at)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
                <div className='space-y-2'>
                  <h4 className='font-medium'>{t('Expiry reminder emails')}</h4>
                  {events.data.reminders.length === 0 ? (
                    <p className='text-muted-foreground text-xs'>
                      {t('No reminder emails yet')}
                    </p>
                  ) : (
                    events.data.reminders.map((rem) => (
                      <div
                        key={rem.id}
                        className='flex flex-wrap items-center justify-between gap-2 rounded border p-2.5 text-xs'
                      >
                        <span>
                          {rem.stage.toUpperCase()} · {rem.masked_email || '-'}
                        </span>
                        <Badge variant='outline'>
                          {labels.emailStatus[rem.email_status] ??
                            rem.email_status}
                        </Badge>
                        <span className='text-muted-foreground'>
                          {formatBeijingTimestamp(rem.cycle_expires_at)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
                <div className='space-y-2'>
                  <h4 className='font-medium'>{t('Lifecycle audit events')}</h4>
                  {events.data.events.length === 0 ? (
                    <p className='text-muted-foreground text-xs'>
                      {t('No audit records yet')}
                    </p>
                  ) : (
                    events.data.events.map((ev) => (
                      <div key={ev.id} className='rounded border p-2.5 text-xs'>
                        <div className='flex flex-wrap justify-between gap-2 font-medium'>
                          <span>{ev.action}</span>
                          <span className='text-muted-foreground'>
                            {formatTimestampToDate(ev.created_at)}
                          </span>
                        </div>
                        {ev.note && (
                          <p className='text-muted-foreground mt-1'>
                            {ev.note}
                          </p>
                        )}
                        {(ev.before_expires_at > 0 ||
                          ev.after_expires_at > 0) && (
                          <p className='mt-1 font-mono'>
                            {formatBeijingTimestamp(ev.before_expires_at) ||
                              '-'}{' '}
                            →{' '}
                            {formatBeijingTimestamp(ev.after_expires_at) || '-'}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
      </section>
      <section
        aria-label={t('Renewable items')}
        className={guardianDialogRight}
      >
        <h3 className='font-medium'>{t('Renewable items')}</h3>
        {(props.service.items ?? []).map((item) => {
          const plan = claudePlanName(item.plan_code) || item.plan_code
          return (
            <div key={item.id} className='space-y-2 rounded-lg border p-3.5'>
              <div className='flex items-start justify-between gap-2'>
                <div className='min-w-0 space-y-1'>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    <span className='font-medium'>{item.label}</span>
                    <Badge variant='outline'>
                      {labels.itemType[item.item_type]}
                    </Badge>
                    <ServiceItemExpiryBadge
                      item={item}
                      unsetLabel={t('Not set')}
                    />
                  </div>
                  <p className='text-muted-foreground flex flex-wrap gap-x-2 gap-y-1 text-xs'>
                    {item.resource_ref &&
                      item.resource_ref !== assetLabel.trim() && (
                        <span className='font-mono'>{item.resource_ref}</span>
                      )}
                    {plan &&
                      plan.toLowerCase() !== item.label.toLowerCase() && (
                        <span className='font-mono'>{plan}</span>
                      )}
                    <span>
                      {item.expires_at > 0
                        ? t('Expires: {{date}} (Beijing time)', {
                            date: formatBeijingTimestamp(item.expires_at),
                          })
                        : t('Expiry date pending confirmation')}
                    </span>
                  </p>
                </div>
                {!addingItem && !editingItem && (
                  <Button
                    size='sm'
                    variant='outline'
                    onClick={() => startEditItem(item)}
                  >
                    {t('Edit')}
                  </Button>
                )}
              </div>
            </div>
          )
        })}

        {editingItem && (
          <div className='bg-muted/30 space-y-3 rounded-lg border p-4'>
            <h4 className='text-sm font-medium'>
              {t('Edit item')}: {editingItem.label}
            </h4>
            <div className='grid gap-3 sm:grid-cols-2'>
              <Field>
                <FieldLabel htmlFor='edit-item-label'>
                  {t('Display label')}
                </FieldLabel>
                <Input
                  id='edit-item-label'
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor='edit-item-ref'>
                  {t('Resource identifier')}
                </FieldLabel>
                <Input
                  id='edit-item-ref'
                  value={editRef}
                  onChange={(e) => setEditRef(e.target.value)}
                />
              </Field>
              {editingItem.item_type === 'mac_account' && (
                <Field>
                  <FieldLabel htmlFor='edit-item-plan'>
                    {t('Claude tier')}
                  </FieldLabel>
                  <NativeSelect
                    id='edit-item-plan'
                    value={editPlan}
                    onChange={(e) => {
                      if (
                        !editLabel ||
                        editLabel.toLowerCase() ===
                          claudePlanName(editPlan).toLowerCase()
                      ) {
                        setEditLabel(claudePlanName(e.target.value))
                      }
                      setEditPlan(e.target.value)
                    }}
                  >
                    <NativeSelectOption value='claude_pro'>
                      Claude Pro
                    </NativeSelectOption>
                    <NativeSelectOption value='claude_max'>
                      Claude MAX
                    </NativeSelectOption>
                    <NativeSelectOption value='claude_ultra'>
                      Claude Ultra
                    </NativeSelectOption>
                  </NativeSelect>
                </Field>
              )}
              {editingItem.item_type === 'ip' && (
                <Field>
                  <FieldLabel htmlFor='edit-item-plan'>
                    {t('IP plan')}
                  </FieldLabel>
                  {ipOptions.length > 0 ? (
                    <NativeSelect
                      id='edit-item-plan'
                      value={editPlan}
                      onChange={(e) => setEditPlan(e.target.value)}
                    >
                      <NativeSelectOption value=''>
                        {t('Please select')}
                      </NativeSelectOption>
                      {ipOptions.map((opt) => (
                        <NativeSelectOption key={opt.id} value={opt.id}>
                          {opt.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  ) : (
                    <Input
                      id='edit-item-plan'
                      value={editPlan}
                      onChange={(e) => setEditPlan(e.target.value)}
                    />
                  )}
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor='edit-item-status'>
                  {t('Status')}
                </FieldLabel>
                <NativeSelect
                  id='edit-item-status'
                  value={editStatus}
                  onChange={(e) =>
                    setEditStatus(
                      e.target.value as GuardianCustomerServiceStatus
                    )
                  }
                >
                  <NativeSelectOption value='active'>
                    {labels.serviceStatus.active}
                  </NativeSelectOption>
                  <NativeSelectOption value='paused'>
                    {labels.serviceStatus.paused}
                  </NativeSelectOption>
                  <NativeSelectOption value='terminated'>
                    {labels.serviceStatus.terminated}
                  </NativeSelectOption>
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor='edit-item-exp'>
                  {t('Expires at (Beijing time)')}
                </FieldLabel>
                <Input
                  id='edit-item-exp'
                  placeholder='2027-01-02 23:59'
                  value={editExpires}
                  onChange={(e) => setEditExpires(e.target.value)}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor='edit-item-note'>
                {t('Audit note')}
              </FieldLabel>
              <Input
                id='edit-item-note'
                placeholder={t('Required when changing expiry date or status')}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
              />
            </Field>
            <div className='flex gap-2'>
              <Button
                size='sm'
                disabled={saving}
                onClick={() => saveItem.mutate()}
              >
                {saveItem.isPending ? t('Saving...') : t('Save item')}
              </Button>
              <Button
                size='sm'
                variant='outline'
                disabled={saving}
                onClick={() => setEditingItem(null)}
              >
                {t('Cancel')}
              </Button>
            </div>
          </div>
        )}

        {!editingItem &&
          (addingItem ? (
            <div className='bg-muted/30 space-y-3 rounded-lg border p-4'>
              <h4 className='text-sm font-medium'>{t('Add renewable item')}</h4>
              <div className='grid gap-3 sm:grid-cols-2'>
                <Field>
                  <FieldLabel htmlFor='new-item-type'>
                    {t('Item type')}
                  </FieldLabel>
                  <NativeSelect
                    id='new-item-type'
                    value={newItemType}
                    onChange={(e) => {
                      const next = e.target
                        .value as GuardianCustomerServiceItemType
                      setSeparateResource(false)
                      setNewItemType(next)
                      if (next === 'mac_account') {
                        setNewItemPlan(originalPlan)
                      } else if (next === 'ip') {
                        setNewItemPlan(ipOptions[0]?.id ?? '')
                      } else {
                        setNewItemPlan('')
                      }
                    }}
                  >
                    {allowedItemTypes.map((k) => (
                      <NativeSelectOption key={k} value={k}>
                        {labels.itemType[k]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                {newItemType === 'mac_account' && (
                  <Field>
                    <FieldLabel htmlFor='new-item-plan'>
                      {t('Claude tier')}
                    </FieldLabel>
                    <NativeSelect
                      id='new-item-plan'
                      value={newItemPlan}
                      onChange={(e) => setNewItemPlan(e.target.value)}
                    >
                      <NativeSelectOption disabled value=''>
                        {t('Please select')}
                      </NativeSelectOption>
                      <NativeSelectOption value='claude_pro'>
                        Claude Pro
                      </NativeSelectOption>
                      <NativeSelectOption value='claude_max'>
                        Claude MAX
                      </NativeSelectOption>
                      <NativeSelectOption value='claude_ultra'>
                        Claude Ultra
                      </NativeSelectOption>
                    </NativeSelect>
                  </Field>
                )}
                {newItemType === 'ip' && (
                  <Field>
                    <FieldLabel htmlFor='new-item-plan'>
                      {t('IP plan')}
                    </FieldLabel>
                    {ipOptions.length > 0 ? (
                      <NativeSelect
                        id='new-item-plan'
                        value={newItemPlan}
                        onChange={(e) => setNewItemPlan(e.target.value)}
                      >
                        <NativeSelectOption value=''>
                          {t('Please select')}
                        </NativeSelectOption>
                        {ipOptions.map((opt) => (
                          <NativeSelectOption key={opt.id} value={opt.id}>
                            {opt.name}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    ) : (
                      <Input
                        id='new-item-plan'
                        placeholder='ip-option-id'
                        value={newItemPlan}
                        onChange={(e) => setNewItemPlan(e.target.value)}
                      />
                    )}
                  </Field>
                )}
                <Field>
                  <FieldLabel htmlFor='new-item-label'>
                    {t('Display label')}
                  </FieldLabel>
                  <Input
                    id='new-item-label'
                    placeholder={
                      newItemType === 'mac_account'
                        ? claudePlanName(newItemPlan)
                        : props.service.title
                    }
                    value={newItemLabel}
                    onChange={(e) => setNewItemLabel(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor='new-item-ref'>
                    {t('Resource identifier')}
                  </FieldLabel>
                  <Input
                    id='new-item-ref'
                    value={newItemRef}
                    onChange={(e) => {
                      setSeparateResource(false)
                      setNewItemRef(e.target.value)
                    }}
                  />
                </Field>
                <Field className='sm:col-span-2'>
                  <FieldLabel htmlFor='new-item-exp'>
                    {t('Expires at (Beijing time)')}
                  </FieldLabel>
                  <Input
                    id='new-item-exp'
                    placeholder='2027-01-02 23:59'
                    value={newItemExpires}
                    onChange={(e) => setNewItemExpires(e.target.value)}
                  />
                </Field>
              </div>
              {similarItem && (
                <label className='flex items-start gap-2 text-sm'>
                  <Checkbox
                    className='mt-0.5'
                    checked={separateResource}
                    onCheckedChange={(checked) =>
                      setSeparateResource(!!checked)
                    }
                  />
                  <span>
                    {t(
                      'This profile already includes {{item}}. I verified this is a separate resource.',
                      {
                        item: similarItem.label || labels.itemType[newItemType],
                      }
                    )}
                  </span>
                </label>
              )}
              <div className='flex gap-2'>
                <Button
                  size='sm'
                  disabled={
                    saving ||
                    (!!similarItem && !separateResource) ||
                    (newItemType === 'mac_account' && !newItemPlan)
                  }
                  onClick={() => addItem.mutate()}
                >
                  {addItem.isPending ? t('Saving...') : t('Save item')}
                </Button>
                <Button
                  size='sm'
                  variant='outline'
                  disabled={saving}
                  onClick={() => setAddingItem(false)}
                >
                  {t('Cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              size='sm'
              variant='outline'
              onClick={() => {
                setSeparateResource(false)
                setNewItemLabel('')
                setNewItemRef('')
                setNewItemExpires('')
                setNewItemType(defaultNewType)
                setNewItemPlan(
                  defaultNewType === 'mac_account'
                    ? originalPlan
                    : (ipOptions[0]?.id ?? '')
                )
                setAddingItem(true)
              }}
            >
              <Plus className='size-3.5' />
              {t('Add renewable item')}
            </Button>
          ))}
      </section>
    </Dialog>
  )
}
