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
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { OffsiteBatchDialog } from '../components/admin/offsite-batch-dialog'
import { OffsiteOrderDialog } from '../components/admin/offsite-order-dialog'
import { GuardianOrderDialog } from '../components/admin/order-dialog'
import { PrivateDelivery } from '../components/private-delivery'
import { EMPTY_MAC_DELIVERY } from '../lib/mac-delivery'
import { deliveryPayload } from '../lib/offsite'
import type { AdminGuardianOrder } from '../types'

const order: AdminGuardianOrder = {
  id: 9,
  trade_no: 'SVCUSR3NOxyz1761500000',
  user_id: 3,
  username: 'alice',
  service_id: 4,
  service_title: 'VPS dev machine',
  amount_cents: 59900,
  payment_method: 'alipay',
  status: 'paid',
  route: 'vps',
  os: 'linux',
  contact_type: 'telegram',
  contact: '@alice',
  note: '',
  admin_note: '',
  created_at: 1761500000,
  paid_at: 1761500100,
  delivered_at: 0,
  updated_at: 1761500100,
}

const clients: QueryClient[] = []
async function renderDialog(node: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  const router = createRouter({
    routeTree: createRootRoute({ component: () => node }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  clients.forEach((client) => client.clear())
  clients.length = 0
  vi.restoreAllMocks()
})

function statusOptions() {
  return within(within(screen.getByRole('dialog')).getByLabelText('Status'))
    .getAllByRole('option')
    .map((option) => (option as HTMLOptionElement).value)
}

it('offers only the transitions the backend allows from a paid order', async () => {
  await renderDialog(
    <GuardianOrderDialog
      order={order}
      onClose={() => undefined}
      onSaved={() => undefined}
    />
  )
  expect(statusOptions()).toEqual([
    'paid',
    'scheduled',
    'in_progress',
    'refunded',
  ])
})

it('locks the status of a closed order', async () => {
  await renderDialog(
    <GuardianOrderDialog
      order={{ ...order, status: 'expired' }}
      onClose={() => undefined}
      onSaved={() => undefined}
    />
  )
  expect(screen.getByLabelText('Status')).toBeDisabled()
  expect(statusOptions()).toEqual(['expired'])
})

it('warns that marking refunded does not move money, then saves status and trimmed note', async () => {
  const put = vi.spyOn(api, 'put').mockResolvedValue({
    data: {
      success: true,
      message: '',
      data: { ...order, status: 'refunded' },
    },
  })
  const onSaved = vi.fn()
  await renderDialog(
    <GuardianOrderDialog
      order={order}
      onClose={() => undefined}
      onSaved={onSaved}
    />
  )

  await userEvent.selectOptions(screen.getByLabelText('Status'), 'refunded')
  expect(
    screen.getByText(/Marking as refunded does not send money back/)
  ).toBeVisible()
  await userEvent.type(
    screen.getByLabelText('Message to the customer'),
    '  Refunded to Alipay.  '
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(put).toHaveBeenCalledWith('/api/guardian/admin/orders/9', {
    status: 'refunded',
    admin_note: 'Refunded to Alipay.',
  })
})

it('loads history only when expanded and displays before and after notes', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        total: 1,
        items: [
          {
            id: 1,
            actor_id: 2,
            actor_type: 'admin',
            action: 'admin_updated',
            created_at: 1761500100,
            before: {
              status: 'paid',
              admin_note: 'old note',
              contact_type: 'telegram',
              contact: '@alice',
              note: '',
            },
            after: {
              status: 'scheduled',
              admin_note: 'new note',
              contact_type: 'telegram',
              contact: '@alice',
              note: '',
            },
          },
        ],
      },
    },
  })
  await renderDialog(
    <GuardianOrderDialog
      order={order}
      onClose={() => undefined}
      onSaved={() => undefined}
    />
  )
  expect(get).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Order history' }))
  expect(await screen.findByText('Before: old note')).toBeInTheDocument()
  expect(screen.getByText('After: new note')).toBeInTheDocument()
  expect(get).toHaveBeenCalledWith('/api/guardian/admin/orders/9/history', {
    params: { p: 1, page_size: 10 },
  })
})

it('shows payment anomaly amounts and repeated callback count', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        total: 1,
        items: [
          {
            id: 1,
            expected_cents: 59900,
            paid_money: '0.01',
            payment_method: 'alipay',
            occurrences: 3,
            first_seen_at: 1761500100,
            last_seen_at: 1761500200,
          },
        ],
      },
    },
  })
  await renderDialog(
    <GuardianOrderDialog
      order={order}
      onClose={() => undefined}
      onSaved={() => undefined}
    />
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Payment anomalies' })
  )
  expect(
    await screen.findByText(/Callback amount.*0.01 CNY/)
  ).toBeInTheDocument()
  expect(screen.getByText(/Occurrences.*3/)).toBeInTheDocument()
})

