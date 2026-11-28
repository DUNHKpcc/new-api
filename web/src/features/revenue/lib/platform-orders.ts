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
import {
  getUserSubscriptions,
  getAdminPlans,
} from '@/features/subscriptions/api'
import type {
  PlanRecord,
  UserSubscriptionRecord,
} from '@/features/subscriptions/types'
import { getUser, searchUsers } from '@/features/users/api'
import type { User } from '@/features/users/types'
import { getAllBillingHistory } from '@/features/wallet/api'
import { getPaymentMethodName } from '@/features/wallet/lib/billing'
import type { TopupRecord } from '@/features/wallet/types'

import type {
  PlatformOrderFilters,
  PlatformOrderQueryResult,
  RevenueUserSummary,
} from '../types'

export type { RevenueUserSummary }

export interface PlatformOrderContext {
  users: Record<string, RevenueUserSummary>
  subscriptions: Record<string, UserSubscriptionRecord[]>
  planTitles: Record<string, string>
}

export interface ResolvedOrderSubscription {
  planId?: number
  title: string
  matched: boolean
}

export const DEFAULT_PLATFORM_ORDER_FILTERS: PlatformOrderFilters = {
  keyword: '',
  searchField: 'all',
  status: 'all',
  orderType: 'all',
  paymentMethod: 'all',
  planId: 'all',
}

export const KNOWN_PLATFORM_PAYMENT_METHODS = [
  'alipay',
  'wxpay',
  'stripe',
  'waffo',
  'waffo_pancake',
  'creem',
  'balance',
] as const

const EXTRA_PAYMENT_METHOD_LABELS: Record<string, string> = {
  waffo_pancake: 'Waffo Pancake',
  creem: 'Creem',
  balance: 'Balance',
}

const SUBSCRIPTION_ORDER_PATTERN =
  /^(sub_ref_|subusr|subbalusr|waffo_pancake_sub-)/i
const SUBSCRIPTION_MATCH_WINDOW_SECONDS = 7 * 24 * 60 * 60
const NON_ORDER_SUBSCRIPTION_SOURCES = new Set(['admin', 'pcc_agent_gift'])
const SCAN_PAGE_SIZE = 100
const MAX_SCAN_PAGES = 10
const SCAN_BATCH_CONCURRENCY = 4

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function positiveInteger(value: unknown): number | undefined {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(number) && number > 0 ? number : undefined
}

export function isSubscriptionOrderTradeNo(tradeNo: string): boolean {
  return (
    typeof tradeNo === 'string' &&
    SUBSCRIPTION_ORDER_PATTERN.test(tradeNo.trim())
  )
}

export function isSubscriptionOrder(record: TopupRecord): boolean {
  return (
    isSubscriptionOrderTradeNo(record.trade_no) ||
    positiveInteger(record.subscription_plan_id ?? record.plan_id) !== undefined
  )
}

export function getPlatformPaymentMethodLabel(
  method: string,
  t: (key: string) => string
): string {
  const normalized = trimmedString(method)
  if (!normalized) return '-'
  const extraLabel = EXTRA_PAYMENT_METHOD_LABELS[normalized.toLowerCase()]
  if (extraLabel) return t(extraLabel)
  return getPaymentMethodName(normalized, t)
}

export function hasActivePlatformOrderFilters(
  filters: PlatformOrderFilters
): boolean {
  return (
    trimmedString(filters.keyword).length > 0 ||
    filters.status !== 'all' ||
    filters.orderType !== 'all' ||
    filters.paymentMethod !== 'all' ||
    filters.planId !== 'all'
  )
}

function uniquePositiveUserIds(records: TopupRecord[]): number[] {
  return [
    ...new Set(
      records
        .map((record) => positiveInteger(record.user_id))
        .filter((userId): userId is number => userId !== undefined)
    ),
  ]
}

function planTitleMap(records: PlanRecord[]): Record<string, string> {
  return Object.fromEntries(
    records
      .filter(
        (record) =>
          Boolean(record?.plan) &&
          Number.isInteger(record.plan.id) &&
          record.plan.id > 0
      )
      .map((record) => [
        String(record.plan.id),
        trimmedString(record.plan.title) || `#${record.plan.id}`,
      ])
  )
}

