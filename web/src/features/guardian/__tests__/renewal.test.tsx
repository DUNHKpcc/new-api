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
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { TFunction } from 'i18next'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { CheckoutDialog } from '../components/checkout-dialog'
import { GuardianCustomerServices } from '../components/customer-services'
import { RenewalCheckoutDialog } from '../components/renewal-checkout-dialog'
import {
  computeRecommendedRenewalExpiry,
  formatBeijingTimestamp,
  parseBeijingTimestampInput,
} from '../lib/price'
import { buildReceiptDocument } from '../lib/receipt-document'
import type {
  GuardianCustomerService,
  GuardianCustomerServiceRenewalQuoteResponse,
  GuardianReceipt,
  GuardianService,
} from '../types'

let client: QueryClient

afterEach(() => {
  cleanup()
  client?.clear()
  vi.restoreAllMocks()
})

it('shows optional IP add-ons without forcing IP selection and supports adding one', async () => {
  const service: GuardianService = {
    id: 12,
    title: 'Claude MAX Finished Account',
    subtitle: 'Ready to use',
    description: '',
    features: [],
    price_cents: 35000,
    delivery_note: '',
    badge: '',
    route: 'vps',
    ip_mode: 'optional',
    ip_enabled: false,
    ip_options: [
      {
        id: 'ip-us-1',
        name: 'US Residential IP',
        description: 'Static dedicated IP',
        price_cents: 6000,
        quarter_price_cents: 16500,
        annual_price_cents: 60000,
        enabled: true,
      },
    ],
    enabled: true,
    sort_order: 0,
    created_at: 1,
    updated_at: 1,
  }
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/guardian/services') {
      return {
        data: {
          success: true,
          data: {
            after_sales_terms: { deployment: 'Terms text', mac: 'Mac terms' },
            services: [service],
            pay_methods: [{ type: 'alipay', name: 'Alipay' }],
            purchase_enabled: true,
          },
        },
      }
    }
    return {
      data: { success: true, data: { discovery_channel: 'github' } },
    }
  })

  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <CheckoutDialog
          service={service}
          payMethods={[{ type: 'alipay', name: 'Alipay' }]}
          onClose={() => undefined}
        />
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )

  expect(await screen.findByText('No IP add-on')).toBeVisible()
  expect(screen.getByText('US Residential IP')).toBeVisible()
  // Default price excludes IP (CNY 350).
  expect(screen.getByRole('button', { name: /350/ })).toBeVisible()

  await userEvent.click(screen.getByText('US Residential IP'))
  // Selecting IP updates total to 350 + 60 = 410.
  expect(screen.getByRole('button', { name: /410/ })).toBeVisible()
  expect(
    screen.queryByRole('radio', { name: /Quarterly|Yearly/ })
  ).not.toBeInTheDocument()

  await userEvent.click(screen.getByText('No IP add-on'))
  expect(screen.getByRole('button', { name: /350/ })).toBeVisible()
})

function renderLegacyBundleRenewal(initialItemIds: number[]) {
  const item = {
    customer_service_id: 7,
    user_id: 1,
    plan_code: '',
    resource_ref: '',
    status: 'active' as const,
    expires_at: 1892188800,
    last_renewed_order_id: 0,
    created_at: 1,
    updated_at: 1,
  }
  const monthly = {
    billing_period: 'monthly' as const,
    period_months: 1,
    recommended_expires_at: 1894867200,
  }
  const quarterly = {
    billing_period: 'quarterly' as const,
    period_months: 3,
    recommended_expires_at: 1899964800,
  }
  const yearly = {
    billing_period: 'yearly' as const,
    period_months: 12,
    recommended_expires_at: 1923724800,
  }
  const data: GuardianCustomerServiceRenewalQuoteResponse = {
    purchase_enabled: true,
    pay_methods: [{ type: 'alipay', name: 'Alipay' }],
    quote: {
      service_title: 'Premium AI Pro',
      service_route: 'any',
      invoice_enabled: false,
      after_sales_terms: 'Terms',
      default_contact_type: 'telegram',
      default_contact: '@buyer',
      customer_service: {
        id: 7,
        user_id: 1,
        service_id: 2,
        initial_order_id: 100,
        title: 'Premium AI Pro',
        kind: 'deployment',
        asset_label: '',
        status: 'active',
        source: 'order',
        created_at: 1,
        updated_at: 1,
      },
      items: [
        {
          item: {
            ...item,
            id: 71,
            item_type: 'finished_account',
            label: 'Claude Pro',
          },
          renewable: true,
          periods: [
            { ...quarterly, amount_cents: 142200 },
            { ...yearly, amount_cents: 568800 },
            { ...monthly, amount_cents: 47400 },
          ],
        },
        {
          item: {
            ...item,
            id: 72,
            item_type: 'ip',
            label: 'Home IP',
            plan_code: 'home',
          },
          renewable: true,
          periods: [
            { ...yearly, amount_cents: 51990 },
            { ...quarterly, amount_cents: 19990 },
            { ...monthly, amount_cents: 6990 },
          ],
        },
        {
          item: {
            ...item,
            id: 73,
            item_type: 'ip',
            label: 'Legacy IP',
            plan_code: 'old',
          },
          renewable: true,
          periods: [{ ...yearly, amount_cents: 51990 }],
        },
      ],
    },
  }
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <RenewalCheckoutDialog
        data={data}
        initialItemIds={initialItemIds}
        onClose={vi.fn()}
      />
    </QueryClientProvider>
  )
}

