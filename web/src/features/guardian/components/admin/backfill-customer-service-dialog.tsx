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
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useDebounce } from '@/hooks/use-debounce'
import { handleServerError } from '@/lib/handle-server-error'

import {
  createAdminGuardianCustomerService,
  listAdminGuardianCustomerServices,
  listAdminGuardianServices,
} from '../../api'
import { GUARDIAN_QUERY_KEYS } from '../../constants'
import { useGuardianLabels } from '../../hooks/use-guardian-labels'
import { parseBeijingTimestampInput } from '../../lib/price'
import { claudePlanName } from '../../lib/renewal-tier'
import type {
  AdminGuardianOrder,
  GuardianCustomerService,
  GuardianCustomerServiceItemType,
  GuardianProvisionItemInput,
  GuardianService,
} from '../../types'
import {
  guardianDialogLayout,
  guardianDialogLeft,
  guardianDialogRight,
} from './guardian-dialog-layout'

export interface DraftProvisionItem {
  key: string
  item_type: GuardianCustomerServiceItemType
  plan_code: string
  label: string
  resource_ref: string
  expires_at_input: string
}

const MAC_ITEM_TYPES: readonly GuardianCustomerServiceItemType[] = [
  'mac_machine',
  'mac_account',
]
const DEPLOYMENT_ITEM_TYPES: readonly GuardianCustomerServiceItemType[] = [
  'finished_account',
  'ip',
]
const ALL_ITEM_TYPES: readonly GuardianCustomerServiceItemType[] = [
  'mac_machine',
  'mac_account',
  'finished_account',
  'ip',
]

function allowedItemTypesForService(
  service: Pick<GuardianService, 'route'> | undefined
): readonly GuardianCustomerServiceItemType[] {
  if (!service) return ALL_ITEM_TYPES
  return service.route === 'mac_mini' ? MAC_ITEM_TYPES : DEPLOYMENT_ITEM_TYPES
}

function defaultPlanForItemType(
  itemType: GuardianCustomerServiceItemType,
  service: GuardianService | undefined
): string {
  if (itemType === 'ip') return service?.ip_options?.[0]?.id ?? ''
  return ''
}

