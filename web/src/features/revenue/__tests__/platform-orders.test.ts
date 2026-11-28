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

import type { TopupRecord } from '@/features/wallet/types'

import {
  DEFAULT_PLATFORM_ORDER_FILTERS,
  filterPlatformOrders,
  getOrderUser,
  isSubscriptionOrderTradeNo,
  queryPlatformOrders,
  resolveOrderSubscription,
  type PlatformOrderContext,
} from '../lib/platform-orders'

const baseOrder: TopupRecord = {
  id: 1,
  user_id: 42,
  amount: 0,
  money: 99,
  trade_no: 'SUBUSR42NOexample',
  payment_method: 'stripe',
  payment_provider: 'stripe',
  create_time: 1_700_000_000,
  complete_time: 1_700_000_010,
  status: 'success',
}

const walletOrder: TopupRecord = {
  id: 2,
  user_id: 77,
  amount: 50,
  money: 50,
  trade_no: 'wallet-topup-77',
  payment_method: 'alipay',
  payment_provider: 'epay',
  create_time: 1_700_000_100,
  complete_time: 0,
  status: 'pending',
}

const context: PlatformOrderContext = {
  users: {
    '42': { id: 42, username: 'alice', display_name: 'Alice Chen' },
    '77': { id: 77, username: 'bob', display_name: 'Bob Wang' },
  },
  subscriptions: {
    '42': [
      {
        subscription: {
          id: 7,
          user_id: 42,
          plan_id: 3,
          status: 'active',
          source: 'order',
          start_time: 1_700_000_010,
          end_time: 1_700_100_000,
          amount_total: 1000,
          amount_used: 0,
          created_at: 1_700_000_011,
        },
      },
    ],
  },
  planTitles: { '3': 'Pro monthly' },
}

describe('platform order enrichment', () => {
  test('recognizes the subscription trade number formats used by providers', () => {
    assert.equal(isSubscriptionOrderTradeNo('SUBUSR42NOabc'), true)
    assert.equal(isSubscriptionOrderTradeNo('sub_ref_abc'), true)
    assert.equal(isSubscriptionOrderTradeNo('WAFFO_PANCAKE_SUB-42-1-abc'), true)
    assert.equal(isSubscriptionOrderTradeNo('wallet-topup-42'), false)
  })

  test('uses the existing user and subscription resources for row labels', () => {
    assert.deepEqual(getOrderUser(baseOrder, context), {
      id: 42,
      username: 'alice',
      display_name: 'Alice Chen',
    })
    assert.deepEqual(resolveOrderSubscription(baseOrder, context), {
      planId: 3,
      title: 'Pro monthly',
      matched: true,
    })
  })

  test('keeps ordinary wallet topups without a fabricated subscription', () => {
    const ordinaryOrder = { ...baseOrder, trade_no: 'wallet-42' }
    assert.equal(resolveOrderSubscription(ordinaryOrder, context), undefined)
  })
})

describe('platform order filtering and username search', () => {
  test('filters by status, order type, payment method, and subscription plan', () => {
    const orders = [baseOrder, walletOrder]

    assert.deepEqual(
      filterPlatformOrders(orders, {
        ...DEFAULT_PLATFORM_ORDER_FILTERS,
        status: 'pending',
      }).map((item) => item.id),
      [2]
    )

    assert.deepEqual(
      filterPlatformOrders(orders, {
        ...DEFAULT_PLATFORM_ORDER_FILTERS,
        orderType: 'subscription',
      }).map((item) => item.id),
      [1]
    )

    assert.deepEqual(
      filterPlatformOrders(orders, {
        ...DEFAULT_PLATFORM_ORDER_FILTERS,
        orderType: 'recharge',
        paymentMethod: 'ALIPAY',
      }).map((item) => item.id),
      [2]
    )

    assert.deepEqual(
      filterPlatformOrders(
        orders,
        {
          ...DEFAULT_PLATFORM_ORDER_FILTERS,
          planId: '3',
        },
        { context }
      ).map((item) => item.id),
      [1]
    )
  })

  test('supports searching by username, display name, order number, or combined mode', () => {
    const orders = [baseOrder, walletOrder]

    assert.deepEqual(
      filterPlatformOrders(
        orders,
        {
          ...DEFAULT_PLATFORM_ORDER_FILTERS,
          searchField: 'username',
          keyword: 'alice',
        },
        { context }
      ).map((item) => item.id),
      [1]
    )

    assert.deepEqual(
      filterPlatformOrders(
        orders,
        {
          ...DEFAULT_PLATFORM_ORDER_FILTERS,
          searchField: 'username',
          keyword: 'Bob Wang',
        },
        { context }
      ).map((item) => item.id),
      [2]
    )

    assert.deepEqual(
      filterPlatformOrders(
        orders,
        {
          ...DEFAULT_PLATFORM_ORDER_FILTERS,
          searchField: 'trade_no',
          keyword: 'alice',
        },
        { context }
      ).map((item) => item.id),
      []
    )

    assert.deepEqual(
      filterPlatformOrders(
        orders,
        {
          ...DEFAULT_PLATFORM_ORDER_FILTERS,
          searchField: 'all',
          keyword: 'wallet-topup',
        },
        { context }
      ).map((item) => item.id),
      [2]
    )
  })

  test('short-circuits explicit username search when no users match', async () => {
    let orderFetchCalls = 0
    const result = await queryPlatformOrders(
      {
        page: 1,
        pageSize: 20,
        range: { startTime: 1, endTime: 2 },
        filters: {
          ...DEFAULT_PLATFORM_ORDER_FILTERS,
          searchField: 'username',
          keyword: 'nobody',
        },
      },
      {
        fetchMatchingUsers: async () => ({
          success: true,
          data: { items: [], total: 0, page: 1, page_size: 100 },
        }),
        fetchOrdersPage: async () => {
          orderFetchCalls += 1
          return { success: true, data: { items: [], total: 0 } }
        },
      }
    )

    assert.equal(orderFetchCalls, 0)
    assert.equal(result.total, 0)
    assert.deepEqual(result.items, [])
  })

  test('resolves username search via searchUsers and applies detail filters across range pages', async () => {
    const result = await queryPlatformOrders(
      {
        page: 1,
        pageSize: 20,
        range: { startTime: 1, endTime: 2 },
        filters: {
          ...DEFAULT_PLATFORM_ORDER_FILTERS,
          searchField: 'username',
          keyword: 'alice',
          status: 'success',
          orderType: 'subscription',
          paymentMethod: 'stripe',
        },
      },
      {
        fetchMatchingUsers: async () => ({
          success: true,
          data: {
            items: [
              {
                id: 42,
                username: 'alice',
                display_name: 'Alice Chen',
              } as never,
            ],
            total: 1,
            page: 1,
            page_size: 100,
          },
        }),
        fetchOrdersPage: async () => ({
          success: true,
          data: {
            items: [baseOrder, walletOrder],
            total: 1500,
          },
        }),
      }
    )

    assert.equal(result.total, 1)
    assert.equal(result.items[0]?.id, 1)
    assert.equal(result.preloadedUsers['42']?.username, 'alice')
    assert.equal(result.truncated, true)
  })
})
