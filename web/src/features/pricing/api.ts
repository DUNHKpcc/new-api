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

import type { PricingData } from './types'

// ----------------------------------------------------------------------------
// Pricing APIs
// ----------------------------------------------------------------------------

// Get model pricing data
export async function getPricing(): Promise<PricingData> {
  const res = await api.get('/api/pricing')
  return res.data
}

export interface IntelligenceIndexModel {
  name: string
  slug: string
  creator: string
  color: string
  score: number
}

export interface IntelligenceIndex {
  version: number
  updated_at: number
  stale: boolean
  models: IntelligenceIndexModel[]
}

export async function getIntelligenceIndex() {
  const res = await api.get<{
    success: boolean
    message?: string
    data: IntelligenceIndex | null
  }>('/api/pricing/intelligence-index', { skipErrorHandler: true })
  return res.data
}