/** Fetches only the existing admin resources needed to decorate the visible rows. */
export async function loadPlatformOrderContext(
  records: TopupRecord[],
  preloadedUsers?: Record<string, RevenueUserSummary>
): Promise<PlatformOrderContext> {
  const missingUserIds = uniquePositiveUserIds(records).filter(
    (userId) => !preloadedUsers?.[String(userId)]
  )
  const subscriptionUserIds = [
    ...new Set(
      records
        .filter((record) => isSubscriptionOrder(record))
        .map((record) => positiveInteger(record.user_id))
        .filter((userId): userId is number => userId !== undefined)
    ),
  ]
  const [userResults, planResult, subscriptionResults] = await Promise.all([
    Promise.all(
      missingUserIds.map(async (userId) => {
        try {
          const response = await getUser(userId)
          return response.success && response.data
            ? { userId, user: response.data }
            : null
        } catch {
          return null
        }
      })
    ),
    subscriptionUserIds.length > 0
      ? getAdminPlans().catch(() => null)
      : Promise.resolve(null),
    Promise.all(
      subscriptionUserIds.map(async (userId) => {
        try {
          const response = await getUserSubscriptions(userId)
          return response.success && Array.isArray(response.data)
            ? { userId, subscriptions: response.data ?? [] }
            : null
        } catch {
          return null
        }
      })
    ),
  ])

  const fetchedUsers = Object.fromEntries(
    userResults
      .filter(
        (result): result is { userId: number; user: User } => result !== null
      )
      .map(({ userId, user }) => [
        String(userId),
        {
          id: user.id,
          username: user.username,
          display_name: user.display_name,
        },
      ])
  )
  const users: Record<string, RevenueUserSummary> = {
    ...preloadedUsers,
    ...fetchedUsers,
  }
  const subscriptions = Object.fromEntries(
    subscriptionResults
      .filter(
        (
          result
        ): result is {
          userId: number
          subscriptions: UserSubscriptionRecord[]
        } => result !== null
      )
      .map(({ userId, subscriptions: recordsForUser }) => [
        String(userId),
        recordsForUser,
      ])
  )
  const planTitles =
    planResult?.success && Array.isArray(planResult.data)
      ? planTitleMap(planResult.data ?? [])
      : {}
  return { users, subscriptions, planTitles }
}

export function getOrderUser(
  record: TopupRecord,
  context: PlatformOrderContext | undefined
): RevenueUserSummary | undefined {
  const user = context?.users[String(record.user_id)]
  if (user) return user
  const username = trimmedString(record.username)
  const displayName = trimmedString(record.display_name)
  if (username || displayName) {
    return {
      id: record.user_id,
      username,
      display_name: displayName,
    }
  }
  return undefined
}

function subscriptionTimestamp(record: UserSubscriptionRecord): number {
  const createdAt = Number(record.subscription.created_at)
  if (Number.isFinite(createdAt) && createdAt > 0) return createdAt
  const startTime = Number(record.subscription.start_time)
  return Number.isFinite(startTime) && startTime > 0 ? startTime : 0
}

export function resolveOrderSubscription(
  record: TopupRecord,
  context: PlatformOrderContext | undefined
): ResolvedOrderSubscription | undefined {
  const explicitTitle = trimmedString(record.subscription_plan_title)
  const explicitPlanId = positiveInteger(
    record.subscription_plan_id ?? record.plan_id
  )
  if (explicitTitle) {
    return {
      planId: explicitPlanId,
      title: explicitTitle,
      matched: true,
    }
  }

  if (explicitPlanId) {
    return {
      planId: explicitPlanId,
      title:
        context?.planTitles[String(explicitPlanId)] ?? `#${explicitPlanId}`,
      matched: true,
    }
  }

  if (!isSubscriptionOrderTradeNo(record.trade_no)) return undefined
  const subscriptions = (
    context?.subscriptions[String(record.user_id)] ?? []
  ).filter((recordItem) => {
    const source = trimmedString(recordItem.subscription.source).toLowerCase()
    return !source || !NON_ORDER_SUBSCRIPTION_SOURCES.has(source)
  })
  const targetTimestamp = record.complete_time || record.create_time
  let candidate: UserSubscriptionRecord | undefined
  if (!candidate && subscriptions.length > 0) {
    const ranked = subscriptions
      .map((recordItem) => ({
        recordItem,
        distance: Math.abs(subscriptionTimestamp(recordItem) - targetTimestamp),
      }))
      .sort(
        (left, right) =>
          left.distance - right.distance ||
          right.recordItem.subscription.id - left.recordItem.subscription.id
      )
    if (
      ranked[0] &&
      (ranked[0].distance <= SUBSCRIPTION_MATCH_WINDOW_SECONDS ||
        subscriptions.length === 1)
    ) {
      candidate = ranked[0].recordItem
    }
  }

  const planId = explicitPlanId ?? candidate?.subscription.plan_id
  const title = planId ? context?.planTitles[String(planId)] : undefined
  if (candidate || planId) {
    return {
      planId,
      title: title || (planId ? `#${planId}` : 'Subscription order'),
      matched: Boolean(candidate),
    }
  }
  return { title: 'Subscription order', matched: false }
}

