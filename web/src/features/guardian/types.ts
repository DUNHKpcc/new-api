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
export type GuardianServiceRoute = 'any' | 'local' | 'vm' | 'vps' | 'mac_mini'
export type GuardianOrderRoute = 'local' | 'vm' | 'vps' | 'unsure' | 'mac_mini'
export type GuardianOs = 'macos' | 'windows' | 'linux' | 'other'
export type GuardianContactType = 'telegram' | 'qq' | 'wechat' | 'email'
export type GuardianOrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'scheduled'
  | 'in_progress'
  | 'delivered'
  | 'expired'
  | 'cancelled'
  | 'refunded'

export type GuardianBillingPeriod = 'monthly' | 'quarterly' | 'yearly'
export type GuardianIPMode = 'off' | 'optional' | 'required'
export type GuardianOrderKind = '' | 'new' | 'renewal'
export type GuardianCustomerServiceItemType =
  | 'mac_machine'
  | 'mac_account'
  | 'finished_account'
  | 'ip'
export type GuardianCustomerServiceStatus = 'active' | 'paused' | 'terminated'

export type GuardianMacChip = 'm4' | 'm6'

export type GuardianMacRegion = 'kr_seoul' | 'au_sydney'
export type GuardianMacConfig = '16_256'

export interface GuardianService {
  ip_mode?: GuardianIPMode | ''
  ip_enabled?: boolean
  ip_options?: GuardianIPOption[]
  renewable_account_enabled?: boolean
  finished_account_plan?: string
  account_renewal_price_cents?: number
  account_renewal_quarter_cents?: number
  account_renewal_annual_cents?: number
  claude_pro_renewal_cents?: number
  claude_max_renewal_cents?: number
  claude_ultra_renewal_cents?: number
  tags?: string[]
  out_of_stock?: boolean
  stock_note?: string
  claude_pro_out_of_stock?: boolean
  claude_max_out_of_stock?: boolean
  claude_ultra_out_of_stock?: boolean
  claude_max_price_cents?: number
  claude_pro_price_cents?: number
  claude_ultra_price_cents?: number
  region?: GuardianMacRegion | ''
  hardware_config?: GuardianMacConfig | ''
  chip?: GuardianMacChip | ''
  base_sales?: number
  actual_sales?: number
  sold_count?: number
  id: number
  title: string
  subtitle: string
  description: string
  features: string[]
  /** CNY in fen (1/100 yuan). */
  price_cents: number
  /** Optional new-purchase price. IP fees and renewals are independent. */
  offer_price_cents?: number
  offer_label?: string
  quarter_price_cents?: number
  annual_price_cents?: number
  delivery_note: string
  badge: string
  route: GuardianServiceRoute
  invoice_enabled?: boolean
  enabled: boolean
  sort_order: number
  created_at: number
  updated_at: number
}

export type GuardianServicePayload = Omit<
  GuardianService,
  'id' | 'created_at' | 'updated_at' | 'actual_sales' | 'sold_count'
>

export interface GuardianPayMethod {
  type: string
  name: string
  icon?: string
  color?: string
}

export interface GuardianCatalog {
  after_sales_terms: GuardianAfterSalesTerms
  services: GuardianService[]
  pay_methods: GuardianPayMethod[]
  purchase_enabled: boolean
}

export interface GuardianOrderRequest {
  ip_billing_period?: GuardianBillingPeriod
  ip_option_id?: string
  accept_after_sales_terms?: boolean
  after_sales_terms?: string
  invoice_information?: string
  discovery_channel: string
  customer_service_id?: number
  expected_amount_cents?: number
  add_claude_max?: boolean
  add_claude_pro?: boolean
  add_claude_ultra?: boolean
  billing_period?: GuardianBillingPeriod
  service_id: number
  payment_method: string
  route: GuardianOrderRoute
  os: GuardianOs
  contact_type: GuardianContactType
  contact: string
  note: string
}

export interface GuardianOrderCheckout {
  trade_no: string
  pay_url: string
  pay_params: Record<string, string>
}