it('manages direct and reseller orders together and reconciles the selected reseller order', async () => {
  const { GuardianOrdersPanel } =
    await import('../components/admin/orders-panel')
  const sale = {
    order_id: 10,
    reseller_id: 7,
    trade_no: 'RESELLER-10',
    amount_cents: 26000,
    supply_cents: 20000,
    estimated_fee_cents: 156,
    actual_fee_cents: 0,
    fee_confirmed_at: 0,
    paid_at: 1761500100,
    refund_state: '',
  }
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data:
        url === '/api/guardian/admin/orders/10/reseller'
          ? sale
          : {
              items: [
                order,
                {
                  ...order,
                  id: 10,
                  trade_no: sale.trade_no,
                  reseller_code: 'agent-seven',
                  amount_cents: sale.amount_cents,
                },
              ],
              total: 2,
            },
    },
  }))
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  await renderDialog(<GuardianOrdersPanel />)
  const resellerRow = await screen.findByRole('row', { name: /RESELLER-10/ })
  expect(within(resellerRow).getByText('Reseller')).toBeVisible()
  const directRow = screen.getByRole('row', {
    name: new RegExp(order.trade_no),
  })
  expect(within(directRow).getByText('Platform direct')).toBeVisible()
  await userEvent.click(
    within(resellerRow).getByRole('button', { name: 'Manage' })
  )
  expect(await screen.findByText('¥200')).toBeVisible()
  expect(screen.getByText('¥58.44')).toBeVisible()
  expect(statusOptions()).not.toContain('refunded')
  expect(get).toHaveBeenCalledWith('/api/guardian/admin/orders/10/reseller')
  await userEvent.click(screen.getByRole('button', { name: 'Reconcile' }))
  await userEvent.type(
    screen.getByLabelText('Channel statement reference'),
    'statement-10'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      '/api/guardian/admin/reseller-orders/10/fee',
      { fee_cents: 156, reference: 'statement-10' },
      undefined
    )
  )
  expect(
    await screen.findByRole('dialog', { name: order.service_title })
  ).toBeVisible()
})

it('marks a paid reseller order refunded without fee reconciliation or a reference', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        order_id: order.id,
        reseller_id: 7,
        trade_no: order.trade_no,
        amount_cents: 26000,
        supply_cents: 20000,
        estimated_fee_cents: 156,
        actual_fee_cents: 0,
        fee_confirmed_at: 0,
        paid_at: order.paid_at,
        refund_state: '',
      },
    },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const onClose = vi.fn()
  const onSaved = vi.fn()
  await renderDialog(
    <GuardianOrderDialog
      order={{ ...order, reseller_code: 'agent-seven' }}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
  await userEvent.click(
    await screen.findByRole('button', { name: 'Mark as refunded' })
  )
  expect(screen.queryByLabelText('Refund transaction reference')).toBeNull()
  await userEvent.type(
    screen.getByLabelText('Refund reason'),
    'Customer request'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(onSaved).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledWith(
    '/api/guardian/admin/reseller-orders/9/refund',
    {
      action: 'mark',
      reason: 'Customer request',
    },
    undefined
  )
})

it('excludes the platform IP fee share from reseller earnings while retaining the channel statement', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        order_id: order.id,
        reseller_id: 7,
        trade_no: order.trade_no,
        amount_cents: 76000,
        supply_cents: 70000,
        estimated_fee_cents: 156,
        actual_fee_cents: 760,
        settlement_fee_cents: 260,
        fee_confirmed_at: 1761500200,
        paid_at: order.paid_at,
        refund_state: '',
      },
    },
  })
  await renderDialog(
    <GuardianOrderDialog
      order={{ ...order, reseller_code: 'agent-seven' }}
      onClose={() => undefined}
      onSaved={() => undefined}
    />
  )
  expect(await screen.findByText('¥57.40')).toBeVisible()
  expect(screen.getByText(/¥7.60/)).toBeVisible()
})

