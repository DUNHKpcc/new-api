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
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { GuardianOrderForm } from './lib/schema'
import type {
  GuardianReceipt,
  AdminCustomerServiceEventsView,
  AdminGuardianCustomerServiceList,
  GuardianAfterSalesTerms,
  GuardianAccountFlags,
  GuardianAccountStatus,
  GuardianAccountStatistics,
  AdminGuardianOrder,
  AdminGuardianQueue,
  GuardianCatalog,
  GuardianConfirmRenewalRequest,
  GuardianContactUpdate,
  GuardianCustomerService,
  GuardianCustomerServiceItem,
  GuardianCustomerServiceRenewalQuoteResponse,
  GuardianOrderEmails,
  GuardianOrderEvent,
  GuardianPaymentAnomaly,
  GuardianOrder,
  GuardianOrderCheckout,
  GuardianOrderRequest,
  GuardianOrderStatus,
  GuardianOrderUpdate,
  GuardianProvisionItemInput,
  GuardianRenewalOrderRequest,
  GuardianRenewalReminderSetting,
  GuardianMyOrders,
  GuardianPage,
  GuardianQueueSetting,
  GuardianService,
  GuardianServicePayload,
} from './types'

interface Response<T> {
  success: boolean
  message: string
  data: T
}

const base = '/api/guardian'

export async function getGuardianCheckoutContext() {
  type Context = {
    discovery_channel: GuardianOrderForm['discovery_channel'] | ''
  }
  return requireServerSuccess(
    (await api.get<Response<Context>>(`${base}/checkout-context`)).data
  ).data
}

export async function getGuardianReceipt(orderId: number, admin = false) {
  const path = `${base}${admin ? '/admin' : ''}/orders/${orderId}/receipt`
  return requireServerSuccess(
    (await api.get<Response<GuardianReceipt>>(path)).data
  ).data
}

export async function sendGuardianReceipt(orderId: number, admin = false) {
  const path = `${base}${admin ? '/admin' : ''}/orders/${orderId}/receipt/email`
  requireServerSuccess((await api.post<Response<unknown>>(path, {})).data)
}

export async function getAdminGuardianOrderEmails(orderId: number) {
  const path = `${base}/admin/orders/${orderId}/emails`
  return requireServerSuccess(
    (await api.get<Response<GuardianOrderEmails>>(path)).data
  ).data
}

export async function sendAdminGuardianDeliveryEmail(orderId: number) {
  const path = `${base}/admin/orders/${orderId}/delivery/email`
  requireServerSuccess((await api.post<Response<unknown>>(path, {})).data)
}

export async function getGuardianCatalog() {
  return requireServerSuccess(
    (await api.get<Response<GuardianCatalog>>(`${base}/services`)).data
  ).data
}

export async function createGuardianOrder(request: GuardianOrderRequest) {
  return requireServerSuccess(
    (await api.post<Response<GuardianOrderCheckout>>(`${base}/orders`, request))
      .data
  ).data
}

export interface GuardianOrderFilter {
  order_number?: string
  created_after?: number
  created_before?: number
}
export async function listMyGuardianOrders(
  p: number,
  page_size: number,
  filter: GuardianOrderFilter = {}
) {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianMyOrders>>(`${base}/orders/self`, {
        params: { p, page_size, ...filter },
      })
    ).data
  ).data
}

export async function payGuardianOrder(id: number) {
  return requireServerSuccess(
    (
      await api.post<Response<GuardianOrderCheckout>>(
        `${base}/orders/${id}/pay`
      )
    ).data
  ).data
}

export async function cancelGuardianOrder(id: number) {
  return requireServerSuccess(
    (await api.post<Response<GuardianOrder>>(`${base}/orders/${id}/cancel`))
      .data
  ).data
}

export async function listAdminGuardianServices() {
  return requireServerSuccess(
    (await api.get<Response<GuardianService[]>>(`${base}/admin/services`)).data
  ).data
}

export async function saveGuardianService(
  payload: GuardianServicePayload,
  id?: number
) {
  const response = id
    ? await api.put<Response<GuardianService>>(
        `${base}/admin/services/${id}`,
        payload
      )
    : await api.post<Response<GuardianService>>(
        `${base}/admin/services`,
        payload
      )
  return requireServerSuccess(response.data).data
}