export interface GuardianOrder {
  payment_source?: string
  account_plan?: string
  has_private_delivery?: boolean
  actual_refund_at?: number
  actual_refund_cents?: number
  order_kind?: GuardianOrderKind
  renewal_items?: GuardianOrderRenewalItem[]
  ip_billing_period?: GuardianBillingPeriod
  ip_option_id?: string
  ip_option_name?: string
  ip_option_description?: string
  ip_option_price_cents?: number
  invoice_information?: string
  discovery_channel?: string
  customer_service_id?: number
  claude_max_price_cents?: number
  claude_pro_price_cents?: number
  claude_ultra_price_cents?: number
  billing_period?: GuardianBillingPeriod | ''
  id: number
  trade_no: string
  service_id: number
  service_title: string
  amount_cents: number
  payment_method: string
  status: GuardianOrderStatus
  route: GuardianOrderRoute
  os: GuardianOs
  contact_type: GuardianContactType
  contact: string
  note: string
  admin_note: string
  created_at: number
  paid_at: number
  refunded_at?: number
  delivered_at: number
  updated_at: number
  /** Orders ahead of this one; only set while it waits to start. */
  queue_ahead?: number | null
  /** Estimated start day as YYYY-MM-DD, empty when there is no estimate. */
  queue_start_date?: string
}

export interface GuardianQueueState {
  paused: boolean
  /** Unix seconds; 0 means paused until resumed manually. */
  resume_at: number
}

export interface GuardianMyOrders extends GuardianPage<GuardianOrder> {
  queue?: GuardianQueueState
}

export interface GuardianQueueSetting {
  daily_capacity: number
  extra_slots: number
  paused: boolean
  resume_at: number
}

export interface AdminGuardianOrder extends GuardianOrder {
  collection?: {
    revenue_id: number
    registered_by: number
    reference_amount_cents: number
    internal_note: string
    refund_evidence: string
    refund_recorded_by: number
  }
  user_id: number
  payment_anomaly?: boolean
  username: string
}

export interface GuardianPage<T> {
  items: T[]
  total: number
}

export interface GuardianOrderUpdate {
  private_delivery?: string
  status: GuardianOrderStatus
  admin_note: string
  provision_items?: GuardianProvisionItemInput[]
}

export type GuardianContactUpdate = Pick<
  GuardianOrder,
  'contact_type' | 'contact' | 'note'
>
export interface GuardianOrderEvent {
  id: number
  actor_id: number
  actor_type: string
  action: string
  created_at: number
  before: Pick<
    GuardianOrder,
    'status' | 'admin_note' | 'contact_type' | 'contact' | 'note'
  >
  after: GuardianOrderEvent['before']
}
export interface GuardianPaymentAnomaly {
  id: number
  expected_cents: number
  paid_money: string
  payment_method: string
  occurrences: number
  first_seen_at: number
  last_seen_at: number
}

export interface AdminGuardianQueueItem extends AdminGuardianOrder {
  queue_ahead: number
  queue_start_date: string
}

export interface AdminGuardianQueue {
  setting: GuardianQueueSetting
  paused: boolean
  started_today: number
  in_progress: AdminGuardianOrder[]
  waiting: AdminGuardianQueueItem[]
}

export interface GuardianAccountFlags {
  banned: boolean
  phone_required: boolean
  kyc_required: boolean
}
export interface GuardianAccountStatus extends GuardianAccountFlags {
  user_id: number
  username: string
  updated_at: number
}
export interface GuardianAccountStatistics {
  healthy_users: number
  all_issues_users: number
  purchased_users: number
  recorded_users: number
  banned_users: number
  phone_required_users: number
  kyc_required_users: number
  updated_at: number
}

export interface GuardianOrderEmailStatus {
  email_status: string
  retry_after: number
}

export interface GuardianOrderEmails {
  recipient: string
  receipt?: GuardianOrderEmailStatus
  delivery?: GuardianOrderEmailStatus
}

export interface GuardianReceiptLineItem {
  label: string
  resource_ref?: string
  billing_period?: GuardianBillingPeriod | ''
  amount_cents: number
}

export interface GuardianReceipt {
  order_kind?: GuardianOrderKind
  line_items?: GuardianReceiptLineItem[]
  ip_billing_period?: GuardianBillingPeriod
  ip_option_name?: string
  ip_option_price_cents?: number
  order_id: number
  number: string
  trade_no: string
  service_title: string
  billing_period: GuardianBillingPeriod
  amount_cents: number
  max_cents: number
  pro_cents?: number
  ultra_cents: number
  payment_method: string
  paid_at: number
  created_at: number
  recipient: string
  email_status: string
  refund_state: string
  refund_cents: number | null
  refunded_at: number
}

export interface GuardianAfterSalesTerms {
  deployment: string
  mac: string
}