it('reviews a linked offsite renewal without adding revenue or extending an unselected item', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url.includes('external-revenue')) {
      return {
        data: {
          success: true,
          data: {
            items: [
              {
                id: 10,
                version: 2,
                currency: 'CNY',
                source: 'wechat',
                amount_minor: '19500',
                occurred_at: 1780100000,
              },
              {
                id: 11,
                version: 4,
                currency: 'CNY',
                guardian_trade_no: 'claimed',
                amount_minor: '20000',
              },
            ],
            total: 2,
          },
        },
      }
    }
    return {
      data: {
        success: true,
        data: [
          {
            item: {
              id: 42,
              label: 'Machine A',
              item_type: 'mac_machine',
              expires_at: 1892188800,
            },
            renewable: true,
            periods: [
              {
                billing_period: 'monthly',
                amount_cents: 22000,
                recommended_expires_at: 1894867200,
              },
            ],
          },
          {
            item: {
              id: 43,
              label: 'Pending account',
              item_type: 'mac_account',
            },
            renewable: false,
            periods: [],
          },
        ],
      },
    }
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: { trade_no: 'GE123' } } })
  const close = vi.fn()
  await renderDialog(
    <OffsiteOrderDialog
      service={{
        id: 99,
        title: 'Mac',
        kind: 'mac_mini',
        asset_label: 'A',
        user_id: 3,
        username: 'alice',
        service_id: 4,
        status: 'active',
        initial_order_id: null,
        source: 'backfill',
        reseller_id: 0,
        created_at: 1,
        updated_at: 1,
      }}
      onClose={close}
    />
  )
  const review = screen.getByRole('button', { name: 'Review payment' })
  expect(review).toBeDisabled()
  expect(
    await screen.findByRole('checkbox', { name: 'Pending account' })
  ).toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Machine A' }))
  await userEvent.selectOptions(screen.getByLabelText('Payment record'), 'link')
  expect(review).toBeDisabled()
  const candidate = await screen.findByRole('option', { name: /#10/ })
  expect(screen.queryByRole('option', { name: /#11/ })).toBeNull()
  await userEvent.selectOptions(
    screen.getByLabelText('External revenue'),
    candidate
  )
  await userEvent.click(review)
  expect(post).not.toHaveBeenCalled()
  expect(screen.getByRole('alertdialog')).toHaveTextContent('alice')
  await userEvent.click(
    screen.getByRole('button', { name: 'Payment verified, register' })
  )
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(post).toHaveBeenCalledWith(
    '/api/guardian/admin/orders/offsite',
    expect.objectContaining({
      user_id: 3,
      service_id: 4,
      customer_service_id: 99,
      revenue_id: 10,
      revenue_version: 2,
      received: true,
      status: 'paid',
      items: [{ customer_service_item_id: 42, billing_period: 'monthly' }],
    })
  )
  expect(post.mock.calls[0][1]).not.toHaveProperty('revenue')
})

it('keeps delivery out of the customer page until requested and removes it on close', async () => {
  const get = vi
    .spyOn(api, 'get')
    .mockResolvedValue({ data: { success: true, data: 'private example' } })
  await renderDialog(<PrivateDelivery mac={false} orderId={9} />)
  expect(get).not.toHaveBeenCalled()
  await userEvent.click(
    screen.getByRole('button', { name: 'View delivery details' })
  )
  expect(await screen.findByText('private example')).toBeVisible()
  expect(get).toHaveBeenCalledWith('/api/guardian/orders/9/delivery')
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByText('private example')).toBeNull())
})

it('stages historical purchases with their original expiry before linking existing receipts', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    let data: unknown = { items: [], total: 0 }
    if (url.includes('user/search')) {
      data = { items: [{ id: 3, username: 'fixture-client' }], total: 1 }
    }
    if (url.includes('admin/services')) {
      data = [
        {
          id: 4,
          title: 'Finished account',
          route: 'vps',
          price_cents: 20000,
          enabled: true,
          renewable_account_enabled: true,
        },
      ]
    }
    if (url.includes('external-revenue')) {
      data = {
        items: [
          {
            id: 10,
            version: 2,
            currency: 'CNY',
            source: 'wechat',
            amount_minor: '19500',
            occurred_at: 1780100000,
          },
        ],
        total: 1,
      }
    }
    return { data: { success: true, data } }
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: { count: 1 } } })
  const close = vi.fn()
  await renderDialog(<OffsiteBatchDialog onClose={close} />)
  const click = (name: string) =>
    userEvent.click(screen.getByRole('button', { name }))
  await click('Add historical order')
  await userEvent.type(
    screen.getByLabelText('Search by username, ID or email'),
    'fixture'
  )
  await userEvent.selectOptions(
    screen.getByLabelText('Customer'),
    await screen.findByRole('option', { name: /fixture-client/ })
  )
  await userEvent.type(screen.getByLabelText('Contact'), 'sample')
  await userEvent.selectOptions(screen.getByLabelText('Service'), '4')
  expect(screen.getByLabelText('Payment record')).toBeDisabled()
  await userEvent.selectOptions(
    screen.getByLabelText('External revenue'),
    await screen.findByRole('option', { name: /#10/ })
  )
  await userEvent.type(screen.getByLabelText('Account'), 'example@test.local')
  await click('Add to batch')
  expect(post).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Account expiry (Beijing time)'), {
    target: { value: '2030-01-01T08:00' },
  })
  await click('Add to batch')
  await screen.findByText(/fixture-client #3/)
  await click('Review batch')
  expect(post).not.toHaveBeenCalled()
  await click('Payment verified, register')
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(post).toHaveBeenCalledWith('/api/guardian/admin/orders/offsite', {
    batch: [
      expect.objectContaining({
        status: 'delivered',
        user_id: 3,
        service_id: 4,
        revenue_id: 10,
        revenue_version: 2,
        provision_items: [
          expect.objectContaining({
            item_type: 'finished_account',
            expires_at: 1893456000,
          }),
        ],
      }),
    ],
  })
})

