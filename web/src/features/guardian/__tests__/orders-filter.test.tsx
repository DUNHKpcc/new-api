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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createRootRoute,
  createRouter,
  createMemoryHistory,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { GuardianOrdersPanel } from '../components/admin/orders-panel'
import { GuardianOrders } from '../orders'

let client: QueryClient

afterEach(() => {
  cleanup()
  client?.clear()
  vi.restoreAllMocks()
})

it('starts on the emailed order and supports a new search and reset', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.endsWith('/orders/self') ? { items: [], total: 0 } : [],
    },
  }))
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <GuardianOrders initialOrderNumber='MAIL-42' />,
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  const initial = await screen.findByRole('textbox', { name: 'Order number' })
  expect(initial).toHaveValue('MAIL-42')
  expect(get).toHaveBeenCalledWith('/api/guardian/orders/self', {
    params: { p: 1, page_size: 10, order_number: 'MAIL-42' },
  })
  await userEvent.clear(initial)
  await userEvent.type(
    screen.getByRole('textbox', { name: 'Order number' }),
    '  ORDER-7  '
  )
  await userEvent.click(screen.getByRole('button', { name: 'Search' }))
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith('/api/guardian/orders/self', {
      params: {
        p: 1,
        page_size: 10,
        order_number: 'ORDER-7',
        created_after: undefined,
        created_before: undefined,
      },
    })
  )
  expect(await screen.findByText('No results found')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Reset' }))
  expect(screen.getByRole('textbox', { name: 'Order number' })).toHaveValue('')
  expect(await screen.findByText('No orders yet')).toBeVisible()
})

it('uses the shared OrderFilterBar in GuardianOrdersPanel to search, toggle anomalies, and reset filters', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: { items: [], total: 0 },
    },
  })
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <GuardianOrdersPanel />
    </QueryClientProvider>
  )

  const searchInput = await screen.findByRole('textbox', {
    name: 'Search orders',
  })
  expect(
    screen.queryByRole('combobox', { name: 'Order source' })
  ).not.toBeInTheDocument()
  await userEvent.type(searchInput, '  alice  ')
  await userEvent.click(screen.getByRole('button', { name: 'Search' }))

  await waitFor(() =>
    expect(get).toHaveBeenCalledWith('/api/guardian/admin/orders', {
      params: {
        p: 1,
        page_size: 20,
        status: '',
        order_kind: '',
        payment_source: '',
        keyword: 'alice',
        payment_anomaly: false,
        discovery_channel: '',
      },
    })
  )

  await userEvent.click(
    screen.getByRole('button', { name: 'Payment anomalies' })
  )
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith('/api/guardian/admin/orders', {
      params: {
        p: 1,
        page_size: 20,
        status: '',
        order_kind: '',
        payment_source: '',
        keyword: 'alice',
        payment_anomaly: true,
        discovery_channel: '',
      },
    })
  )

  const resetButtons = screen.getAllByRole('button', { name: 'Reset filters' })
  await userEvent.click(resetButtons[0])
  expect(searchInput).toHaveValue('')
  await waitFor(() =>
    expect(get).toHaveBeenLastCalledWith('/api/guardian/admin/orders', {
      params: {
        p: 1,
        page_size: 20,
        status: '',
        order_kind: '',
        payment_source: '',
        keyword: '',
        payment_anomaly: false,
        discovery_channel: '',
      },
    })
  )
})
