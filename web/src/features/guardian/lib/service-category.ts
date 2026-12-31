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
import type { GuardianService, GuardianServiceRoute } from '../types'

// Manual category and checkout overrides each use one of the eight catalog tags.
export const MAX_SERVICE_TAGS = 8
export const SERVICE_FILTERS = [
  'setup',
  'account',
  'bundle',
  'custom',
  'cvp',
] as const
export type ServiceFilter = (typeof SERVICE_FILTERS)[number]
export const SERVICE_CATEGORIES = SERVICE_FILTERS.map(
  (filter) => `guardian:${filter}` as const
)
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number]

export const CHECKOUT_FIELD_TAGS = [
  'guardian:form:both',
  'guardian:form:route',
  'guardian:form:os',
  'guardian:form:none',
] as const
export type CheckoutFieldTag = (typeof CHECKOUT_FIELD_TAGS)[number]

export function isCategoryTag(tag: string): tag is ServiceCategory {
  return SERVICE_CATEGORIES.some((category) => tag === category)
}

export function isCheckoutFieldTag(tag: string): tag is CheckoutFieldTag {
  return CHECKOUT_FIELD_TAGS.some((value) => tag === value)
}

export function serviceConfigTags(
  route: GuardianServiceRoute,
  category: ServiceCategory | '',
  fields: CheckoutFieldTag | ''
) {
  if (route === 'mac_mini') return []
  return [category, fields].filter(Boolean)
}

export function defaultCheckoutFields(category: ServiceCategory | '') {
  return category === 'guardian:account' || category === 'guardian:bundle'
    ? 'guardian:form:none'
    : 'guardian:form:both'
}

export function checkoutFields(service: GuardianService) {
  if (service.route === 'mac_mini') return { route: false, os: false }
  const fields =
    service.tags?.find(isCheckoutFieldTag) ??
    defaultCheckoutFields(serviceCategory(service))
  return {
    route: fields === 'guardian:form:both' || fields === 'guardian:form:route',
    os: fields === 'guardian:form:both' || fields === 'guardian:form:os',
  }
}

export function serviceDisplayTags(service: GuardianService) {
  return (
    service.tags?.filter(
      (tag) => !isCategoryTag(tag) && !isCheckoutFieldTag(tag)
    ) ?? []
  )
}

// Keep existing listings discoverable before an administrator assigns a category.
export function categoryByTitle(title: string): ServiceCategory | '' {
  const name = title.trim().toLowerCase().replaceAll(/\s+/g, ' ')
  if (name === 'premium ai') return 'guardian:setup'
  if (/^claude (pro|max|ultra)$/.test(name)) return 'guardian:account'
  if (/^premium ai (pro|max|ultra)$/.test(name)) return 'guardian:bundle'
  if (name === 'apex claude' || name === 'enterprise') return 'guardian:custom'
  if (name === 'cvp代过' || name === 'cvp 代过') return 'guardian:cvp'
  return ''
}

export function serviceCategory(
  service: GuardianService
): ServiceCategory | '' {
  if (service.route === 'mac_mini') return ''
  return service.tags?.find(isCategoryTag) ?? categoryByTitle(service.title)
}