function matchesUserText(
  record: TopupRecord,
  normalizedKeyword: string,
  matchedUserIds: Set<number> | undefined,
  context: PlatformOrderContext | undefined
): boolean {
  if (matchedUserIds?.has(record.user_id)) return true
  const numericKeyword = positiveInteger(normalizedKeyword)
  if (numericKeyword !== undefined && record.user_id === numericKeyword) {
    return true
  }
  const user = getOrderUser(record, context)
  if (!user) return false
  const username = trimmedString(user.username).toLowerCase()
  const displayName = trimmedString(user.display_name).toLowerCase()
  return (
    username.includes(normalizedKeyword) ||
    displayName.includes(normalizedKeyword)
  )
}

export function filterPlatformOrders(
  records: TopupRecord[],
  filters: PlatformOrderFilters,
  options?: {
    matchedUserIds?: Set<number>
    context?: PlatformOrderContext
    applyPlanFilter?: boolean
  }
): TopupRecord[] {
  const normalizedKeyword = trimmedString(filters.keyword).toLowerCase()
  const applyPlanFilter = options?.applyPlanFilter ?? true
  const targetPlanId =
    filters.planId !== 'all' ? positiveInteger(filters.planId) : undefined

  return records.filter((record) => {
    if (filters.status !== 'all' && record.status !== filters.status) {
      return false
    }
    if (filters.orderType === 'subscription' && !isSubscriptionOrder(record)) {
      return false
    }
    if (filters.orderType === 'recharge' && isSubscriptionOrder(record)) {
      return false
    }
    if (
      filters.paymentMethod !== 'all' &&
      trimmedString(record.payment_method).toLowerCase() !==
        filters.paymentMethod.toLowerCase()
    ) {
      return false
    }
    if (normalizedKeyword) {
      const tradeMatches = trimmedString(record.trade_no)
        .toLowerCase()
        .includes(normalizedKeyword)
      if (filters.searchField === 'trade_no' && !tradeMatches) {
        return false
      }
      if (filters.searchField === 'username') {
        if (
          !matchesUserText(
            record,
            normalizedKeyword,
            options?.matchedUserIds,
            options?.context
          )
        ) {
          return false
        }
      }
      if (
        filters.searchField === 'all' &&
        !tradeMatches &&
        !matchesUserText(
          record,
          normalizedKeyword,
          options?.matchedUserIds,
          options?.context
        )
      ) {
        return false
      }
    }
    if (applyPlanFilter && targetPlanId !== undefined) {
      const resolved = resolveOrderSubscription(record, options?.context)
      if (resolved?.planId !== targetPlanId) {
        return false
      }
    }
    return true
  })
}

export interface PlatformOrderQueryDeps {
  fetchOrdersPage?: typeof getAllBillingHistory
  fetchMatchingUsers?: typeof searchUsers
  fetchOrderContext?: typeof loadPlatformOrderContext
}