export interface GuardianIPOption {
  quarter_price_cents: number
  annual_price_cents: number
  id: string
  name: string
  description: string
  price_cents: number
  enabled: boolean
  renewal_enabled?: boolean
}

export interface GuardianCustomerServiceItem {
  id: number
  customer_service_id: number
  user_id: number
  item_type: GuardianCustomerServiceItemType
  plan_code: string
  label: string
  resource_ref: string
  status: GuardianCustomerServiceStatus
  expires_at: number
  last_renewed_order_id: number
  created_at: number
  updated_at: number
  pending_order_id?: number
  pending_order_trade_no?: string
  pending_order_status?: GuardianOrderStatus
}

export interface GuardianCustomerService {
  id: number
  user_id: number
  service_id: number
  initial_order_id: number | null
  title: string
  kind: 'mac_mini' | 'deployment' | ''
  asset_label: string
  status: GuardianCustomerServiceStatus
  source: 'order' | 'backfill' | ''
  admin_note?: string
  created_at: number
  updated_at: number
  items?: GuardianCustomerServiceItem[]
  username?: string
  initial_trade_no?: string
  initial_account_plan?: string
}

export interface GuardianOrderRenewalItem {
  before_plan_code?: string
  id: number
  order_id: number
  customer_service_id: number
  customer_service_item_id: number
  item_type: GuardianCustomerServiceItemType
  plan_code: string
  item_label: string
  resource_ref: string
  billing_period: GuardianBillingPeriod
  period_months: number
  amount_cents: number
  before_expires_at: number
  applied_expires_at: number
  created_at: number
}

export interface GuardianProvisionItemInput {
  item_type: GuardianCustomerServiceItemType
  plan_code: string
  label: string
  resource_ref: string
  expires_at: number
}

export interface GuardianRenewalPeriodQuote {
  billing_period: GuardianBillingPeriod
  period_months: number
  amount_cents: number
  recommended_expires_at: number
}

export interface GuardianRenewalItemQuote {
  tiers?: { plan_code: string; amount_cents: number }[]
  item: GuardianCustomerServiceItem
  renewable: boolean
  unavailable_reason?: string
  periods: GuardianRenewalPeriodQuote[]
}

export interface GuardianCustomerServiceRenewalQuote {
  customer_service: GuardianCustomerService
  service_title: string
  service_route: GuardianServiceRoute
  invoice_enabled: boolean
  after_sales_terms: string
  default_contact_type?: GuardianContactType
  default_contact?: string
  items: GuardianRenewalItemQuote[]
}

export interface GuardianCustomerServiceRenewalQuoteResponse {
  quote: GuardianCustomerServiceRenewalQuote
  pay_methods: GuardianPayMethod[]
  purchase_enabled: boolean
}

export interface GuardianRenewalOrderRequest {
  customer_service_id: number
  items: {
    current_plan_code?: string
    target_plan_code?: string
    customer_service_item_id: number
    billing_period: GuardianBillingPeriod
  }[]
  expected_amount_cents: number
  payment_method: string
  contact_type: GuardianContactType
  contact: string
  note: string
  invoice_information?: string
  accept_after_sales_terms: boolean
  after_sales_terms: string
}

export interface GuardianConfirmRenewalRequest {
  admin_note: string
  items: {
    renewal_item_id: number
    applied_expires_at: number
  }[]
}

export interface AdminGuardianCustomerServiceSummary {
  active_items: number
  expiring_7d: number
  expired_items: number
  pending_renewals: number
}

export interface AdminGuardianCustomerServiceList {
  items: GuardianCustomerService[]
  total: number
  summary: AdminGuardianCustomerServiceSummary
}

export interface GuardianRenewalReminder {
  id: number
  customer_service_id: number
  customer_service_item_id: number
  cycle_expires_at: number
  stage: 'd7' | 'd3' | 'd1'
  masked_email?: string
  email_status: string
  attempts: number
  next_attempt_at: number
  sent_at: number
  created_at: number
  updated_at: number
}

export interface GuardianServiceLifecycleEvent {
  id: number
  customer_service_id: number
  customer_service_item_id: number
  order_id: number
  actor_id: number
  actor_type: string
  action: string
  before_expires_at: number
  after_expires_at: number
  before_status: string
  after_status: string
  note: string
  created_at: number
}

export interface AdminCustomerServiceEventsView {
  orders: AdminGuardianOrder[]
  events: GuardianServiceLifecycleEvent[]
  reminders: GuardianRenewalReminder[]
}

export interface GuardianRenewalReminderSetting {
  enabled: boolean
}
