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
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'

import { RevenueVisualization } from '../components/revenue-visualization'
import type { PlatformRevenueSummary } from '../types'

// jsdom has no canvas. Keep the real chart specifications, including their
// different monetary units (major units for the trend, minor units for flows).
vi.mock('@visactor/react-vchart', () => ({
  VChart: (props: {
    spec: {
      type: string
      data: { values: { Value?: number; links?: { value: number }[] }[] }[]
    }
  }) => {
    const { type, data } = props.spec
    const points = data[0].values
    const value =
      type === 'sankey'
        ? points[0].links?.[0]?.value
        : points.find((item) => item.Value)?.Value
    return (
      <span>
        {type} {value}
      </span>
    )
  },
}))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { setCurrentTheme: vi.fn() },
}))

const startTime = Math.floor(Date.parse('2026-08-01T00:00:00Z') / 1000)
const endTime = Math.floor(Date.parse('2026-08-04T00:00:00Z') / 1000)

const platform: PlatformRevenueSummary = {
  totals: [
    { currency: 'CNY', amount_minor: '5600', count: 3, verified_count: 3 },
  ],
  by_payment_method: [
    {
      payment_method: 'alipay',
      currency: 'CNY',
      amount_minor: '5600',
      count: 3,
    },
  ],
  timeline: [
    {
      date: '2026-08-02',
      payment_method: 'alipay',
      currency: 'CNY',
      amount_minor: '5600',
      count: 3,
    },
  ],
  default_currency: 'CNY',
  start_time: startTime,
  end_time: endTime,
  timezone_offset: 0,
  normalization_basis: 'verified_settlement_or_recorded_order_amount',
}

describe('revenue visualization controls', () => {
  test('shows the trend and flow side by side when there is room, stacking on narrow screens', async () => {
    render(
      <RevenueVisualization
        currency='CNY'
        platform={platform}
        external={undefined}
      />
    )

    const charts = screen.getByRole('group', { name: 'Revenue analysis' })
    expect(charts).toHaveClass('grid-cols-1', '@3xl:grid-cols-2')
    const trend = within(charts).getByRole('figure', { name: 'Daily trend' })
    const flow = within(charts).getByRole('figure', { name: 'Revenue flow' })
    // The canvas must shrink back to the mobile height after a desktop resize.
    for (const figure of [trend, flow]) {
      expect(figure.querySelector('.grid-rows-1')).toHaveClass(
        'h-56',
        '@xl:h-72'
      )
    }
    expect(await within(trend).findByText('bar 56')).toBeVisible()
    expect(within(flow).getByText('sankey 5600')).toBeVisible()
    expect(screen.getByText('Daily average')).toBeVisible()
    expect(screen.getByText('Peak day')).toBeVisible()
    expect(screen.getByText(/2026-08-02/)).toBeVisible()
    expect(screen.getByText('Active days')).toBeVisible()
    expect(screen.getByText('Channel breakdown')).toBeVisible()
    expect(screen.getByText('Alipay')).toBeVisible()
    expect(screen.getByText('CNY 56.00')).toBeVisible()
  })

  test('switching the trend to area preserves the flow and changing metrics updates both charts', async () => {
    const user = userEvent.setup()
    render(
      <RevenueVisualization
        currency='CNY'
        platform={platform}
        external={undefined}
      />
    )

    const bar = screen.getByRole('button', { name: 'Bar Chart', pressed: true })
    const area = screen.getByRole('button', { name: 'Area Chart' })
    await user.click(area)
    expect(area).toHaveAttribute('aria-pressed', 'true')
    expect(bar).toHaveAttribute('aria-pressed', 'false')
    expect(await screen.findByText('area 56')).toBeVisible()
    expect(screen.getByText('sankey 5600')).toBeVisible()

    const orders = screen.getByRole('button', { name: 'Orders' })
    const amount = screen.getByRole('button', { name: 'Amount' })
    amount.focus()
    await user.keyboard('{ArrowRight}{Enter}')
    expect(orders).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('area 3')).toBeVisible()
    expect(screen.getByText('sankey 3')).toBeVisible()
    expect(screen.getByText('2026-08-02 · 3 Orders')).toBeVisible()
    await user.click(amount)
    expect(screen.getByText('area 56')).toBeVisible()
    expect(screen.getByText('sankey 5600')).toBeVisible()
  })

  test('loading reserves both plots and a missing breakdown leaves the available trend intact', async () => {
    const { rerender } = render(
      <RevenueVisualization
        currency='CNY'
        platform={undefined}
        external={undefined}
        loading
      />
    )
    const charts = screen.getByRole('group', { name: 'Revenue analysis' })
    expect(charts).toHaveAttribute('aria-busy', 'true')
    expect(within(charts).getAllByRole('figure')).toHaveLength(2)
    expect(screen.queryByText('No revenue data')).not.toBeInTheDocument()

    rerender(
      <RevenueVisualization
        currency='CNY'
        platform={{ ...platform, by_payment_method: null }}
        external={undefined}
      />
    )
    expect(await screen.findByText('bar 56')).toBeVisible()
    expect(
      within(screen.getByRole('figure', { name: 'Revenue flow' })).getByText(
        'No revenue data'
      )
    ).toBeInTheDocument()
    expect(
      screen.getByText('No channel data for the selected range')
    ).toBeVisible()
  })

  test('a missing timeline does not hide available channels and a completely empty range has one message', async () => {
    const { rerender } = render(
      <RevenueVisualization
        currency='CNY'
        platform={{ ...platform, timeline: null }}
        external={undefined}
      />
    )
    expect(await screen.findByText('sankey 5600')).toBeVisible()
    expect(
      within(screen.getByRole('figure', { name: 'Daily trend' })).getByText(
        'No revenue data'
      )
    ).toBeInTheDocument()
    expect(screen.queryByText('Daily average')).not.toBeInTheDocument()

    rerender(
      <RevenueVisualization
        currency='USD'
        platform={platform}
        external={undefined}
      />
    )
    expect(screen.getByText('No revenue data')).toBeInTheDocument()
    expect(screen.queryByText('Alipay')).not.toBeInTheDocument()
  })
})
