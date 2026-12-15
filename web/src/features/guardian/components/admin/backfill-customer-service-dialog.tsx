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

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { handleServerError } from '@/lib/handle-server-error'

import {
  createAdminGuardianCustomerService,
  listAdminGuardianServices,
} from '../../api'
import { GUARDIAN_QUERY_KEYS } from '../../constants'
import { useGuardianLabels } from '../../hooks/use-guardian-labels'
import { parseBeijingTimestampInput } from '../../lib/price'
import { claudePlanName } from '../../lib/renewal-tier'
import type {
  GuardianCustomerServiceItemType,
  GuardianProvisionItemInput,
  GuardianService,
} from '../../types'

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
  initialOrderId?: number
  initialUserId?: number
  initialServiceId?: number
  initialTitle?: string
  initialAssetLabel?: string
  initialItems?: DraftProvisionItem[]
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const labels = useGuardianLabels()
  const catalog = useQuery({
    queryKey: GUARDIAN_QUERY_KEYS.adminServices,
    queryFn: listAdminGuardianServices,
  })
  const [userId, setUserId] = useState(
    props.initialUserId ? String(props.initialUserId) : ''
  )
  const [serviceId, setServiceId] = useState(
    props.initialServiceId ? String(props.initialServiceId) : ''
  )
  const [resellerId, setResellerId] = useState('')
  const [title, setTitle] = useState(props.initialTitle ?? '')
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
  const [editing, setEditing] = useState(!props.initialOrderId)
  const originalPlan =
    props.initialItems?.find((item) => item.item_type === 'mac_account')
      ?.plan_code ?? ''
  const [errorText, setErrorText] = useState('')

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
        user_id: props.initialOrderId ? undefined : Number(userId) || 0,
        service_id: props.initialOrderId ? undefined : Number(serviceId) || 0,
        initial_order_id: props.initialOrderId ?? null,
        title: title.trim() || undefined,
        asset_label: assetLabel.trim() || undefined,
        reseller_id: Number(resellerId) || 0,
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
        props.initialOrderId
          ? t('Create renewal profile from order')
          : t('Backfill customer service')
      }
      description={t(
        'Backfilling creates a renewable service record without generating historical orders or revenue.'
      )}
      contentClassName='sm:max-w-2xl'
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
            onClick={() => save.mutate()}
            disabled={
              save.isPending ||
              items.some(
                (row) => row.item_type === 'mac_account' && !row.plan_code
              )
            }
          >
            {save.isPending ? t('Saving...') : t('Save')}
          </Button>
        </>
      }
    >
      <div className='space-y-4'>
        {!props.initialOrderId && (
          <div className='grid gap-3 sm:grid-cols-3'>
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
            <Field>
              <FieldLabel htmlFor='backfill-reseller-id'>
                {t('Reseller user ID')}
              </FieldLabel>
              <Input
                id='backfill-reseller-id'
                type='number'
                min={0}
                placeholder='0'
                value={resellerId}
                onChange={(e) => setResellerId(e.target.value)}
              />
              <FieldDescription>
                {t('Leave empty or 0 for platform direct.')}
              </FieldDescription>
            </Field>
          </div>
        )}

        {props.initialOrderId && (
          <div className='flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm'>
            <span>
              {title || selectedService?.title} · #{props.initialUserId}{' '}
              {assetLabel}
            </span>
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
        <fieldset className='space-y-3 rounded-lg border p-3.5'>
          <legend className='px-1 text-sm font-medium'>
            {t('Renewable items')}
          </legend>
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
                                      claudePlanName(
                                        row.plan_code
                                      ).toLowerCase()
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
              <div className={editing ? 'grid gap-3 sm:grid-cols-3' : ''}>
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
                              i === idx
                                ? { ...row, label: e.target.value }
                                : row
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
                        placeholder='kr-mac-064 / user@mail'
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
                <Field>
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
            onClick={() => {
              setEditing(true)
              const nextType =
                allowedTypes[1] ?? allowedTypes[0] ?? 'mac_account'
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
        </fieldset>

        {errorText && <FieldError>{errorText}</FieldError>}
      </div>
    </Dialog>
  )
}
