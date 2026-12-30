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
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { subscriptionPlanSchema } from '@/features/subscriptions/types'
import { api } from '@/lib/api'

import { SubscriptionPurchaseDialog } from '../subscription-purchase-dialog'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('submits the signed Chinese Alipay name in UTF-8 without escaping it a second time', async () => {
  const user = userEvent.setup()
  const plan = subscriptionPlanSchema.parse({
    id: 7,
    title: '团队版 Pro & Plus + 10% / 月 🚀',
    price_amount: 19.9,
    duration_unit: 'month',
    duration_value: 1,
    quota_reset_period: 'daily',
    enabled: true,
    sort_order: 1,
    allow_balance_pay: false,
    max_purchase_per_user: 0,
    total_amount: 500_000,
  })
  const fields = {
    name: 'SUB:团队版 Pro & Plus + 10% / 月 🚀',
    type: 'alipay',
    money: '19.90',
    sign: 'test-signature',
  }
  const pay = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      message: 'success',
      url: 'https://pay.example.test/submit',
      data: fields,
    },
  })
  const submit = vi
    .spyOn(HTMLFormElement.prototype, 'submit')
    .mockImplementation(() => undefined)
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })
  render(
    <QueryClientProvider client={client}>
      <SubscriptionPurchaseDialog
        open
        onOpenChange={vi.fn()}
        plan={{ plan }}
        enableOnlineTopUp
        epayMethods={[{ type: 'alipay', name: 'Alipay' }]}
      />
    </QueryClientProvider>
  )
  await user.click(await screen.findByRole('button', { name: 'Pay' }))
  await waitFor(() => expect(submit).toHaveBeenCalledOnce())
  expect(pay).toHaveBeenCalledWith('/api/subscription/epay/pay', {
    plan_id: 7,
    payment_method: 'alipay',
  })
  const form = submit.mock.contexts[0] as HTMLFormElement
  expect(form.method).toBe('post')
  expect(form.acceptCharset).toBe('UTF-8')
  expect(Object.fromEntries(new FormData(form))).toEqual(fields)
})
