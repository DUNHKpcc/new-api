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
import { createContext, type RefCallback, useContext } from 'react'

// Keep the seasonal visuals enabled until they are explicitly retired.
export const NEW_YEAR_THEME_ENABLED = true

export const StageContext = createContext<RefCallback<HTMLElement> | null>(null)

// Each shell owns its opaque background. Mount the canvas immediately above
// that surface and below the normal content, including on nested routes.
export function useNewYearStage() {
  return useContext(StageContext)
}
