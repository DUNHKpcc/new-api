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
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import type { IntelligenceIndex } from '../api'
import { IntelligenceIndexChart } from '../components/intelligence-index-chart'

const snapshot: IntelligenceIndex = {
  version: 5.1,
  updated_at: 1798645301,
  stale: false,
  models: [
    {
      name: 'Alpha 1.2 (Max, Default Fallback)',
      slug: 'alpha-1-2',
      score: 65,
      creator: 'Alpha Lab',
      color: '#111111',
    },
    {
      name: 'Alpha 1.2 Mini',
      slug: 'alpha-1-2-mini',
      score: 58,
      creator: 'Alpha Lab',
      color: '#111111',
    },
  ],
}

async function renderChart() {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  const root = createRootRoute()
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })
  const pricing = createRoute({
    getParentRoute: () => root,
    path: '/pricing',
    component: () => (
      <IntelligenceIndexChart
        models={[
          { model_name: 'alpha-1.2' },
          { model_name: 'alpha-1.2-mini-preview' },
          { model_name: 'beta' },
        ]}
        search={{ search: 'alpha', tokenUnit: 'K' }}
      />
    ),
  })
  const details = createRoute({
    getParentRoute: () => root,
    path: '/pricing/$modelId',
    component: () => <h1>Model pricing</h1>,
  })
  const router = createRouter({
    routeTree: root.addChildren([pricing, details]),
    history: createMemoryHistory({ initialEntries: ['/pricing'] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return router
}

afterEach(() => vi.useRealTimers())

describe('Artificial Analysis pricing chart', () => {
  it('preserves the API order, links only matching versions and retains search settings', async () => {
    const user = userEvent.setup()
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue({ data: { success: true, data: snapshot } })
    const router = await renderChart()
    const list = await screen.findByRole('list', {
      name: 'Artificial Analysis Intelligence Index',
    })
    const links = within(list).getAllByRole('link')
    expect(get).toHaveBeenCalledWith(
      '/api/pricing/intelligence-index',
      expect.anything()
    )
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAccessibleName(
      /Alpha 1.2 .*65.*View pricing for alpha-1.2/
    )
    expect(links[1]).toHaveAttribute(
      'href',
      'https://artificialanalysis.ai/models/alpha-1-2-mini'
    )
    expect(links[1]).toHaveAttribute('target', '_blank')
    await user.hover(links[0])
    const tip = await screen.findByRole('tooltip')
    expect(tip).toHaveTextContent('Alpha Lab')
    expect(tip).toHaveTextContent('Max, Default Fallback')
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    )
    await user.click(links[0])
    await screen.findByRole('heading', { name: 'Model pricing' })
    expect(router.state.location.pathname).toBe('/pricing/alpha-1.2')
    expect(router.state.location.search).toEqual({
      search: 'alpha',
      tokenUnit: 'K',
    })
  })

  it('updates the chart while open and retains the last successful scores after a failure', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(snapshot.updated_at * 1000)
    const newer = {
      ...snapshot,
      version: 6,
      updated_at: snapshot.updated_at + 86_400,
      models: [
        { ...snapshot.models[0], name: 'Beta', slug: 'beta', score: 75 },
      ],
    }
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValueOnce({ data: { success: true, data: snapshot } })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ data: { success: true, data: newer } })
    await renderChart()
    await screen.findByRole('link', { name: /View pricing for alpha-1.2/ })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(86_400_000 - 1)
    })
    expect(get).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Refresh failed'
    )
    expect(screen.getByText('65')).toBeVisible()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(
      await screen.findByRole('link', {
        name: /Beta.*75.*View pricing for beta/,
      })
    ).toBeVisible()
    expect(screen.queryByText('65')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(get).toHaveBeenCalledTimes(3)
  })

  it('labels stale snapshots and offers the official chart when no data is ready', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    vi.spyOn(api, 'get')
      .mockResolvedValueOnce({ data: { success: true, data: null } })
      .mockResolvedValueOnce({
        data: { success: true, data: { ...snapshot, stale: true } },
      })
    await renderChart()
    await screen.findByText(/Rankings are temporarily unavailable/)
    expect(
      screen.getByRole('link', {
        name: 'Artificial Analysis Intelligence Index',
      })
    ).toHaveAttribute(
      'href',
      expect.stringContaining('https://artificialanalysis.ai/')
    )
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Refresh failed'
    )
    expect(screen.getByText('65')).toBeVisible()
  })
})
