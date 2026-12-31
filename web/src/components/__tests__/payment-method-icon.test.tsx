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
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { PaymentMethodIcon } from '../payment-method-icon'

afterEach(() => {
  cleanup()
})

describe('PaymentMethodIcon', () => {
  it.each([
    {
      label: 'alipay by type',
      props: { type: 'alipay' },
      brand: 'alipay',
      fills: ['#1677FF'],
    },
    {
      label: 'alipay by icon name',
      props: { type: 'custom', icon: 'SiAlipay' },
      brand: 'alipay',
      fills: ['#1677FF'],
    },
    {
      label: 'paypal by type',
      props: { type: 'paypal' },
      brand: 'paypal',
      fills: ['#003087', '#009CDE', '#012169'],
    },
    {
      label: 'paypal by FaCcPaypal icon name',
      props: { type: 'epay', icon: 'FaCcPaypal' },
      brand: 'paypal',
      fills: ['#003087', '#009CDE', '#012169'],
    },
    {
      label: 'wxpay by type',
      props: { type: 'wxpay' },
      brand: 'wxpay',
      fills: ['#07C160'],
    },
    {
      label: 'wxpay by SiWechat icon name',
      props: { type: 'custom', icon: 'SiWechat' },
      brand: 'wxpay',
      fills: ['#07C160'],
    },
    {
      label: 'stripe by type',
      props: { type: 'stripe' },
      brand: 'stripe',
      fills: ['#635BFF', '#FFFFFF'],
    },
    {
      label: 'stripe by SiStripe icon name',
      props: { type: 'custom', icon: 'SiStripe' },
      brand: 'stripe',
      fills: ['#635BFF', '#FFFFFF'],
    },
  ])(
    'renders full-color decorative SVG for $label',
    ({ props, brand, fills }) => {
      const { container } = render(<PaymentMethodIcon {...props} />)
      const svg = container.querySelector(`svg[data-payment-brand="${brand}"]`)

      expect(svg).not.toBeNull()
      expect(svg).toHaveAttribute('aria-hidden', 'true')

      const renderedFills = [...(svg?.querySelectorAll('[fill]') ?? [])].map(
        (el) => el.getAttribute('fill')
      )
      for (const fill of fills) {
        expect(renderedFills).toContain(fill)
      }
    }
  )

  it('loads a custom Simple Icon on demand and clears it for an invalid name', async () => {
    const { container, rerender } = render(
      <PaymentMethodIcon type='custom' icon='SiVisa' color='#1262ab' />
    )

    await waitFor(() => {
      expect(container.querySelector('svg')).toHaveStyle({ color: '#1262ab' })
    })
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true'
    )
    expect(container.querySelector('svg path')).toBeInTheDocument()

    rerender(<PaymentMethodIcon type='custom' icon='unknown icon' />)
    expect(container.querySelector('svg')).not.toBeInTheDocument()
  })

  it('renders a safe https image URL as a decorative icon', () => {
    const { container } = render(
      <PaymentMethodIcon
        type='custom'
        icon='https://cdn.example.com/pay.png'
        name='Custom Pay'
      />
    )
    const img = container.querySelector('img')

    expect(img).not.toBeNull()
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/pay.png')
    expect(img).toHaveAttribute('alt', '')
    expect(img).toHaveAttribute('aria-hidden', 'true')
  })

  it('does not render an img element for unsafe http or javascript icon URLs', () => {
    const { container, rerender } = render(
      <PaymentMethodIcon
        type='alipay'
        icon='http://insecure.example.com/a.png'
      />
    )
    expect(container.querySelector('img')).toBeNull()

    rerender(<PaymentMethodIcon type='alipay' icon='javascript:alert(1)' />)
    expect(container.querySelector('img')).toBeNull()
  })

  it('falls back to CreditCard and respects explicit color for unknown types', () => {
    const { container } = render(
      <PaymentMethodIcon type='unknown_gateway' color='#FF5500' />
    )
    const svg = container.querySelector('svg')

    expect(svg).not.toBeNull()
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveStyle({ color: 'rgb(255, 85, 0)' })
  })
})