it('does not charge a different item when the requested IP has no monthly quote', async () => {
  renderLegacyBundleRenewal([73])
  expect(screen.getByRole('checkbox', { name: /Claude Pro/ })).not.toBeChecked()
  expect(screen.getByRole('checkbox', { name: /Home IP/ })).not.toBeChecked()
  await userEvent.click(
    screen.getByRole('checkbox', {
      name: 'I have read and agree to the after-sales terms',
    })
  )
  expect(screen.getByRole('button', { name: 'Pay ¥0' })).toBeDisabled()
})

it('highlights unchecked terms without adding a message when paying for a renewal with Enter', async () => {
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('test only'))
  renderLegacyBundleRenewal([71])
  const pay = screen.getByRole('button', { name: 'Pay ¥474' })
  const consent = screen.getByRole('checkbox', {
    name: 'I have read and agree to the after-sales terms',
  })
  const dialog = screen.getByRole('dialog')
  const originalText = dialog.textContent
  await waitFor(() =>
    expect(dialog.contains(document.activeElement)).toBe(true)
  )
  pay.focus()
  await userEvent.keyboard('{Enter}')
  expect(dialog.textContent).toBe(originalText)
  expect(consent).toHaveFocus()
  expect(consent).toHaveAttribute('aria-invalid', 'true')
  expect(consent).not.toBeChecked()
  expect(post).not.toHaveBeenCalled()
  await userEvent.click(consent)
  expect(consent).not.toHaveAttribute('aria-invalid', 'true')
  expect(post).not.toHaveBeenCalled()
  await userEvent.click(pay)
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
  expect(post).toHaveBeenCalledWith(
    '/api/guardian/orders/renewal',
    expect.objectContaining({
      accept_after_sales_terms: true,
      after_sales_terms: 'Terms',
      expected_amount_cents: 47400,
    })
  )
})

it('submits only monthly IP and account amounts when a stale bundle quote lists longer periods first', async () => {
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('test only'))
  renderLegacyBundleRenewal([71, 72, 73])
  expect(screen.queryAllByLabelText('Renewal period')).toHaveLength(0)
  expect(screen.getAllByText('Monthly payment')).toHaveLength(2)
  expect(screen.getByRole('checkbox', { name: /Legacy IP/ })).toHaveAttribute(
    'aria-disabled',
    'true'
  )
  expect(
    screen.queryByRole('option', { name: /Quarterly|Yearly/ })
  ).not.toBeInTheDocument()
  await userEvent.click(
    screen.getByRole('checkbox', {
      name: 'I have read and agree to the after-sales terms',
    })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Pay ¥543.90' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/guardian/orders/renewal',
      expect.objectContaining({
        items: [
          { customer_service_item_id: 71, billing_period: 'monthly' },
          { customer_service_item_id: 72, billing_period: 'monthly' },
        ],
        expected_amount_cents: 54390,
      })
    )
  )
})

