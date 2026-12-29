import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { GuardianServiceDialog } from '../components/admin/service-dialog'
import type { GuardianService } from '../types'

const product: GuardianService = {
  id: 9,
  title: 'Environment setup',
  subtitle: '',
  description: '',
  features: [],
  price_cents: 19900,
  delivery_note: '',
  badge: '',
  route: 'vps',
  enabled: true,
  sort_order: 0,
  created_at: 1,
  updated_at: 1,
}
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('saves a new bundle with only monthly account and IP prices', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: product } })
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <GuardianServiceDialog onClose={vi.fn()} onSaved={vi.fn()} />
    </QueryClientProvider>
  )
  await userEvent.type(screen.getByLabelText('Service name'), 'New listing')
  await userEvent.type(screen.getByLabelText('Price (CNY)'), '798')
  await userEvent.selectOptions(
    screen.getByLabelText('Claude Suite category'),
    'guardian:bundle'
  )
  await userEvent.click(
    screen.getByRole('switch', { name: 'Includes renewable finished account' })
  )
  await userEvent.type(
    screen.getByLabelText('Monthly renewal price (CNY)'),
    '474'
  )
  await userEvent.selectOptions(
    screen.getByLabelText('IP add-on mode'),
    'optional'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Add IP option' }))
  await userEvent.type(
    screen.getByLabelText('Name', { exact: true }),
    'Home IP'
  )
  await userEvent.type(screen.getByLabelText('Monthly price (CNY)'), '69.90')
  expect(
    screen.queryAllByLabelText(/^(Quarterly|Annual) (renewal )?price/)
  ).toHaveLength(0)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(post).toHaveBeenCalledOnce())
  expect(post.mock.calls[0][1]).toMatchObject({
    tags: ['guardian:bundle'],
    price_cents: 79800,
    renewable_account_enabled: true,
    account_renewal_price_cents: 47400,
    account_renewal_quarter_cents: 0,
    account_renewal_annual_cents: 0,
    ip_options: [
      { price_cents: 6990, quarter_price_cents: 0, annual_price_cents: 0 },
    ],
  })
  client.clear()
})

it('keeps legacy prices hidden and intact across manual category changes', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: product } })
  const client = new QueryClient()
  const legacy = {
    ...product,
    title: 'Claude Max',
    renewable_account_enabled: true,
    account_renewal_price_cents: 186900,
    account_renewal_quarter_cents: 560700,
    account_renewal_annual_cents: 2242800,
    ip_options: [
      {
        id: 'home',
        name: 'Home IP',
        description: '',
        enabled: true,
        renewal_enabled: true,
        price_cents: 5000,
        quarter_price_cents: 14000,
        annual_price_cents: 50000,
      },
    ],
  }
  render(
    <QueryClientProvider client={client}>
      <GuardianServiceDialog
        service={legacy}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </QueryClientProvider>
  )
  const category = screen.getByLabelText('Claude Suite category')
  expect(
    screen.queryAllByLabelText(/^(Quarterly|Annual) (renewal )?price/)
  ).toHaveLength(0)
  await userEvent.selectOptions(category, 'guardian:custom')
  expect(
    screen.queryAllByLabelText(/^(Quarterly|Annual) (renewal )?price/)
  ).toHaveLength(0)
  await userEvent.selectOptions(category, '')
  expect(
    screen.queryAllByLabelText(/^(Quarterly|Annual) (renewal )?price/)
  ).toHaveLength(0)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  expect(put.mock.calls[0][1]).toMatchObject({
    account_renewal_price_cents: 186900,
    account_renewal_quarter_cents: 560700,
    account_renewal_annual_cents: 2242800,
    ip_options: legacy.ip_options,
  })
  client.clear()
})

it('lets administrators add, edit, disable and remove IP options', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: product } })
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  const saved = vi.fn()
  const view = render(
    <QueryClientProvider client={client}>
      <GuardianServiceDialog
        service={product}
        onClose={() => undefined}
        onSaved={saved}
      />
    </QueryClientProvider>
  )
  await userEvent.click(screen.getByRole('button', { name: 'Add IP option' }))
  await userEvent.type(
    screen.getByLabelText('Name', { exact: true }),
    'Residential IP'
  )
  await userEvent.type(
    screen.getAllByLabelText('Description', { exact: true })[0],
    'One month'
  )
  await userEvent.type(
    within(screen.getByRole('group', { name: 'IP add-ons' })).getByLabelText(
      'Monthly price (CNY)',
      { exact: true }
    ),
    '50.25'
  )
  expect(
    screen.queryByLabelText('Quarterly price (CNY)')
  ).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Annual price (CNY)')).not.toBeInTheDocument()
  await userEvent.selectOptions(
    screen.getByLabelText('IP add-on mode'),
    'required'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saved).toHaveBeenCalledOnce())
  const payload = put.mock.calls[0][1] as GuardianService
  expect(payload.ip_mode).toBe('required')
  expect(payload.ip_enabled).toBe(true)
  expect(payload.ip_options).toEqual([
    {
      id: expect.any(String),
      name: 'Residential IP',
      description: 'One month',
      price_cents: 5025,
      quarter_price_cents: 0,
      annual_price_cents: 0,
      enabled: true,
      renewal_enabled: true,
    },
  ])
  view.unmount()
  render(
    <QueryClientProvider client={client}>
      <GuardianServiceDialog
        service={{ ...product, ip_options: payload.ip_options }}
        onClose={() => undefined}
        onSaved={saved}
      />
    </QueryClientProvider>
  )
  await userEvent.click(
    screen.getByRole('switch', { name: 'List this IP option' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  expect((put.mock.calls[1][1] as GuardianService).ip_options?.[0]).toEqual({
    ...payload.ip_options?.[0],
    enabled: false,
    renewal_enabled: true,
  })
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(3))
  expect((put.mock.calls[2][1] as GuardianService).ip_options).toEqual([])
  client.clear()
})

it('keeps the catalog account prices for its original tier and only quotes configured alternatives', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: product } })
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <GuardianServiceDialog
        service={{
          ...product,
          renewable_account_enabled: true,
          account_renewal_price_cents: 15000,
          account_renewal_quarter_cents: 42000,
        }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </QueryClientProvider>
  )
  expect(screen.queryByLabelText('Claude MAX renewal (CNY/mo)')).toBeNull()
  await userEvent.selectOptions(
    screen.getByLabelText('Original Claude tier (optional)'),
    'claude_pro'
  )
  expect(screen.queryByLabelText('Claude Pro renewal (CNY/mo)')).toBeNull()
  await userEvent.type(
    screen.getByLabelText('Claude MAX renewal (CNY/mo)'),
    '298.50'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  expect(put.mock.calls[0][1]).toMatchObject({
    finished_account_plan: 'claude_pro',
    claude_pro_renewal_cents: 0,
    claude_max_renewal_cents: 29850,
    claude_ultra_renewal_cents: 0,
    account_renewal_price_cents: 15000,
    account_renewal_quarter_cents: 42000,
  })
  client.clear()
})
