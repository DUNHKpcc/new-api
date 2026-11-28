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
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createInstance } from 'i18next'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nextProvider, initReactI18next } from 'react-i18next'

import type { PlatformOrderQueryResult } from '../types'

const order = {
  id: 1,
  user_id: 42,
  amount: 100,
  money: 99,
  trade_no: 'wallet-42',
  payment_method: 'stripe',
  payment_provider: 'stripe',
  create_time: 1_700_000_000,
  complete_time: 1_700_000_010,
  status: 'success' as const,
}

const pendingOrder = {
  ...order,
  id: 2,
  trade_no: 'SUBUSR42NOpending',
  status: 'pending' as const,
  complete_time: 0,
}

const { PlatformOrders } = await import('../components/platform-orders')

const i18n = createInstance()
await i18n.use(initReactI18next).init({
  lng: 'en',
  resources: { en: { translation: {} } },
})

function renderPlatformOrders(overrides?: Partial<PlatformOrderQueryResult>) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  const queryData: PlatformOrderQueryResult = {
    items: [order, pendingOrder],
    total: 2,
    truncated: false,
    scannedCount: 2,
    totalInRange: 2,
    preloadedUsers: {},
    availablePaymentMethods: ['stripe'],
    ...overrides,
  }
  client.setQueryDefaults(['revenue', 'platform-orders'], {
    initialData: queryData,
  })
  client.setQueryDefaults(['revenue', 'platform-order-context'], {
    initialData: {
      users: { '42': { id: 42, username: 'alice', display_name: 'Alice' } },
      subscriptions: {},
      planTitles: {},
    },
  })
  client.setQueryDefaults(['revenue', 'platform-order-plans'], {
    initialData: [],
  })
  const markup = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client },
      createElement(I18nextProvider, { i18n }, createElement(PlatformOrders))
    )
  )
  client.clear()
  return markup
}

describe('platform order display', () => {
  test('shows the credited amount separately from the payment amount without duplicate user id column', () => {
    const markup = renderPlatformOrders()

    assert.match(markup, />Amount<\/th>/)
    assert.match(markup, />Payment<\/th>/)
    assert.doesNotMatch(markup, />User ID<\/th>/)
    assert.match(markup, /alice/)
    assert.match(markup, /#42/)
    assert.match(markup, />\$100<\/td>/)
    assert.match(markup, />99<\/td>/)
  })

  test('renders username search and detail field filters', () => {
    const markup = renderPlatformOrders()

    assert.match(markup, /data-platform-orders-filters="true"/)
    assert.match(markup, /aria-label="Search field"/)
    assert.match(
      markup,
      /placeholder="Search by order number or username\.\.\."/
    )
    assert.match(markup, /aria-label="Status"/)
    assert.match(markup, /aria-label="Order type"/)
    assert.match(markup, /aria-label="Payment Method"/)
  })

  test('shows pending status, subscription badge, and manual completion action', () => {
    const markup = renderPlatformOrders()

    assert.match(markup, />Pending<\/span>/)
    assert.match(markup, />Complete Order<\/button>/)
    assert.match(markup, /SUBUSR42NOpending/)
    assert.match(markup, />Recharge<\/span>/)
    assert.match(markup, />Subscription<\/span>/)
  })

  test('shows a range notice when detail filtering hits the scan cap', () => {
    const markup = renderPlatformOrders({
      truncated: true,
      scannedCount: 1000,
      totalInRange: 1450,
    })

    assert.match(markup, /Detail filters scanned the latest 1,000 of 1,450/)
  })
})