export async function queryPlatformOrders(
  params: {
    page: number
    pageSize: number
    range: { startTime: number; endTime: number }
    filters: PlatformOrderFilters
  },
  deps?: PlatformOrderQueryDeps
): Promise<PlatformOrderQueryResult> {
  const fetchOrdersPage = deps?.fetchOrdersPage ?? getAllBillingHistory
  const fetchMatchingUsers = deps?.fetchMatchingUsers ?? searchUsers
  const fetchOrderContext = deps?.fetchOrderContext ?? loadPlatformOrderContext

  const keyword = trimmedString(params.filters.keyword)
  const hasDetailFieldFilter =
    params.filters.status !== 'all' ||
    params.filters.orderType !== 'all' ||
    params.filters.paymentMethod !== 'all' ||
    params.filters.planId !== 'all'

  // Fast path: server-side pagination when no detail/username filtering is needed
  if (
    !hasDetailFieldFilter &&
    (!keyword || params.filters.searchField === 'trade_no')
  ) {
    const response = await fetchOrdersPage(
      params.page,
      params.pageSize,
      keyword || undefined,
      params.range
    )
    const items = response.data?.items ?? []
    const total = response.data?.total ?? 0
    return {
      items,
      total,
      truncated: false,
      scannedCount: items.length,
      totalInRange: total,
      preloadedUsers: {},
      availablePaymentMethods: collectPaymentMethods(items),
    }
  }

  const needsUserLookup =
    keyword.length > 0 &&
    (params.filters.searchField === 'username' ||
      params.filters.searchField === 'all')

  const matchedUserIds = new Set<number>()
  const preloadedUsers: Record<string, RevenueUserSummary> = {}

  if (needsUserLookup) {
    const numericId = positiveInteger(keyword)
    if (numericId !== undefined) {
      matchedUserIds.add(numericId)
    }
    const userSearchResponse = await fetchMatchingUsers({
      keyword,
      p: 1,
      page_size: SCAN_PAGE_SIZE,
    }).catch(() => null)
    const matchedUsers = userSearchResponse?.data?.items ?? []
    for (const user of matchedUsers) {
      if (!positiveInteger(user.id)) continue
      matchedUserIds.add(user.id)
      preloadedUsers[String(user.id)] = {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
      }
    }
  }

  // Fast exit: explicit username search matched zero users
  if (
    params.filters.searchField === 'username' &&
    keyword.length > 0 &&
    matchedUserIds.size === 0
  ) {
    return {
      items: [],
      total: 0,
      truncated: false,
      scannedCount: 0,
      totalInRange: 0,
      preloadedUsers,
      availablePaymentMethods: [],
    }
  }

  // Fast path: unified search matched zero users and no other detail filters exist
  if (
    !hasDetailFieldFilter &&
    params.filters.searchField === 'all' &&
    keyword.length > 0 &&
    matchedUserIds.size === 0
  ) {
    const response = await fetchOrdersPage(
      params.page,
      params.pageSize,
      keyword,
      params.range
    )
    const items = response.data?.items ?? []
    const total = response.data?.total ?? 0
    return {
      items,
      total,
      truncated: false,
      scannedCount: items.length,
      totalInRange: total,
      preloadedUsers,
      availablePaymentMethods: collectPaymentMethods(items),
    }
  }

  const serverKeyword =
    params.filters.searchField === 'trade_no' && keyword ? keyword : undefined
  const firstPage = await fetchOrdersPage(
    1,
    SCAN_PAGE_SIZE,
    serverKeyword,
    params.range
  )
  const firstItems = firstPage.data?.items ?? []
  const totalInRange = firstPage.data?.total ?? firstItems.length
  const totalPagesToScan = Math.min(
    MAX_SCAN_PAGES,
    Math.max(1, Math.ceil(totalInRange / SCAN_PAGE_SIZE))
  )

  const allRecords: TopupRecord[] = [...firstItems]
  const seenIds = new Set(firstItems.map((item) => item.id))

  for (
    let startPage = 2;
    startPage <= totalPagesToScan;
    startPage += SCAN_BATCH_CONCURRENCY
  ) {
    const batchPages: number[] = []
    for (
      let current = startPage;
      current < startPage + SCAN_BATCH_CONCURRENCY &&
      current <= totalPagesToScan;
      current += 1
    ) {
      batchPages.push(current)
    }
    const batchResponses = await Promise.all(
      batchPages.map((targetPage) =>
        fetchOrdersPage(targetPage, SCAN_PAGE_SIZE, serverKeyword, params.range)
      )
    )
    for (const response of batchResponses) {
      for (const item of response.data?.items ?? []) {
        if (seenIds.has(item.id)) continue
        seenIds.add(item.id)
        allRecords.push(item)
      }
    }
  }

  const availablePaymentMethods = collectPaymentMethods(allRecords)
  const needsPlanFilter = params.filters.planId !== 'all'

  let filtered = filterPlatformOrders(allRecords, params.filters, {
    matchedUserIds: needsUserLookup ? matchedUserIds : undefined,
    applyPlanFilter: false,
  })

  if (needsPlanFilter) {
    const subscriptionCandidates = filtered.filter((record) =>
      isSubscriptionOrder(record)
    )
    const context =
      subscriptionCandidates.length > 0
        ? await fetchOrderContext(subscriptionCandidates, preloadedUsers)
        : { users: preloadedUsers, subscriptions: {}, planTitles: {} }
    filtered = filterPlatformOrders(subscriptionCandidates, params.filters, {
      matchedUserIds: needsUserLookup ? matchedUserIds : undefined,
      context,
      applyPlanFilter: true,
    })
  }

  const startIndex = Math.max(0, (params.page - 1) * params.pageSize)
  const pagedItems = filtered.slice(startIndex, startIndex + params.pageSize)

  return {
    items: pagedItems,
    total: filtered.length,
    truncated: totalInRange > MAX_SCAN_PAGES * SCAN_PAGE_SIZE,
    scannedCount: allRecords.length,
    totalInRange,
    preloadedUsers,
    availablePaymentMethods,
  }
}

function collectPaymentMethods(records: TopupRecord[]): string[] {
  const methods = new Set<string>()
  for (const record of records) {
    const method = trimmedString(record.payment_method).toLowerCase()
    if (method) methods.add(method)
  }
  return [...methods].sort()
}
