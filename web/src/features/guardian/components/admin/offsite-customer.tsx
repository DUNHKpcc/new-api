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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { Input } from '@/components/ui/input'
import {
  NativeSelect,
  NativeSelectOption as Option,
} from '@/components/ui/native-select'
import { searchUsers } from '@/features/users/api'
import { useDebounce } from '@/hooks/use-debounce'
import { createServerError } from '@/lib/server-error-message'

import { listAdminGuardianCustomerServices } from '../../api'
import { GUARDIAN_QUERY_KEYS } from '../../constants'
import { GuardianContactFields } from '../contact-fields'

export type Buyer = { id: number; username: string }

export function OffsiteCustomer(props: {
  buyer?: Buyer
  onChange: (buyer?: Buyer) => void
}) {
  const { t } = useTranslation()
  const [input, setInput] = useState('')
  const keyword = useDebounce(input.trim(), 300)
  const users = useQuery({
    queryKey: ['guardian', 'admin', 'lookup', keyword],
    enabled: !!keyword,
    queryFn: async () => {
      const response = await searchUsers({ keyword, status: '1' })
      if (!response.success) {
        throw createServerError(response, t('Failed to search users'))
      }
      return (
        response.data?.items.map(({ id, username, email }) => ({
          id,
          username,
          masked: email?.replace(/^(.).*@/, '$1***@'),
        })) ?? []
      )
    },
  })
  const id = props.buyer?.id
  const existing = useQuery({
    queryKey: [...GUARDIAN_QUERY_KEYS.adminCustomerServices, 'buyer', id],
    enabled: !!id,
    queryFn: () =>
      listAdminGuardianCustomerServices({ user_id: id, p: 1, page_size: 10 }),
  })
  return (
    <div className='@container space-y-3'>
      <div className='grid grid-cols-1 gap-3 @lg:grid-cols-2'>
        <Input
          aria-label={t('Search by username, ID or email')}
          placeholder={t('Search by username, ID or email')}
          value={input}
          onChange={(e) => {
            setInput(e.target.value)
            props.onChange()
          }}
        />
        <NativeSelect
          aria-label={t('Customer')}
          className='w-full min-w-0'
          disabled={keyword !== input.trim() || !users.data?.length}
          value={id ?? ''}
          onChange={(e) =>
            props.onChange(
              users.data?.find((u) => u.id === Number(e.target.value))
            )
          }
        >
          <Option value=''>
            {users.isFetching ? t('Loading...') : t('Choose a customer')}
          </Option>
          {users.data?.map((user) => (
            <Option key={user.id} value={user.id}>
              #{user.id} · {user.username} {user.masked}
            </Option>
          ))}
        </NativeSelect>
      </div>
      {users.isError && <ErrorState onRetry={() => void users.refetch()} />}
      {users.isSuccess && !users.data.length && (
        <p className='text-muted-foreground text-xs'>
          {t('No matching users')}
        </p>
      )}
      {existing.isSuccess && existing.data.total > 0 && (
        <div className='bg-muted rounded-lg p-3 text-sm'>
          <p>
            {t(
              'Existing services. For renewals, use the original service record.'
            )}
          </p>
          {existing.data.items.map((cs) => (
            <div key={cs.id} className='text-muted-foreground truncate text-xs'>
              #{cs.id} · {cs.title} {cs.asset_label}
            </div>
          ))}
        </div>
      )}
      <GuardianContactFields hideNote />
    </div>
  )
}