export function BackfillCustomerServiceDialog(props: {
  order?: Pick<
    AdminGuardianOrder,
    'id' | 'username' | 'user_id' | 'service_id' | 'service_title' | 'trade_no'
  >
  initialAssetLabel?: string
  initialItems?: DraftProvisionItem[]
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const labels = useGuardianLabels()
  const { order } = props
  const catalog = useQuery({
    queryKey: GUARDIAN_QUERY_KEYS.adminServices,
    queryFn: listAdminGuardianServices,
  })
  const [userId, setUserId] = useState(order ? String(order.user_id) : '')
  const [serviceId, setServiceId] = useState(
    order ? String(order.service_id) : ''
  )
  const [title, setTitle] = useState(order?.service_title ?? '')
  const [assetLabel, setAssetLabel] = useState(props.initialAssetLabel ?? '')
  const [adminNote, setAdminNote] = useState('')
  const [items, setItems] = useState<DraftProvisionItem[]>(
    props.initialItems?.length
      ? props.initialItems
      : [
          {
            key: crypto.randomUUID(),
            item_type: 'mac_machine',
            plan_code: '',
            label: '',
            resource_ref: '',
            expires_at_input: '',
          },
        ]
  )
  const [editing, setEditing] = useState(!order)
  const originalPlan =
    props.initialItems?.find((item) => item.item_type === 'mac_account')
      ?.plan_code ?? ''
  const [errorText, setErrorText] = useState('')

  const [confirmSeparate, setConfirmSeparate] = useState(false)
  const ownerId = useDebounce(Number(userId), 300)
  const ready =
    Number.isSafeInteger(ownerId) &&
    ownerId > 0 &&
    ownerId === Number(userId) &&
    Number(serviceId) > 0
  const profiles = useQuery({
    queryKey: [
      ...GUARDIAN_QUERY_KEYS.adminCustomerServices,
      'profile-check',
      ownerId,
    ],
    enabled: ready,
    queryFn: async () => {
      const records: GuardianCustomerService[] = []
      for (let page = 1; ; page++) {
        const { items: pageItems, total } =
          await listAdminGuardianCustomerServices({
            user_id: ownerId,
            p: page,
            page_size: 50,
          })
        records.push(...pageItems)
        if (!pageItems.length || records.length >= total) return records
      }
    },
  })
  const alreadyLinked =
    !!order &&
    profiles.data?.some((profile) => profile.initial_order_id === order.id)
  const similarDraftItems = items.some((item, index) =>
    items
      .slice(0, index)
      .some(
        (other) =>
          other.item_type === item.item_type &&
          other.resource_ref.trim() === item.resource_ref.trim()
      )
  )
  const matches =
    profiles.data?.filter(
      (profile) =>
        profile.service_id === Number(serviceId) ||
        (assetLabel.trim() && profile.asset_label === assetLabel.trim()) ||
        profile.items?.some(
          (existing) =>
            existing.resource_ref &&
            items.some(
              (item) =>
                existing.item_type === item.item_type &&
                existing.resource_ref === item.resource_ref.trim()
            )
        )
    ) ?? []
  const selectedService = catalog.data?.find((s) => String(s.id) === serviceId)
  const allowedTypes = allowedItemTypesForService(selectedService)

  const handleServiceChange = (nextServiceId: string) => {
    setServiceId(nextServiceId)
    const nextSvc = catalog.data?.find((s) => String(s.id) === nextServiceId)
    if (!nextSvc) return
    const nextAllowed = allowedItemTypesForService(nextSvc)
    setItems((prev) =>
      prev.map((row) => {
        if (nextAllowed.includes(row.item_type)) return row
        const nextType = nextAllowed[0] ?? 'mac_machine'
        return {
          ...row,
          item_type: nextType,
          plan_code: defaultPlanForItemType(nextType, nextSvc),
        }
      })
    )
  }

  const save = useMutation({
    retry: false,
    mutationFn: () => {
      const parsedItems: GuardianProvisionItemInput[] = []
      for (const item of items) {
        const ts = parseBeijingTimestampInput(item.expires_at_input)
        if (ts === null) {
          throw new Error(
            t(
              'Invalid Beijing date format. Use YYYY-MM-DD or YYYY-MM-DD HH:mm.'
            )
          )
        }
        parsedItems.push({
          item_type: item.item_type,
          plan_code: item.plan_code.trim(),
          label: item.label.trim(),
          resource_ref: item.resource_ref.trim(),
          expires_at: ts,
        })
      }
      return createAdminGuardianCustomerService({
        user_id: order ? undefined : ownerId,
        service_id: order ? undefined : Number(serviceId),
        initial_order_id: order?.id ?? null,
        title: title.trim() || undefined,
        asset_label: assetLabel.trim() || undefined,
        admin_note: adminNote.trim() || undefined,
        items: parsedItems,
      })
    },
    onSuccess: () => {
      toast.success(t('Customer service profile created'))
      props.onSaved()
      props.onClose()
    },
    onError: (err) => {
      setConfirmSeparate(false)
      setErrorText(err instanceof Error ? err.message : '')
      handleServerError(err, t('Failed to create customer service profile'))
    },
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) props.onClose()
      }}
      title={
        order ? t('Create missing profile') : t('Create profile without order')
      }
      description={
        order
          ? t(
              'Link the profile to this delivered order. No new payment will be recorded.'
            )
          : t(
              'Only for existing services without an order. This creates no order or revenue and sends no delivery email.'
            )
      }
      {...guardianDialogLayout}
      footer={
        <>
          <Button
            variant='outline'
            onClick={props.onClose}
            disabled={save.isPending}
          >
            {t('Cancel')}
          </Button>
          <Button
            onClick={() => {
              if (matches.length || similarDraftItems) setConfirmSeparate(true)
              else save.mutate()
            }}
            disabled={
              !ready ||
              !profiles.isSuccess ||
              profiles.isFetching ||
              alreadyLinked ||
              save.isPending ||
              items.some(
                (row) => row.item_type === 'mac_account' && !row.plan_code
              )
            }
          >
            {save.isPending ? t('Saving...') : t('Create profile')}
          </Button>
        </>
      }
    >
      <section className={guardianDialogLeft} aria-label={t('Service profile')}>
        <h3 className='font-medium'>{t('Service profile')}</h3>
        {!order && (
          <div className='grid gap-3 sm:grid-cols-2'>
            <Field>
              <FieldLabel htmlFor='backfill-user-id'>{t('User ID')}</FieldLabel>
              <Input
                id='backfill-user-id'
                type='number'
                min={1}
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='backfill-service-id'>
                {t('Service catalog item')}
              </FieldLabel>
              <NativeSelect
                id='backfill-service-id'
                value={serviceId}
                onChange={(e) => handleServiceChange(e.target.value)}
              >
                <NativeSelectOption value=''>
                  {t('Please select')}
                </NativeSelectOption>
                {(catalog.data ?? []).map((svc) => (
                  <NativeSelectOption key={svc.id} value={String(svc.id)}>
                    #{svc.id} · {svc.title}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </div>
        )}

        {order && (
          <div className='space-y-3 text-sm'>
            <dl className='grid grid-cols-[auto_1fr] gap-x-5 gap-y-2'>
              <dt className='text-muted-foreground'>{t('Original order')}</dt>
              <dd className='font-mono font-semibold text-orange-800 dark:text-orange-300'>
                {order.trade_no}
              </dd>
              <dt className='text-muted-foreground'>{t('User')}</dt>
              <dd>
                {order.username} (#{order.user_id})
              </dd>
              <dt className='text-muted-foreground'>{t('Service')}</dt>
              <dd>{order.service_title}</dd>
              {assetLabel && !editing && (
                <>
                  <dt className='text-muted-foreground'>
                    {t('Asset identifier')}
                  </dt>
                  <dd>{assetLabel}</dd>
                </>
              )}
            </dl>
            <Button
              size='sm'
              variant='outline'
              onClick={() => setEditing(!editing)}
            >
              {editing ? t('Done') : t('Edit inherited details')}
            </Button>
          </div>
        )}
        {editing && (
          <>
            <div className='grid gap-3 sm:grid-cols-2'>
              <Field>
                <FieldLabel htmlFor='backfill-title'>
                  {t('Service name')}
                </FieldLabel>
                <Input
                  id='backfill-title'
                  maxLength={128}
                  placeholder={selectedService?.title ?? ''}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor='backfill-asset-label'>
                  {t('Asset identifier')}
                </FieldLabel>
                <Input
                  id='backfill-asset-label'
                  maxLength={128}
                  placeholder='kr-mac-064'
                  value={assetLabel}
                  onChange={(e) => setAssetLabel(e.target.value)}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor='backfill-admin-note'>
                {t('Internal admin note')}
              </FieldLabel>
              <Textarea
                id='backfill-admin-note'
                rows={2}
                maxLength={500}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
              />
            </Field>
          </>
        )}
        {catalog.isError && (
          <ErrorState
            className='min-h-24'
            onRetry={() => void catalog.refetch()}
          />
        )}
        {ready && profiles.isError && (
          <ErrorState
            className='min-h-24'
            title={t('Failed to load service profiles')}
            onRetry={() => void profiles.refetch()}
          />
        )}
        {alreadyLinked && (
          <FieldError>
            {t('This order already has a service profile.')}
          </FieldError>
        )}
      </section>
      <section
        className={guardianDialogRight}
        aria-label={t('Renewable items')}
      >
        <h3 className='font-medium'>{t('Renewable items')}</h3>
        {items.map((item, idx) => (
          <div key={item.key} className='space-y-3 rounded-lg border p-3'>
            {!editing && (
              <div className='text-sm font-medium'>
                {item.label || labels.itemType[item.item_type]}{' '}
                {item.resource_ref}
              </div>
            )}
            {editing && (
              <div className='grid gap-3 sm:grid-cols-2'>
                <Field>
                  <FieldLabel htmlFor={`backfill-item-type-${idx}`}>
                    {t('Item type')}
                  </FieldLabel>
                  <NativeSelect
                    id={`backfill-item-type-${idx}`}
                    value={item.item_type}
                    onChange={(e) => {
                      const nextType = e.target
                        .value as GuardianCustomerServiceItemType
                      const nextPlan = defaultPlanForItemType(
                        nextType,
                        selectedService
                      )
                      setItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                item_type: nextType,
                                plan_code:
                                  nextType === 'mac_account'
                                    ? originalPlan
                                    : nextPlan,
                                label: '',
                                resource_ref: '',
                              }
                            : row
                        )
                      )
                    }}
                  >
                    {allowedTypes.map((typeKey) => (
                      <NativeSelectOption key={typeKey} value={typeKey}>
                        {labels.itemType[typeKey]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                {item.item_type === 'mac_account' && (
                  <Field>
                    <FieldLabel htmlFor={`backfill-item-plan-${idx}`}>
                      {t('Claude tier')}
                    </FieldLabel>
                    <NativeSelect
                      id={`backfill-item-plan-${idx}`}
                      value={item.plan_code}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  plan_code: e.target.value,
                                  label:
                                    row.label.toLowerCase() ===
                                    claudePlanName(row.plan_code).toLowerCase()
                                      ? claudePlanName(e.target.value)
                                      : row.label,
                                }
                              : row
                          )
                        )
                      }
                    >
                      <NativeSelectOption value='' disabled>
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
                {item.item_type === 'ip' && (
                  <Field>
                    <FieldLabel htmlFor={`backfill-item-ip-${idx}`}>
                      {t('IP plan')}
                    </FieldLabel>
                    {selectedService?.ip_options?.length ? (
                      <NativeSelect
                        id={`backfill-item-ip-${idx}`}
                        value={item.plan_code}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, plan_code: e.target.value }
                                : row
                            )
                          )
                        }
                      >
                        <NativeSelectOption value=''>
                          {t('Please select')}
                        </NativeSelectOption>
                        {selectedService.ip_options.map((opt) => (
                          <NativeSelectOption key={opt.id} value={opt.id}>
                            {opt.name}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    ) : (
                      <Input
                        id={`backfill-item-ip-${idx}`}
                        value={item.plan_code}
                        placeholder='ip-option-id'
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, plan_code: e.target.value }
                                : row
                            )
                          )
                        }
                      />
                    )}
                  </Field>
                )}
              </div>
            )}
            <div className={editing ? 'grid gap-3 sm:grid-cols-2' : ''}>
              {editing && (
                <>
                  <Field>
                    <FieldLabel htmlFor={`backfill-item-label-${idx}`}>
                      {t('Display label')}
                    </FieldLabel>
                    <Input
                      id={`backfill-item-label-${idx}`}
                      placeholder={
                        item.item_type === 'mac_account'
                          ? claudePlanName(item.plan_code)
                          : title || selectedService?.title
                      }
                      maxLength={128}
                      value={item.label}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, label: e.target.value } : row
                          )
                        )
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`backfill-item-ref-${idx}`}>
                      {t('Resource identifier')}
                    </FieldLabel>
                    <Input
                      id={`backfill-item-ref-${idx}`}
                      maxLength={128}
                      placeholder={
                        item.item_type === 'mac_machine'
                          ? 'kr-mac-064'
                          : undefined
                      }
                      value={item.resource_ref}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, resource_ref: e.target.value }
                              : row
                          )
                        )
                      }
                    />
                  </Field>
                </>
              )}
              <Field className='sm:col-span-2'>
                <FieldLabel htmlFor={`backfill-item-exp-${idx}`}>
                  {t('Expires at (Beijing time)')}
                </FieldLabel>
                <Input
                  id={`backfill-item-exp-${idx}`}
                  placeholder='2027-01-02 23:59'
                  value={item.expires_at_input}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, expires_at_input: e.target.value }
                          : row
                      )
                    )
                  }
                />
              </Field>
            </div>
            {editing && items.length > 1 && (
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() =>
                  setItems((prev) => prev.filter((_, i) => i !== idx))
                }
              >
                {t('Remove')}
              </Button>
            )}
          </div>
        ))}
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={items.length >= 12}
          onClick={() => {
            setEditing(true)
            const nextType = allowedTypes[1] ?? allowedTypes[0] ?? 'mac_account'
            setItems((prev) => [
              ...prev,
              {
                key: crypto.randomUUID(),
                item_type: nextType,
                plan_code:
                  nextType === 'mac_account'
                    ? originalPlan
                    : defaultPlanForItemType(nextType, selectedService),
                label: '',
                resource_ref: '',
                expires_at_input: '',
              },
            ])
          }}
        >
          <Plus className='size-3.5' />
          {t('Add renewable item')}
        </Button>
        {errorText && <FieldError>{errorText}</FieldError>}
      </section>
      <ConfirmDialog
        open={confirmSeparate}
        onOpenChange={setConfirmSeparate}
        title={
          matches.length
            ? t('Check for an existing profile')
            : t('Check similar items')
        }
        desc={
          <div className='space-y-2'>
            {matches.length > 0 && (
              <p>
                {t(
                  'This customer has a matching service or resource. For a renewal or an extra item, use the existing profile.'
                )}
              </p>
            )}
            {similarDraftItems && (
              <p>
                {t(
                  'Some items have the same type and matching or blank identifiers. Confirm they are separate resources.'
                )}
              </p>
            )}
          </div>
        }
        confirmText={
          matches.length
            ? t('Create separate profile')
            : t('Confirm and create')
        }
        isLoading={save.isPending}
        disabled={alreadyLinked || !profiles.isSuccess || profiles.isFetching}
        handleConfirm={() => save.mutate()}
      >
        {matches.length > 0 && (
          <ul className='max-h-48 space-y-2 overflow-y-auto text-sm wrap-anywhere'>
            {matches.map((profile) => (
              <li key={profile.id}>
                #{profile.id} · {profile.title} {profile.asset_label}
                <span className='text-muted-foreground block text-xs'>
                  {profile.initial_trade_no || t('No linked order')} ·{' '}
                  {labels.serviceStatus[profile.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </ConfirmDialog>
    </Dialog>
  )
}