it('supports bundled renewal for overseas Mac machine and account items', async () => {
  const futureUnix = Math.floor(Date.now() / 1000) + 5 * 86400
  const macItem = {
    id: 71,
    customer_service_id: 7,
    user_id: 1,
    item_type: 'mac_machine' as const,
    plan_code: '',
    label: 'Seoul Mac mini M4',
    resource_ref: 'kr-mac-064',
    status: 'active' as const,
    expires_at: futureUnix,
    last_renewed_order_id: 0,
    created_at: 1,
    updated_at: 1,
  }
  const accountItem = {
    id: 72,
    customer_service_id: 7,
    user_id: 1,
    item_type: 'mac_account' as const,
    plan_code: 'claude_max',
    label: 'Claude MAX',
    resource_ref: 'u***@example.com',
    status: 'active' as const,
    expires_at: futureUnix,
    last_renewed_order_id: 0,
    created_at: 1,
    updated_at: 1,
  }
  const customerService: GuardianCustomerService = {
    id: 7,
    user_id: 1,
    service_id: 21,
    initial_order_id: 100,
    title: 'Seoul Mac mini M4',
    kind: 'mac_mini',
    asset_label: 'kr-mac-064',
    status: 'active',
    source: 'order',
    created_at: 1,
    updated_at: 1,
    items: [macItem, accountItem],
  }
  const quoteResponse: GuardianCustomerServiceRenewalQuoteResponse = {
    purchase_enabled: true,
    pay_methods: [{ type: 'alipay', name: 'Alipay' }],
    quote: {
      customer_service: customerService,
      service_title: 'Seoul Mac mini M4',
      service_route: 'mac_mini',
      invoice_enabled: false,
      after_sales_terms: 'Mac renewal terms',
      default_contact_type: 'telegram',
      default_contact: '@macuser',
      items: [
        {
          item: macItem,
          renewable: true,
          periods: [
            {
              billing_period: 'monthly',
              period_months: 1,
              amount_cents: 50000,
              recommended_expires_at: futureUnix + 30 * 86400,
            },
            {
              billing_period: 'quarterly',
              period_months: 3,
              amount_cents: 135000,
              recommended_expires_at: futureUnix + 90 * 86400,
            },
            {
              billing_period: 'yearly',
              period_months: 12,
              amount_cents: 500000,
              recommended_expires_at: futureUnix + 365 * 86400,
            },
          ],
        },
        {
          item: accountItem,
          tiers: [
            { plan_code: 'claude_pro', amount_cents: 15000 },
            { plan_code: 'claude_max', amount_cents: 24000 },
            { plan_code: 'claude_ultra', amount_cents: 43000 },
          ],
          renewable: true,
          periods: [
            {
              billing_period: 'monthly',
              period_months: 1,
              amount_cents: 24000,
              recommended_expires_at: futureUnix + 30 * 86400,
            },
          ],
        },
      ],
    },
  }
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/guardian/customer-services') {
      return { data: { success: true, data: [customerService] } }
    }
    if (url === '/api/guardian/customer-services/7/renewal-quote') {
      return { data: { success: true, data: quoteResponse } }
    }
    return { data: { success: true, data: null } }
  })

  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <GuardianCustomerServices />
    </QueryClientProvider>
  )

  expect((await screen.findAllByText('kr-mac-064')).length).toBeGreaterThan(0)
  expect(screen.getByText('Claude MAX')).toBeVisible()

  await userEvent.click(screen.getByRole('button', { name: 'Renew all' }))
  await waitFor(() =>
    expect(screen.getByText('Select items to renew')).toBeVisible()
  )
  // Combined total = 500 + 240 = 740.
  expect(screen.getByRole('button', { name: /740/ })).toBeVisible()
  const machinePeriod = screen.getByRole('combobox', { name: 'Renewal period' })
  await userEvent.selectOptions(machinePeriod, 'quarterly')
  expect(screen.getByRole('button', { name: 'Pay ¥1,590' })).toBeVisible()
  await userEvent.selectOptions(machinePeriod, 'yearly')
  expect(screen.getByRole('button', { name: 'Pay ¥5,240' })).toBeVisible()
  await userEvent.selectOptions(machinePeriod, 'monthly')
  const tier = screen.getByLabelText('Renewal tier for Claude MAX')
  expect(tier).toHaveValue('claude_max')
  await userEvent.selectOptions(tier, 'claude_pro')
  expect(screen.getByRole('button', { name: /650/ })).toBeVisible()
  await userEvent.selectOptions(tier, 'claude_ultra')
  expect(screen.getByRole('button', { name: /930/ })).toBeVisible()
  await userEvent.selectOptions(tier, 'claude_max')
  expect(screen.getByRole('button', { name: /740/ })).toBeVisible()
})

