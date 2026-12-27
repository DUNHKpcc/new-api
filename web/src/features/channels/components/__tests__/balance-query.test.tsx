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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { formatCurrencyFromUSD } from '@/lib/currency'

import { CHANNEL_TYPE_NEW_API, CHANNEL_TYPE_SUB2API } from '../../constants'
import { channelSchema } from '../../types'
import { ChannelsProvider, useChannels } from '../channels-provider'
import { BalanceQueryDialog } from '../dialogs/balance-query-dialog'

function BalanceFixture(props: { type: number }) {
  const { currentRow, setCurrentRow } = useChannels()
  return (
    <>
      <button
        type='button'
        onClick={() =>
          setCurrentRow(
            channelSchema.parse({
              id: 42,
              type: props.type,
              name: 'Gateway',
              key: '',
              status: 1,
              created_time: 1,
              test_time: 0,
              response_time: 0,
              balance: 35,
              balance_updated_time: 0,
            })
          )
        }
      >
        Select gateway
      </button>
      <BalanceQueryDialog
        open={!!currentRow}
        onOpenChange={() => setCurrentRow(null)}
      />
    </>
  )
}

afterEach(() => vi.restoreAllMocks())

async function openBalance(type: number) {
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChannelsProvider>
        <BalanceFixture type={type} />
      </ChannelsProvider>
    </QueryClientProvider>
  )
  await user.click(screen.getByRole('button', { name: 'Select gateway' }))
  return user
}

it.each([
  { type: CHANNEL_TYPE_NEW_API, provider: 'New API', balance: 0 },
  { type: CHANNEL_TYPE_SUB2API, provider: 'Sub2API', balance: 12.34 },
])(
  'explains the $provider balance and refreshes its saved value through the channel endpoint',
  async ({ type, provider, balance }) => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, balance },
    })
    const user = await openBalance(type)
    expect(await screen.findByText(new RegExp(`^${provider}`))).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Update Balance' }))
    expect(get).toHaveBeenCalledWith(
      '/api/channel/update_balance/42',
      expect.anything()
    )
    expect(
      await screen.findByText(
        formatCurrencyFromUSD(balance, {
          digitsLarge: 2,
          digitsSmall: 4,
          abbreviate: false,
        })
      )
    ).toBeVisible()
  }
)

it('keeps the previous balance when the upstream cannot report a finite amount', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: false, message: 'No finite balance' },
  })
  const user = await openBalance(CHANNEL_TYPE_SUB2API)
  await user.click(screen.getByRole('button', { name: 'Update Balance' }))
  expect(
    await screen.findByRole('button', { name: 'Update Balance' })
  ).toBeEnabled()
  expect(screen.getByText(/35/)).toBeVisible()
  expect(screen.getByText(/Never/)).toBeVisible()
})
