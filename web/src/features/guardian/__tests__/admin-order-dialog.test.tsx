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

import { BackfillCustomerServiceDialog } from '../components/admin/backfill-customer-service-dialog'
import { GuardianCustomerServicesPanel } from '../components/admin/customer-services-panel'
import { OffsiteBatchDialog } from '../components/admin/offsite-batch-dialog'
import { OffsiteOrderDialog } from '../components/admin/offsite-order-dialog'
import { GuardianOrderDialog } from '../components/admin/order-dialog'
import { GuardianOrdersPanel } from '../components/admin/orders-panel'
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

it('separates order information from actions on desktop and emphasizes the three lookup values', async () => {
  await renderDialog(
    <GuardianOrderDialog order={order} onClose={vi.fn()} onSaved={vi.fn()} />
  )
  const info = screen.getByRole('region', { name: 'Order information' })
  const actions = screen.getByRole('region', { name: 'Order actions' })
  expect(info.parentElement).toHaveClass('lg:grid-cols-2')
  expect(info).toHaveClass('lg:overflow-y-auto')
  expect(actions).toHaveClass('lg:overflow-y-auto')
  for (const value of [order.trade_no, 'Telegram · @alice', '¥599']) {
    expect(within(info).getByText(value)).toHaveClass(
      'font-semibold',
      'text-orange-800',
      'dark:text-orange-300'
    )
  }
  expect(within(actions).getByLabelText('Status')).toBeEnabled()
  expect(
    within(actions).getByLabelText('Message to the customer')
  ).toBeVisible()
  expect(screen.getByRole('button', { name: 'Save' })).toBeVisible()
})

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
        created_at: 1,
        updated_at: 1,
      }}
      onClose={close}
    />
  )
  const quote = screen.getByRole('region', { name: 'Renewal quote' })
  expect(quote.parentElement).toHaveClass('lg:grid-cols-2')
  expect(
    screen.getByRole('region', { name: 'Payment and delivery' })
  ).toHaveClass('lg:overflow-y-auto')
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

it('opens either registration flow from one menu and restores focus after Escape', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.includes('admin/services') ? [] : { items: [], total: 0 },
    },
  }))
  const user = userEvent.setup()
  await renderDialog(<GuardianOrdersPanel />)
  const trigger = screen.getByRole('button', { name: 'Record offsite order' })
  expect(screen.queryByRole('button', { name: 'Historical orders' })).toBeNull()
  trigger.focus()
  await user.keyboard('{ArrowDown}')
  const create = await screen.findByRole('menuitem', {
    name: /Record new order/,
  })
  await waitFor(() => expect(create).toHaveFocus())
  await user.keyboard('{Enter}')
  expect(
    await screen.findByRole('dialog', { name: 'Record offsite order' })
  ).toBeVisible()
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await waitFor(() => expect(trigger).toHaveFocus())
  await user.click(trigger)
  await user.click(
    await screen.findByRole('menuitem', { name: /Historical orders/ })
  )
  expect(
    await screen.findByRole('dialog', { name: 'Historical orders' })
  ).toBeVisible()
  expect(
    screen.getByRole('region', { name: 'Batch summary' }).parentElement
  ).toHaveClass('lg:grid-cols-2')
  expect(screen.getByRole('button', { name: 'Review batch' })).toBeDisabled()
  expect(
    screen.getByRole('button', { name: 'Add historical order' })
  ).toBeEnabled()
})

