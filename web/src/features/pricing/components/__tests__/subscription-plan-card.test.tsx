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
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { subscriptionPlanSchema } from '@/features/subscriptions/types'
import { api } from '@/lib/api'
import { STATUS_QUERY_KEY } from '@/lib/status-query'

import { SubscriptionPlanCard } from '../subscription-plan-card'

const plan = subscriptionPlanSchema.parse({
  id: 1,
  title: 'Team',
  price_amount: 299,
  duration_unit: 'month',
  duration_value: 1,
  quota_reset_period: 'daily',
  total_amount: 250_000_000,
  enabled: true,
  sort_order: 1,
  max_purchase_per_user: 1,
})

let client: QueryClient

function renderWalletPlan(limitMessage?: string) {
  client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } },
  })
  client.setQueryData(STATUS_QUERY_KEY, { quota_per_unit: 500_000 })
  const onSubscribe = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <SubscriptionPlanCard
        plan={plan}
        source='/wallet'
        limitMessage={limitMessage}
        onSubscribe={onSubscribe}
      />
    </QueryClientProvider>
  )
  return { user: userEvent.setup(), onSubscribe }
}

afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
})

it('opens estimates on demand and restores the original button on Escape without initiating checkout', async () => {
  const pricing = vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      vendors: [],
      group_ratio: { default: 1 },
      data: [
        {
          model_name: 'example-model',
          model_ratio: 1,
          completion_ratio: 1,
          quota_type: 0,
          enable_groups: ['default'],
        },
      ],
    },
  })
  const { user, onSubscribe } = renderWalletPlan()
  const url = window.location.href
  const trigger = screen.getByRole('button', { name: 'Usage estimates Team' })
  expect(pricing).not.toHaveBeenCalled()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(screen.queryByText(/All models are available/)).not.toBeInTheDocument()
  trigger.focus()
  await user.keyboard('{Enter}')
  const dialog = await screen.findByRole('dialog', {
    name: 'Model usage estimates',
  })
  expect(dialog).toHaveAccessibleDescription(/Team.*¥299\.00/)
  expect(await within(dialog).findByText('example-model')).toBeVisible()
  expect(
    within(dialog).getByText(
      'All models are available. Estimates are shown for a few models as examples.'
    )
  ).toBeVisible()
  expect(within(dialog).getByText('$15,000')).toBeVisible()
  expect(window.location.href).toBe(url)
  await user.keyboard('{Escape}')
  await waitFor(() => expect(trigger).toHaveFocus())
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(onSubscribe).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Subscribe Now Team' }))
  expect(onSubscribe).toHaveBeenCalledOnce()
})

it('allows a purchase-limited user to retry unavailable estimates and identifies an empty catalog', async () => {
  vi.spyOn(api, 'get')
    .mockResolvedValueOnce({ data: { success: false, message: 'unavailable' } })
    .mockResolvedValueOnce({ data: { success: true, data: [], vendors: [] } })
  const { user, onSubscribe } = renderWalletPlan('Purchase limit reached (1/1)')
  const disabled = screen.getByRole('button', { name: 'Limit Reached Team' })
  expect(disabled).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Usage estimates Team' }))
  expect(
    await screen.findByText('Usage estimates are unavailable.')
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(
    await screen.findByText('No estimates available for this plan.')
  ).toBeVisible()
  expect(screen.queryByText(/All models are available/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  expect(onSubscribe).not.toHaveBeenCalled()
})
