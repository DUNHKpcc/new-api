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
import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { GuardianOrders } from '@/features/guardian/orders'
import { resolveAuthentication } from '@/lib/auth-session'
import { useAuthStore } from '@/stores/auth-store'

const searchSchema = z.object({
  order_number: z.string().trim().min(1).max(64).optional().catch(undefined),
  pay: z.enum(['success', 'pending', 'fail']).optional().catch(undefined),
})

export const Route = createFileRoute('/guardian/orders')({
  validateSearch: searchSchema,
  beforeLoad: async ({ location }) => {
    await resolveAuthentication()
    const { auth } = useAuthStore.getState()
    if (!auth.user || !auth.accessToken) {
      throw redirect({
        to: '/sign-in',
        search: { redirect: location.href },
      })
    }
  },
  component: GuardianOrdersRoute,
})

function GuardianOrdersRoute() {
  const search = Route.useSearch()
  return (
    <GuardianOrders
      key={search.order_number}
      payResult={search.pay}
      initialOrderNumber={search.order_number}
    />
  )
}
