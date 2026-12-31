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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { RevenueOverview } from '../components/revenue-overview'

vi.mock('@visactor/react-vchart', () => ({ VChart: () => null }))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { setCurrentTheme: vi.fn() },
}))

afterEach(() => {
  vi.useRealTimers()
})

async function changeRangeWithUSD({
  days = 7,
  noPlatformIncome = false,
}: { days?: 7 | 29; noPlatformIncome?: boolean } = {}) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 7, 20, 12))
  const user = userEvent.setup()
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: 0 },
    },
  })

  // One day and seven days share CNY costs. The 29-day range needs July costs.
  const cny = { currency: 'CNY', amount_minor: '1500', count: 1 }
  const usd = { currency: 'USD', amount_minor: '1250', count: 1 }
  let complete!: (data: unknown) => void
  const delayed = new Promise<unknown>((resolve) => {
    complete = resolve
  })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost')
    let data: unknown
    if (pathname.endsWith('/costs')) {
      data =
        searchParams.get('month') === '2026-07'
          ? await delayed
          : { items: [{ ...cny, id: 1, month: '2026-08', category: 'server' }] }
    } else if (pathname.endsWith('/platform-summary')) {
      data = { totals: noPlatformIncome ? [] : [cny] }
    } else if (pathname.endsWith('/external-revenue/summary')) {
      const start = Number(searchParams.get('start_time'))
      if (start === new Date(2026, 7, 19, 12).getTime() / 1000) {
        data = { totals: [usd] }
      } else {
        data = days === 7 ? await delayed : { totals: [] }
      }
    } else {
      throw new Error(`Unexpected revenue request: ${pathname}`)
    }
    return { data: { success: data !== null, data } }
  })

  render(
    <QueryClientProvider client={client}>
      <RevenueOverview />
    </QueryClientProvider>
  )
  const currency = screen.getByRole('combobox', { name: 'Currency' })
  await user.click(currency)
  await user.click(await screen.findByRole('option', { name: 'USD' }))
  expect(currency).toHaveTextContent('USD')
  await user.click(screen.getByRole('button', { name: 'Filter' }))
  await user.click(await screen.findByRole('button', { name: `${days} Days` }))
  await user.click(screen.getByRole('button', { name: 'Apply Filters' }))
  const summary = within(
    screen.getByRole('region', { name: 'Revenue overview' })
  )
  return { user, currency, summary, complete }
}

test('keeps USD with cached CNY costs while the same-month external summary loads', async () => {
  const { currency, summary, complete } = await changeRangeWithUSD()
  expect(currency).toHaveTextContent('USD')
  complete({ totals: [{ currency: 'USD', amount_minor: '2350', count: 2 }] })
  await summary.findAllByText('USD 23.50')
  expect(currency).toHaveTextContent('USD')
})

test('keeps USD when a new month has USD only in the delayed costs', async () => {
  const { currency, summary, complete } = await changeRangeWithUSD({ days: 29 })
  expect(currency).toHaveTextContent('USD')
  complete({
    items: [
      {
        id: 2,
        month: '2026-07',
        category: 'server',
        currency: 'USD',
        amount_minor: '800',
      },
    ],
  })
  expect(await summary.findByText('USD 8.00')).toBeVisible()
  expect(currency).toHaveTextContent('USD')
})

test('falls back to CNY when the completed range only has CNY', async () => {
  const { currency, summary, complete } = await changeRangeWithUSD()
  expect(currency).toHaveTextContent('USD')
  complete({ totals: [] })
  await waitFor(() => expect(currency).toHaveTextContent('CNY'))
  await summary.findAllByText('CNY 15.00')
})

test('an empty month retains USD and still allows selecting CNY for the first cost', async () => {
  const { user, currency, summary, complete } = await changeRangeWithUSD({
    days: 29,
    noPlatformIncome: true,
  })
  complete({ items: [] })
  await waitFor(() => expect(summary.getAllByText('USD 0.00')).toHaveLength(3))
  await user.click(currency)
  await user.click(screen.getByRole('option', { name: 'CNY' }))
  expect(currency).toHaveTextContent('CNY')
})

test('a failed external summary cannot invalidate the selected currency', async () => {
  const { currency, complete } = await changeRangeWithUSD()
  complete(null)
  expect(await screen.findByText('Failed to load revenue data')).toBeVisible()
  expect(currency).toHaveTextContent('USD')
})