it('separates offsite customer and payment fields on desktop and stacks narrow inputs', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } })
  await renderDialog(<OffsiteOrderDialog onClose={vi.fn()} />)
  const info = screen.getByRole('region', { name: 'Order information' })
  const payment = screen.getByRole('region', { name: 'Payment and delivery' })
  expect(info.parentElement).toHaveClass('grid-cols-1', 'lg:grid-cols-2')
  expect(info).toHaveClass('lg:overflow-y-auto')
  expect(payment).toHaveClass('lg:overflow-y-auto')
  const lookup = within(info).getByLabelText('Search by username, ID or email')
  expect(lookup.parentElement).toHaveClass('grid-cols-1', '@lg:grid-cols-2')
  expect(within(info).getByLabelText('Customer')).toBeDisabled()
  expect(within(info).getByLabelText('Service')).toBeVisible()
  expect(within(info).getByLabelText('Internal note')).toBeEnabled()
  expect(within(payment).getByLabelText('Payment record')).toHaveValue('new')
  const date = within(payment).getByLabelText('Received at (Beijing time)')
  expect(date.closest('[role="group"]')).toHaveClass('@max-md:col-span-full')
  expect(date.closest('[role="group"]')?.parentElement).toHaveClass(
    'grid-cols-1'
  )
  expect(within(payment).getByLabelText('Fulfillment')).toHaveValue('paid')
  expect(screen.getByRole('button', { name: 'Review payment' })).toBeDisabled()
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
            external_order_no: 'HISTORY-RECEIPT-012345678901234567890',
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
  expect(
    screen.getByRole('dialog', { name: 'Add historical order' })
  ).toBeVisible()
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
  expect(screen.getByLabelText('Fulfillment')).toBeDisabled()
  expect(screen.getByLabelText('Fulfillment')).toHaveValue('delivered')
  expect(
    screen.getByText(/Enter the original expiry date for each item/)
  ).toBeVisible()
  expect(screen.queryByText(/Leave expiry blank/)).toBeNull()
  await userEvent.selectOptions(
    screen.getByLabelText('External revenue'),
    await screen.findByRole('option', { name: /#10/ })
  )
  expect(
    screen.getByText('HISTORY-RECEIPT-012345678901234567890')
  ).toBeVisible()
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

it('limits stale offsite account quotes to monthly and keeps IP unavailable', async () => {
  const periods = [
    {
      billing_period: 'quarterly',
      amount_cents: 142200,
      recommended_expires_at: 1899964800,
    },
    {
      billing_period: 'yearly',
      amount_cents: 568800,
      recommended_expires_at: 1923724800,
    },
    {
      billing_period: 'monthly',
      amount_cents: 47400,
      recommended_expires_at: 1894867200,
    },
  ]
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: [
        {
          item: {
            id: 42,
            label: 'Claude Pro',
            item_type: 'finished_account',
            expires_at: 1892188800,
          },
          renewable: true,
          periods,
        },
        {
          item: {
            id: 43,
            label: 'Home IP',
            item_type: 'ip',
            expires_at: 1892188800,
          },
          renewable: true,
          periods,
        },
      ],
    },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: { trade_no: 'test' } } })
  await renderDialog(
    <OffsiteOrderDialog
      service={{
        id: 99,
        title: 'Premium AI Pro',
        kind: 'deployment',
        asset_label: '',
        user_id: 3,
        service_id: 2,
        status: 'active',
        initial_order_id: 10,
        source: 'order',
        created_at: 1,
        updated_at: 1,
      }}
      onClose={vi.fn()}
    />
  )
  expect(
    await screen.findByRole('checkbox', { name: 'Home IP' })
  ).toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Claude Pro' }))
  expect(
    screen.queryByRole('combobox', { name: 'Claude Pro' })
  ).not.toBeInTheDocument()
  await userEvent.click(
    screen.getByRole('button', { name: 'Use quoted amount' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Review payment' }))
  expect(screen.getByRole('alertdialog')).toHaveTextContent('Monthly payment')
  await userEvent.click(
    screen.getByRole('button', { name: 'Payment verified, register' })
  )
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/guardian/admin/orders/offsite',
      expect.objectContaining({
        expected_reference_cents: 47400,
        items: [{ customer_service_item_id: 42, billing_period: 'monthly' }],
      })
    )
  )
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

it('keeps one renewal entry per eligible profile, separate from item maintenance and history', async () => {
  const machine = {
    id: 11,
    item_type: 'mac_machine',
    label: 'Machine A',
    resource_ref: 'asset-A',
    status: 'active',
    expires_at: 1892188800,
  }
  const profile = {
    id: 7,
    user_id: 3,
    username: 'alice',
    service_id: 4,
    kind: 'mac_mini',
    title: 'Studio',
    initial_trade_no: 'ORDER-7',
    initial_order_id: 9,
    asset_label: 'asset-A',
    status: 'active',
    items: [machine],
  }
  const profiles = [
    profile,
    { ...profile, id: 8, status: 'paused' },
    { ...profile, id: 9, items: [{ ...machine, status: 'terminated' }] },
    { ...profile, id: 10, items: [{ ...machine, pending_order_id: 91 }] },
    { ...profile, id: 11, items: [{ ...machine, item_type: 'ip' }] },
  ]
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    let data: unknown = { items: profiles, total: profiles.length }
    if (url.endsWith('/events')) {
      data = { orders: [], reminders: [], events: [] }
    }
    if (url.endsWith('/services')) data = []
    if (url.endsWith('/renewal-reminder-setting')) data = { enabled: false }
    if (url.endsWith('/offsite-quote')) {
      data = [{ item: machine, periods: [], renewable: false }]
    }
    return { data: { success: true, data } }
  })
  const user = userEvent.setup()
  await renderDialog(<GuardianCustomerServicesPanel />)
  const renew = await screen.findByRole('button', { name: 'Renew' })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: { id: 12 } } })
  expect(screen.getByText('Service profiles')).toBeVisible()
  expect(
    screen.getByRole('columnheader', { name: 'Profile status' })
  ).toBeVisible()
  expect(screen.getByText('No active items')).toBeVisible()
  expect(screen.getByText('Renewal in progress')).toBeVisible()
  const row = screen.getByRole('row', { name: /Renew$/ })
  expect(within(row).getByText('ORDER-7')).toBeVisible()
  await user.click(within(row).getByRole('button', { name: 'Manage' }))
  const info = await screen.findByRole('region', { name: 'Service profile' })
  const items = screen.getByRole('region', { name: 'Renewable items' })
  expect(info.parentElement).toHaveClass('lg:grid-cols-2')
  expect(items).toHaveClass('lg:overflow-y-auto')
  expect(screen.queryByRole('button', { name: 'Quote and renew' })).toBeNull()
  await user.click(
    within(info).getByRole('button', { name: 'History & reminders' })
  )
  expect(await screen.findByText('No orders yet')).toBeVisible()
  await user.click(within(items).getByRole('button', { name: 'Edit' }))
  expect(within(items).getByLabelText('Resource identifier')).toHaveValue(
    'asset-A'
  )
  expect(
    within(items).queryByRole('button', { name: 'Add renewable item' })
  ).toBeNull()
  await user.click(within(items).getByRole('button', { name: 'Cancel' }))
  await user.click(
    within(items).getByRole('button', { name: 'Add renewable item' })
  )
  expect(within(items).getByLabelText('Item type')).toHaveValue('mac_account')
  await user.selectOptions(
    within(items).getByLabelText('Item type'),
    'mac_machine'
  )
  await user.type(
    within(items).getByLabelText('Resource identifier'),
    'asset-A'
  )
  const saveItem = within(items).getByRole('button', { name: 'Save item' })
  expect(saveItem).toBeDisabled()
  await user.click(
    within(items).getByRole('checkbox', { name: /separate resource/ })
  )
  expect(saveItem).toBeEnabled()
  await user.type(within(items).getByLabelText('Resource identifier'), '-2')
  expect(within(items).queryByRole('checkbox')).toBeNull()
  expect(post).not.toHaveBeenCalled()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await user.click(renew)
  expect(
    await screen.findByRole('dialog', { name: 'Renewal quote and payment' })
  ).toBeVisible()
  expect(get).toHaveBeenCalledWith(
    '/api/guardian/admin/customer-services/7/offsite-quote'
  )
})