export async function listAdminGuardianOrders(params: {
  p: number
  page_size: number
  status: GuardianOrderStatus | ''
  keyword: string
  discovery_channel?: string
  payment_anomaly?: boolean
  payment_source?: string
  order_kind?: string
}) {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianPage<AdminGuardianOrder>>>(
        `${base}/admin/orders`,
        { params }
      )
    ).data
  ).data
}

export async function updateAdminGuardianOrder(
  id: number,
  update: GuardianOrderUpdate
) {
  return requireServerSuccess(
    (
      await api.put<Response<AdminGuardianOrder>>(
        `${base}/admin/orders/${id}`,
        update
      )
    ).data
  ).data
}

export async function updateGuardianContact(
  id: number,
  update: GuardianContactUpdate
) {
  return requireServerSuccess(
    (
      await api.put<Response<GuardianOrder>>(
        `${base}/orders/${id}/contact`,
        update
      )
    ).data
  ).data
}

export async function getGuardianOrderHistory(id: number, p: number) {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianPage<GuardianOrderEvent>>>(
        `${base}/admin/orders/${id}/history`,
        { params: { p, page_size: 10 } }
      )
    ).data
  ).data
}

export async function getGuardianPaymentAnomalies(id: number, p: number) {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianPage<GuardianPaymentAnomaly>>>(
        `${base}/admin/orders/${id}/history`,
        { params: { p, page_size: 10, kind: 'payments' } }
      )
    ).data
  ).data
}

export async function getAdminGuardianQueue() {
  return requireServerSuccess(
    (await api.get<Response<AdminGuardianQueue>>(`${base}/admin/queue`)).data
  ).data
}

export async function updateGuardianQueueSetting(
  setting: GuardianQueueSetting
) {
  return requireServerSuccess(
    (
      await api.put<Response<GuardianQueueSetting>>(
        `${base}/admin/queue/settings`,
        setting
      )
    ).data
  ).data
}

export async function moveGuardianQueueOrder(id: number, position: number) {
  return requireServerSuccess(
    (
      await api.post<Response<null>>(`${base}/admin/queue/${id}/move`, {
        position,
      })
    ).data
  )
}

export async function getGuardianAccountStatistics() {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianAccountStatistics>>(
        `${base}/account-statistics`
      )
    ).data
  ).data
}
export async function listGuardianAccountStatuses(
  p: number,
  page_size: number,
  keyword: string
) {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianPage<GuardianAccountStatus>>>(
        `${base}/admin/account-statuses`,
        { params: { p, page_size, keyword } }
      )
    ).data
  ).data
}
export async function saveGuardianAccountStatus(
  userId: number,
  flags: GuardianAccountFlags
) {
  return requireServerSuccess(
    (
      await api.put<Response<GuardianAccountStatus>>(
        `${base}/admin/account-statuses/${userId}`,
        flags
      )
    ).data
  ).data
}

export async function getAdminGuardianAfterSalesTerms() {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianAfterSalesTerms>>(
        `${base}/admin/after-sales-terms`
      )
    ).data
  ).data
}
export async function saveGuardianAfterSalesTerms(
  terms: GuardianAfterSalesTerms
) {
  return requireServerSuccess(
    (
      await api.put<Response<GuardianAfterSalesTerms>>(
        `${base}/admin/after-sales-terms`,
        terms
      )
    ).data
  ).data
}

export async function listMyGuardianCustomerServices() {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianCustomerService[]>>(
        `${base}/customer-services`
      )
    ).data
  ).data
}

export async function getGuardianCustomerServiceRenewalQuote(id: number) {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianCustomerServiceRenewalQuoteResponse>>(
        `${base}/customer-services/${id}/renewal-quote`
      )
    ).data
  ).data
}

export async function createGuardianRenewalOrder(
  request: GuardianRenewalOrderRequest
) {
  return requireServerSuccess(
    (
      await api.post<Response<GuardianOrderCheckout>>(
        `${base}/orders/renewal`,
        request
      )
    ).data
  ).data
}

export async function confirmAdminGuardianRenewalOrder(
  id: number,
  request: GuardianConfirmRenewalRequest
) {
  return requireServerSuccess(
    (
      await api.post<Response<AdminGuardianOrder>>(
        `${base}/admin/orders/${id}/confirm-renewal`,
        request
      )
    ).data
  ).data
}