it('renders renewal receipt line items cleanly without zero-price base line', () => {
  const receipt: GuardianReceipt = {
    order_kind: 'renewal',
    line_items: [
      {
        label: 'US Residential IP',
        resource_ref: 'ip-01',
        billing_period: 'quarterly',
        amount_cents: 16500,
      },
    ],
    order_id: 99,
    number: 'GRC-SVCREN99',
    trade_no: 'SVCREN99',
    service_title: 'Finished Account',
    billing_period: 'monthly',
    amount_cents: 16500,
    max_cents: 0,
    ultra_cents: 0,
    payment_method: 'alipay',
    paid_at: 1700000000,
    created_at: 1700000000,
    recipient: 'b***@example.com',
    email_status: 'sent',
    refund_state: '',
    refund_cents: null,
    refunded_at: 0,
  }
  const html = buildReceiptDocument({
    data: receipt,
    locale: 'en-US',
    t: ((key: string) => key) as unknown as TFunction,
    billingPeriod: 'Monthly payment',
  })
  expect(html).toContain('Renewal payment receipt')
  expect(html).toContain('US Residential IP (ip-01)')
  expect(html).toContain('Quarterly')
  expect(html).not.toContain('Finished Account')
})

it('computes Beijing calendar month renewal expiry with month-end clamping', () => {
  const jan31 = parseBeijingTimestampInput('2027-01-31 23:59:59')
  expect(jan31).not.toBeNull()
  const now = parseBeijingTimestampInput('2027-01-20 12:00:00')
  expect(now).not.toBeNull()
  const next = computeRecommendedRenewalExpiry(jan31 ?? 0, 1, now ?? 0)
  expect(formatBeijingTimestamp(next)).toBe('2027-02-28 23:59')

  const expired = parseBeijingTimestampInput('2027-01-10 10:00:00')
  const fromNow = computeRecommendedRenewalExpiry(expired ?? 0, 3, now ?? 0)
  expect(formatBeijingTimestamp(fromNow)).toBe('2027-04-20 23:59')
})

it('shows one card-level contact action and hides renew for pending items', async () => {
  const futureUnix = Math.floor(Date.now() / 1000) + 10 * 86400
  const customerService: GuardianCustomerService = {
    id: 9,
    user_id: 1,
    service_id: 21,
    initial_order_id: 100,
    title: 'Mac Mini M4',
    kind: 'mac_mini',
    asset_label: 'kr-mac-064',
    status: 'active',
    source: 'order',
    created_at: 1,
    updated_at: 1,
    items: [
      {
        id: 91,
        customer_service_id: 9,
        user_id: 1,
        item_type: 'mac_machine',
        plan_code: '',
        label: 'Mac Mini M4',
        resource_ref: 'kr-mac-064',
        status: 'active',
        expires_at: futureUnix,
        last_renewed_order_id: 0,
        created_at: 1,
        updated_at: 1,
      },
      {
        id: 92,
        customer_service_id: 9,
        user_id: 1,
        item_type: 'mac_account',
        plan_code: 'claude_max',
        label: 'Claude MAX',
        resource_ref: '',
        status: 'active',
        expires_at: futureUnix,
        last_renewed_order_id: 0,
        pending_order_id: 501,
        pending_order_trade_no: 'GRN501',
        pending_order_status: 'pending_payment',
        created_at: 1,
        updated_at: 1,
      },
    ],
  }

  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/guardian/customer-services') {
      return { data: { success: true, data: [customerService] } }
    }
    return { data: { success: true, data: null } }
  })

  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <GuardianCustomerServices />,
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )

  const contactButtons = await screen.findAllByRole('button', {
    name: 'Contact to renew',
  })
  expect(contactButtons).toHaveLength(1)
  expect(screen.getAllByRole('button', { name: 'Renew' })).toHaveLength(1)

  await userEvent.click(contactButtons[0])
  expect(
    await screen.findByText(
      'Mac Mini M4 #9 · Mac Mini M4 #91 / Claude MAX #92 · Renewal'
    )
  ).toBeVisible()
})
