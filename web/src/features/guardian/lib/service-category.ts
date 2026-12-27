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
import type { GuardianService } from '../types'

// A manual assignment occupies one of the eight tags supported by the catalog.
export const SERVICE_CATEGORIES = [
  'guardian:setup',
  'guardian:account',
  'guardian:bundle',
  'guardian:custom',
] as const
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number]

export function isCategoryTag(tag: string): tag is ServiceCategory {
  return SERVICE_CATEGORIES.some((category) => tag === category)
}

export function serviceDisplayTags(service: GuardianService) {
  return service.tags?.filter((tag) => !isCategoryTag(tag)) ?? []
}

// Keep existing listings discoverable before an administrator assigns a category.
export function categoryByTitle(title: string): ServiceCategory | '' {
  const name = title.trim().toLowerCase().replaceAll(/\s+/g, ' ')
  if (name === 'premium ai') return 'guardian:setup'
  if (/^claude (pro|max|ultra)$/.test(name)) return 'guardian:account'
  if (/^premium ai (pro|max|ultra)$/.test(name)) return 'guardian:bundle'
  if (name === 'apex claude' || name === 'enterprise') return 'guardian:custom'
  return ''
}

export function serviceCategory(
  service: GuardianService
): ServiceCategory | '' {
  if (service.route === 'mac_mini') return ''
  return service.tags?.find(isCategoryTag) ?? categoryByTitle(service.title)
}