it('puts the no-order exception under More and asks before duplicating a customer product', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
    let data: unknown = { items: [], total: 0 }
    if (url.endsWith('/services')) {
      data = [{ id: 4, route: 'mac_mini', title: 'Studio' }]
    }
    if (url.endsWith('/renewal-reminder-setting')) data = { enabled: false }
    if (config?.params?.user_id === 3) {
      data = {
        items: [
          {
            id: 7,
            user_id: 3,
            service_id: 4,
            title: 'Original Studio',
            asset_label: 'mac-7',
            status: 'active',
          },
        ],
        total: 1,
      }
    }
    return { data: { success: true, data } }
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: { id: 8 } } })
  const user = userEvent.setup()
  await renderDialog(<GuardianCustomerServicesPanel />)
  expect(screen.queryByRole('button', { name: 'Backfill service' })).toBeNull()
  const more = screen.getByRole('button', { name: 'More' })
  more.focus()
  await user.keyboard('{ArrowDown}')
  const create = await screen.findByRole('menuitem', {
    name: /Create profile without order/,
  })
  await waitFor(() => expect(create).toHaveFocus())
  await user.keyboard('{Enter}')
  const dialog = await screen.findByRole('dialog', {
    name: 'Create profile without order',
  })
  expect(more).toHaveAttribute('aria-expanded', 'false')
  expect(
    within(dialog).getByRole('region', { name: 'Service profile' })
      .parentElement
  ).toHaveClass('lg:grid-cols-2')
  expect(
    within(dialog).getByRole('region', { name: 'Renewable items' })
  ).toHaveClass('lg:overflow-y-auto')
  const save = within(dialog).getByRole('button', { name: 'Create profile' })
  expect(save).toBeDisabled()
  await user.type(within(dialog).getByLabelText('User ID'), '3')
  await user.selectOptions(
    within(dialog).getByLabelText('Service catalog item'),
    '4'
  )
  await waitFor(() => expect(save).toBeEnabled())
  await user.click(save)
  const warning = await screen.findByRole('alertdialog')
  expect(warning).toHaveTextContent('Original Studio')
  expect(get).toHaveBeenCalledWith(
    '/api/guardian/admin/customer-services',
    expect.objectContaining({ params: expect.objectContaining({ user_id: 3 }) })
  )
  expect(post).not.toHaveBeenCalled()
  await user.click(within(warning).getByRole('button', { name: 'Cancel' }))
  await user.click(save)
  await user.click(
    await screen.findByRole('button', { name: 'Create separate profile' })
  )
  await waitFor(() => expect(post).toHaveBeenCalledOnce())
  expect(post).toHaveBeenCalledWith(
    '/api/guardian/admin/customer-services',
    expect.objectContaining({
      user_id: 3,
      service_id: 4,
      initial_order_id: null,
    })
  )
})

