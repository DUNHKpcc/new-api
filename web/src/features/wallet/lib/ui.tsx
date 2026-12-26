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
import type { ReactNode } from 'react'

import { PaymentMethodIcon } from '@/components/payment-method-icon'

// ============================================================================
// UI Helper Functions
// ============================================================================

/**
 * Get payment method icon component
 *
 * When icon is provided, render a safe https image URL, known full-color brand
 * icon, or resolve it as a react-icons component name. Invalid configured
 * icons intentionally render nothing instead of falling back to the payment type.
 */
export function getPaymentIcon(
  paymentType: string | undefined,
  className: string = 'h-4 w-4',
  icon?: string,
  altName?: string,
  color?: string
): ReactNode {
  return (
    <PaymentMethodIcon
      type={paymentType}
      className={className}
      icon={icon}
      name={altName}
      color={color}
    />
  )
}
