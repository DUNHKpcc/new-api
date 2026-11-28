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
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { OrderFilterBar } from '../order-filter-bar'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function ControlledFilterBar(props: {
  onSubmit: (keyword: string) => void
  onReset: () => void
}) {
  const [searchValue, setSearchValue] = useState('')
  const [submittedKeyword, setSubmittedKeyword] = useState('')
  const [anomaliesOnly, setAnomaliesOnly] = useState(false)
  const [status, setStatus] = useState('all')

  const hasActiveFilters = Boolean(
    submittedKeyword || anomaliesOnly || status !== 'all'
  )

  return (
    <OrderFilterBar
      searchValue={searchValue}
      onSearchValueChange={setSearchValue}
      onSearchSubmit={(trimmed) => {
        setSubmittedKeyword(trimmed)
        props.onSubmit(trimmed)
      }}
      onSearchClear={() => {
        setSubmittedKeyword('')
        props.onSubmit('')
      }}
      searchPlaceholder='Search orders...'
      searchField={{
        value: 'all',
        ariaLabel: 'Search field',
        options: [
          { value: 'all', label: 'Order / User' },
          { value: 'username', label: 'Username' },
        ],
        onChange: () => undefined,
      }}
      selectFilters={[
        {
          id: 'status',
          ariaLabel: 'Status',
          value: status,
          options: [
            { value: 'all', label: 'All statuses' },
            { value: 'paid', label: 'Paid' },
          ],
          onChange: setStatus,
        },
      ]}
      toggleFilters={[
        {
          id: 'anomalies',
          label: 'Payment anomalies',
          pressed: anomaliesOnly,
          onToggle: () => setAnomaliesOnly((prev) => !prev),
        },
      ]}
      hasActiveFilters={hasActiveFilters}
      onResetFilters={() => {
        setSearchValue('')
        setSubmittedKeyword('')
        setAnomaliesOnly(false)
        setStatus('all')
        props.onReset()
      }}
    />
  )
}

describe('OrderFilterBar', () => {
  it('submits trimmed search keyword, clears search, toggles detail filter, and resets all filters', async () => {
    const onSubmit = vi.fn()
    const onReset = vi.fn()
    render(<ControlledFilterBar onSubmit={onSubmit} onReset={onReset} />)

    expect(
      screen.queryByRole('button', { name: 'Reset filters' })
    ).not.toBeInTheDocument()

    const input = screen.getByPlaceholderText('Search orders...')
    await userEvent.type(input, '  alice  ')
    await userEvent.click(screen.getByRole('button', { name: 'Search' }))

    expect(onSubmit).toHaveBeenCalledWith('alice')
    expect(screen.getByRole('button', { name: 'Reset filters' })).toBeVisible()

    const toggle = screen.getByRole('button', { name: 'Payment anomalies' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(input).toHaveValue('')
    expect(onSubmit).toHaveBeenLastCalledWith('')

    await userEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(
      screen.queryByRole('button', { name: 'Reset filters' })
    ).not.toBeInTheDocument()
  })
})