it.each(['paid', 'in_progress'] as const)(
  'completes a %s renewal through one action and preserves the expiry override',
  async (initial) => {
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { success: true, data: order } })
    const put = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ data: { success: true, data: order } })
    const user = userEvent.setup()
    const close = vi.fn()
    await renderDialog(
      <GuardianOrderDialog
        order={{
          ...order,
          status: initial,
          order_kind: 'renewal',
          renewal_items: [
            {
              id: 42,
              order_id: 9,
              customer_service_id: 7,
              customer_service_item_id: 12,
              item_type: 'mac_machine',
              plan_code: '',
              item_label: 'Machine',
              resource_ref: '',
              billing_period: 'monthly',
              period_months: 1,
              amount_cents: 59900,
              before_expires_at: 1892188800,
              applied_expires_at: 0,
              created_at: 1,
            },
          ],
        }}
        onSaved={vi.fn()}
        onClose={close}
      />
    )
    expect(
      screen.queryByRole('button', { name: 'Confirm renewal & extend' })
    ).toBeNull()
    expect(screen.queryByRole('button', { name: 'Adjust expiry' })).toBeNull()
    await user.selectOptions(screen.getByLabelText('Status'), 'delivered')
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Adjust expiry' }))
    await user.type(
      screen.getByLabelText('Override new expiry (optional, Beijing time)'),
      '2030-02-01 08:00'
    )
    await user.type(screen.getByLabelText('Message to the customer'), ' Done ')
    await user.click(
      screen.getByRole('button', { name: 'Confirm renewal & extend' })
    )
    await waitFor(() => expect(close).toHaveBeenCalledOnce())
    expect(put).not.toHaveBeenCalled()
    expect(post).toHaveBeenCalledOnce()
    expect(post).toHaveBeenCalledWith(
      '/api/guardian/admin/orders/9/confirm-renewal',
      {
        admin_note: 'Done',
        items: [
          {
            renewal_item_id: 42,
            applied_expires_at: Date.UTC(2030, 1, 1) / 1000,
          },
        ],
      }
    )
  }
)