it('quotes the original account by default, clearing the old amount when switching tiers', async () => {
  const account = {
    id: 42,
    item_type: 'mac_account',
    label: 'Studio',
    plan_code: 'claude_pro',
    expires_at: 1892188800,
  }
  const quote = [
    {
      item: account,
      renewable: true,
      tiers: [
        { plan_code: 'claude_pro', amount_cents: 14900 },
        { plan_code: 'claude_max', amount_cents: 27900 },
      ],
      periods: [
        {
          billing_period: 'monthly',
          amount_cents: 14900,
          recommended_expires_at: 1894867200,
        },
      ],
    },
  ]
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: quote },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: { trade_no: 'test' } } })
  const close = vi.fn()
  await renderDialog(
    <OffsiteOrderDialog
      service={{
        id: 99,
        title: 'Mac',
        kind: 'mac_mini',
        asset_label: 'A',
        user_id: 3,
        username: 'alice',
        service_id: 4,
        status: 'active',
        initial_order_id: 10,
        source: 'order',
        reseller_id: 0,
        created_at: 1,
        updated_at: 1,
      }}
      onClose={close}
    />
  )
  const tier = await screen.findByLabelText('Renewal tier for Studio')
  expect(tier).toHaveValue('claude_pro')
  const apply = screen.getByRole('button', { name: 'Use quoted amount' })
  const field = document.querySelector('#offsite-amount')
  await userEvent.click(apply)
  expect(field).toHaveValue('149')
  await userEvent.selectOptions(tier, 'claude_max')
  expect(field).toHaveValue('')
  expect(post).not.toHaveBeenCalled()
  await userEvent.click(apply)
  expect(field).toHaveValue('279')
  await userEvent.click(screen.getByRole('button', { name: 'Review payment' }))
  expect(screen.getByRole('alertdialog')).toHaveTextContent(
    'Claude Pro → Claude MAX'
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Payment verified, register' })
  )
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(post).toHaveBeenCalledWith(
    '/api/guardian/admin/orders/offsite',
    expect.objectContaining({
      expected_reference_cents: 27900,
      items: [
        {
          customer_service_item_id: 42,
          current_plan_code: 'claude_pro',
          target_plan_code: 'claude_max',
          billing_period: 'monthly',
        },
      ],
    })
  )
})

it('inherits the original Mac account and labels when creating an order profile', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } })
  await renderDialog(
    <GuardianOrderDialog
      order={{
        ...order,
        status: 'delivered',
        route: 'mac_mini',
        service_title: 'Mac A',
        claude_pro_price_cents: 15900,
      }}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Create renewal profile' })
  )
  expect(screen.queryByLabelText('Display label')).toBeNull()
  expect(screen.getByText('Claude Pro')).toBeVisible()
  await userEvent.click(
    screen.getByRole('button', { name: 'Edit inherited details' })
  )
  expect(screen.getByLabelText('Claude tier')).toHaveValue('claude_pro')
  expect(screen.getAllByLabelText('Display label')[0]).toHaveValue('Mac A')
  expect(screen.getAllByLabelText('Display label')[1]).toHaveValue('Claude Pro')
})

it('requires substantive private details and keeps the original catalog tier on the order', () => {
  const draft = {
    data: { ...EMPTY_MAC_DELIVERY, accountTier: 'Claude Pro' },
    accountExpiry: '2030-01-01T08:00',
  }
  expect(deliveryPayload(draft, false, 'claude_pro')).toBeNull()
  draft.data.claudeAccount = 'account@example.test'
  expect(deliveryPayload(draft, false, 'claude_pro')?.provision_items).toEqual([
    expect.objectContaining({
      item_type: 'finished_account',
      plan_code: '',
      expires_at: 1893456000,
    }),
  ])
})