export async function listAdminGuardianCustomerServices(params: {
  p: number
  page_size: number
  keyword?: string
  item_type?: string
  user_id?: number
  expiry_bucket?: string
  status?: string
}) {
  return requireServerSuccess(
    (
      await api.get<Response<AdminGuardianCustomerServiceList>>(
        `${base}/admin/customer-services`,
        { params }
      )
    ).data
  ).data
}

export async function createAdminGuardianCustomerService(payload: {
  user_id?: number
  service_id?: number
  initial_order_id?: number | null
  title?: string
  asset_label?: string
  admin_note?: string
  items: GuardianProvisionItemInput[]
}) {
  return requireServerSuccess(
    (
      await api.post<Response<GuardianCustomerService>>(
        `${base}/admin/customer-services`,
        payload
      )
    ).data
  ).data
}

export async function updateAdminGuardianCustomerService(
  id: number,
  payload: { asset_label: string; status: string; admin_note: string }
) {
  return requireServerSuccess(
    (
      await api.put<Response<GuardianCustomerService>>(
        `${base}/admin/customer-services/${id}`,
        payload
      )
    ).data
  ).data
}

export async function addAdminGuardianCustomerServiceItem(
  customerServiceId: number,
  payload: GuardianProvisionItemInput
) {
  return requireServerSuccess(
    (
      await api.post<Response<GuardianCustomerServiceItem>>(
        `${base}/admin/customer-services/${customerServiceId}/items`,
        payload
      )
    ).data
  ).data
}

export async function updateAdminGuardianCustomerServiceItem(
  itemId: number,
  payload: {
    label: string
    resource_ref: string
    plan_code: string
    status: string
    expires_at: number
    note: string
  }
) {
  return requireServerSuccess(
    (
      await api.put<Response<GuardianCustomerServiceItem>>(
        `${base}/admin/customer-service-items/${itemId}`,
        payload
      )
    ).data
  ).data
}

export async function getAdminGuardianCustomerServiceEvents(id: number) {
  return requireServerSuccess(
    (
      await api.get<Response<AdminCustomerServiceEventsView>>(
        `${base}/admin/customer-services/${id}/events`
      )
    ).data
  ).data
}

export async function getAdminGuardianRenewalReminderSetting() {
  return requireServerSuccess(
    (
      await api.get<Response<GuardianRenewalReminderSetting>>(
        `${base}/admin/renewal-reminder-setting`
      )
    ).data
  ).data
}

export async function updateAdminGuardianRenewalReminderSetting(
  setting: GuardianRenewalReminderSetting
) {
  return requireServerSuccess(
    (
      await api.put<Response<GuardianRenewalReminderSetting>>(
        `${base}/admin/renewal-reminder-setting`,
        setting
      )
    ).data
  ).data
}

export async function registerOffsiteOrder(
  payload: import('./lib/offsite').OffsiteOrderInput
) {
  return requireServerSuccess(
    (
      await api.post<Response<{ id: number; trade_no: string }>>(
        `${base}/admin/orders/offsite`,
        payload
      )
    ).data
  ).data
}

export async function getPrivateDelivery(orderId: number, admin = false) {
  const scope = admin ? '/admin' : ''
  return requireServerSuccess(
    (
      await api.get<Response<string>>(
        `${base}${scope}/orders/${orderId}/delivery`
      )
    ).data
  ).data
}

export async function recordOffsiteRefund(
  orderId: number,
  payload: { amount_cents: number; occurred_at: number; evidence: string }
) {
  return requireServerSuccess(
    (
      await api.post<Response<boolean>>(
        `${base}/admin/orders/${orderId}/offsite-refund`,
        payload
      )
    ).data
  ).data
}

export async function getAdminOffsiteQuote(id: number) {
  return requireServerSuccess(
    (
      await api.get<Response<import('./types').GuardianRenewalItemQuote[]>>(
        `${base}/admin/customer-services/${id}/offsite-quote`
      )
    ).data
  ).data
}

export async function importOffsiteOrders(
  batch: import('./lib/offsite').OffsiteOrderInput[]
) {
  return requireServerSuccess(
    (
      await api.post<Response<{ count: number }>>(
        `${base}/admin/orders/offsite`,
        { batch }
      )
    ).data
  ).data
}