it.each([false, true])(
  'only offers missing profiles for renewable orders and never adds an account to an IP-only order (IP %s)',
  async (hasIP) => {
    vi.spyOn(api, 'get').mockImplementation(async (url) => ({
      data: {
        success: true,
        data: url.endsWith('/services')
          ? [{ id: 4, title: 'Setup', renewable_account_enabled: false }]
          : { items: [], total: 0 },
      },
    }))
    const user = userEvent.setup()
    await renderDialog(
      <GuardianOrderDialog
        order={{
          ...order,
          status: 'delivered',
          ip_option_id: hasIP ? 'residential' : '',
          ip_option_name: hasIP ? 'Home IP' : '',
        }}
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />
    )
    if (!hasIP) {
      await waitFor(() => expect(clients[0].isFetching()).toBe(0))
      expect(
        screen.queryByText(
          'No renewable service profile linked to this order yet.'
        )
      ).toBeNull()
      return
    }
    await user.click(
      await screen.findByRole('button', { name: 'Create missing profile' })
    )
    const items = screen.getByRole('region', { name: 'Renewable items' })
    expect(within(items).getByText('Home IP')).toBeVisible()
    expect(
      within(items).getAllByLabelText('Expires at (Beijing time)')
    ).toHaveLength(1)
  }
)

it('lets admins backfill a customer and catalog item without a reseller assignment', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.endsWith('/services')
        ? [{ id: 4, title: 'Seoul Mac', route: 'mac_mini' }]
        : { items: [], total: 0 },
    },
  }))
  await renderDialog(
    <BackfillCustomerServiceDialog onClose={vi.fn()} onSaved={vi.fn()} />
  )
  const customer = screen.getByRole('spinbutton', { name: 'User ID' })
  const service = screen.getByRole('combobox', { name: 'Service catalog item' })
  await userEvent.type(customer, '19')
  await userEvent.selectOptions(
    service,
    await screen.findByRole('option', { name: /Seoul Mac/ })
  )
  expect(customer).toHaveValue(19)
  expect(service).toHaveValue('4')
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  await userEvent.click(
    screen.getByRole('button', { name: 'Add renewable item' })
  )
  await userEvent.selectOptions(
    screen.getAllByLabelText('Item type')[1],
    'mac_machine'
  )
  const create = screen.getByRole('button', { name: 'Create profile' })
  await waitFor(() => expect(create).toBeEnabled())
  await userEvent.click(create)
  const review = await screen.findByRole('alertdialog')
  expect(review).toHaveTextContent('Check similar items')
  expect(post).not.toHaveBeenCalled()
  await userEvent.click(within(review).getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByLabelText('Reseller user ID')).not.toBeInTheDocument()
})

it('inherits the original Mac account and labels when creating an order profile', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.endsWith('/services') ? [] : { items: [], total: 0 },
    },
  }))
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
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'refunded')
  expect(
    screen.queryByRole('button', { name: 'Create missing profile' })
  ).toBeNull()
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'delivered')
  await userEvent.click(
    screen.getByRole('button', { name: 'Create missing profile' })
  )
  expect(screen.queryByLabelText('Display label')).toBeNull()
  expect(
    within(screen.getByRole('region', { name: 'Service profile' })).getByText(
      order.trade_no
    )
  ).toBeVisible()
  expect(screen.getByText('Claude Pro')).toBeVisible()
  await userEvent.click(
    screen.getByRole('button', { name: 'Edit inherited details' })
  )
  expect(screen.getByLabelText('Claude tier')).toHaveValue('claude_pro')
  expect(screen.getAllByLabelText('Display label')[0]).toHaveValue('Mac A')
  expect(screen.getAllByLabelText('Display label')[1]).toHaveValue('Claude Pro')
})

it('keeps a legacy renewal without item snapshots on the original status path', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: order } })
  await renderDialog(
    <GuardianOrderDialog
      order={{ ...order, order_kind: 'renewal', customer_service_id: 7 }}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />
  )
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'delivered')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      '/api/guardian/admin/orders/9',
      expect.objectContaining({ status: 'delivered' })
    )
  )
  expect(post).not.toHaveBeenCalled()
})

it('checks all pages for an already-linked original order and prevents a second submission', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
    if (url.endsWith('/services')) {
      return { data: { success: true, data: [{ id: 4, route: 'mac_mini' }] } }
    }
    const linked = config?.params?.p === 2
    const items = linked
      ? [{ id: 80, user_id: 3, service_id: 4, initial_order_id: 9 }]
      : Array.from({ length: 50 }, (_, i) => ({
          id: i + 100,
          user_id: 3,
          service_id: 3,
          initial_order_id: i + 51,
        }))
    return { data: { success: true, data: { items, total: 51 } } }
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  await renderDialog(
    <GuardianOrderDialog
      order={{ ...order, route: 'mac_mini', status: 'delivered' }}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Create missing profile' })
  )
  expect(
    await screen.findByText('This order already has a service profile.')
  ).toBeVisible()
  expect(get).toHaveBeenCalledWith('/api/guardian/admin/customer-services', {
    params: { user_id: 3, p: 2, page_size: 50 },
  })
  expect(screen.getByRole('button', { name: 'Create profile' })).toBeDisabled()
  expect(post).not.toHaveBeenCalled()
})

it('creates a missing profile against its original purchase and closes the stale order after success', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.endsWith('/services')
        ? [{ id: 4, route: 'any', renewable_account_enabled: true }]
        : { items: [], total: 0 },
    },
  }))
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: { id: 12 } } })
  const close = vi.fn()
  const saved = vi.fn()
  await renderDialog(
    <GuardianOrderDialog
      order={{ ...order, status: 'delivered' }}
      onClose={close}
      onSaved={saved}
    />
  )
  await userEvent.click(
    await screen.findByRole('button', { name: 'Create missing profile' })
  )
  const create = screen.getByRole('button', { name: 'Create profile' })
  await waitFor(() => expect(create).toBeEnabled())
  await userEvent.click(create)
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(saved).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledWith(
    '/api/guardian/admin/customer-services',
    expect.objectContaining({
      initial_order_id: 9,
      user_id: undefined,
      service_id: undefined,
      items: [expect.objectContaining({ item_type: 'finished_account' })],
    })
  )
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

it('confirms each email separately using the saved order and masked account address', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.endsWith('/services')
        ? []
        : {
            recipient: 'b***@example.test',
            receipt: { email_status: 'sent', retry_after: 0 },
            delivery: { email_status: 'uncertain', retry_after: 0 },
          },
    },
  }))
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const put = vi.spyOn(api, 'put')
  await renderDialog(
    <GuardianOrderDialog
      order={{ ...order, status: 'delivered' }}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />
  )
  expect(get).not.toHaveBeenCalledWith('/api/guardian/admin/orders/9/emails')
  await userEvent.click(screen.getByRole('button', { name: 'Order emails' }))
  expect(await screen.findByText('b***@example.test')).toBeVisible()
  expect(get).toHaveBeenCalledWith('/api/guardian/admin/orders/9/emails')
  expect(screen.getByText('Delivery outcome unknown')).toBeVisible()
  const delivery = screen.getByRole('button', {
    name: 'Resend delivery notification',
  })
  await userEvent.click(delivery)
  const confirm = within(await screen.findByRole('alertdialog'))
  expect(confirm.getByText(/b\*\*\*@example.test/)).toBeVisible()
  await userEvent.click(confirm.getByRole('button', { name: 'Cancel' }))
  expect(post).not.toHaveBeenCalled()
  await userEvent.click(delivery)
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Send',
    })
  )
  expect(post).toHaveBeenCalledWith(
    '/api/guardian/admin/orders/9/delivery/email',
    {}
  )
  await userEvent.click(
    await screen.findByRole('button', { name: 'Resend payment receipt' })
  )
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Send',
    })
  )
  expect(post).toHaveBeenCalledWith(
    '/api/guardian/admin/orders/9/receipt/email',
    {}
  )
  expect(post).toHaveBeenCalledTimes(2)
  expect(put).not.toHaveBeenCalled()
})

it.each([
  ['', 'no_email', 0],
  ['b***@example.test', 'sending', 0],
  ['b***@example.test', 'sent', 53],
] as const)(
  'prevents a receipt send for %s with status %s and cooldown %d',
  async (recipient, email_status, retry_after) => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: { recipient, receipt: { email_status, retry_after } },
      },
    })
    await renderDialog(
      <GuardianOrderDialog order={order} onClose={vi.fn()} onSaved={vi.fn()} />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Order emails' }))
    expect(
      await screen.findByRole('button', { name: /^(Re)?send payment receipt/i })
    ).toBeDisabled()
    expect(screen.queryByText('Delivery notification')).not.toBeInTheDocument()
  }
)
