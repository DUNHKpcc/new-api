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
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type ComponentProps, useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { GuardianServiceDialog } from '../components/admin/service-dialog'
import { ServicesSection } from '../components/services-section'
import type { GuardianCatalog, GuardianService } from '../types'

const navigate = vi.fn()
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => navigate,
}))

const catalog: GuardianCatalog = {
  after_sales_terms: { deployment: 'Deployment terms', mac: 'Mac terms' },
  services: [
    {
      id: 7,
      title: 'VM route setup',
      subtitle: '',
      description: '',
      features: ['Omarchy guest'],
      price_cents: 39900,
      delivery_note: '',
      badge: '',
      route: 'vm',
      enabled: true,
      sort_order: 0,
      created_at: 1,
      updated_at: 1,
    },
  ],
  pay_methods: [{ type: 'alipay', name: 'Alipay' }],
  purchase_enabled: true,
}

afterEach(() => {
  cleanup()
  navigate.mockReset()
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
})

type CatalogProps = Partial<ComponentProps<typeof ServicesSection>>

function TestCatalog(props: CatalogProps) {
  const [filter, setFilter] = useState(props.filter)
  return (
    <ServicesSection
      {...props}
      filter={filter}
      onFilterChange={setFilter}
      onRequestHandled={props.onRequestHandled ?? (() => undefined)}
    />
  )
}

function renderSection(props: CatalogProps) {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, message: '', data: catalog },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <TestCatalog {...props} />
    </QueryClientProvider>
  )
}

it('sends a signed-out visitor to sign in and back to the services page for that service', async () => {
  renderSection({})

  await userEvent.click(
    await screen.findByRole('button', { name: 'Book this service' })
  )

  expect(navigate).toHaveBeenCalledWith({
    to: '/sign-in',
    search: { redirect: '/guardian/services?service=7' },
  })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('reopens checkout for the requested service once the visitor is signed in', async () => {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'alice', role: 1 })
  const onRequestHandled = vi.fn()
  renderSection({ requestedServiceId: 7, onRequestHandled })

  expect(
    await screen.findByRole('dialog', { name: 'VM route setup' })
  ).toBeVisible()
  await waitFor(() => expect(onRequestHandled).toHaveBeenCalledTimes(1))
})

it('shows sales to guests, including zero, and hides an unavailable count', async () => {
  catalog.services[0].sold_count = 1280
  renderSection({})
  expect((await screen.findByText('1,280')).parentElement).toHaveTextContent(
    'Sold: 1,280'
  )
  cleanup()
  catalog.services[0].sold_count = 0
  renderSection({})
  expect((await screen.findByText('0')).parentElement).toHaveTextContent(
    'Sold: 0'
  )
  cleanup()
  delete catalog.services[0].sold_count
  renderSection({})
  await screen.findByRole('button', { name: 'Book this service' })
  expect(screen.queryByText(/^Sold:/)).not.toBeInTheDocument()
})

it('keeps long IP options in a separate desktop column with one shared service form and footer', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GuardianServiceDialog
        service={{
          ...catalog.services[0],
          ip_mode: 'optional',
          ip_options: ['Residential', 'Datacenter'].map((name) => ({
            id: name,
            name,
            description: '',
            price_cents: 5000,
            quarter_price_cents: 0,
            annual_price_cents: 0,
            enabled: true,
          })),
        }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </QueryClientProvider>
  )

  const dialog = screen.getByRole('dialog', { name: 'Edit service' })
  expect(dialog).toHaveClass('lg:max-h-[min(86dvh,56rem)]', 'lg:max-w-[60rem]')
  const info = within(dialog).getByRole('region', { name: 'Basic Information' })
  const settings = within(dialog).getByRole('region', { name: 'Configuration' })
  const form = within(info).getByLabelText('Service name').closest('form')
  expect(form).toHaveClass('grid-cols-1', 'lg:grid-cols-2')
  for (const column of [info, settings]) {
    expect(form).toContainElement(column)
    expect(column).toHaveClass('lg:min-h-0', 'lg:overflow-y-auto')
    expect(column).not.toHaveClass('overflow-y-auto')
  }
  expect(within(info).getByLabelText('Specifications')).toBeVisible()
  expect(within(settings).getByLabelText('IP add-on mode')).toBeVisible()
  expect(within(settings).getAllByLabelText('Name')).toHaveLength(2)
  expect(
    within(settings).getByRole('switch', { name: 'Service out of stock' })
  ).toBeVisible()
  const save = within(dialog).getByRole('button', { name: 'Save' })
  expect(form).not.toContainElement(save)
  expect(save).toHaveProperty('form', form)
})

it('previews the base sales adjustment and saves zero without submitting derived totals', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: {} } })
  const onSaved = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GuardianServiceDialog
        service={{
          ...catalog.services[0],
          base_sales: 5,
          actual_sales: 12,
          sold_count: 17,
        }}
        onClose={() => undefined}
        onSaved={onSaved}
      />
    </QueryClientProvider>
  )
  expect(screen.getByText(/Actual sales: 12/)).toBeVisible()
  expect(screen.getByText(/Displayed sales: 17/)).toBeVisible()
  const input = screen.getByRole('spinbutton', { name: 'Base sales' })
  await userEvent.clear(input)
  await userEvent.type(input, '-1')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(
    await screen.findByText('Enter a whole number from 0 to 1,000,000,000')
  ).toBeVisible()
  expect(put).not.toHaveBeenCalled()
  await userEvent.clear(input)
  await userEvent.type(input, '0')
  expect(screen.getByText(/Displayed sales: 12/)).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  expect(put.mock.calls[0][1]).toMatchObject({ base_sales: 0 })
  expect(put.mock.calls[0][1]).not.toHaveProperty('actual_sales')
  expect(put.mock.calls[0][1]).not.toHaveProperty('sold_count')
})

it.each(['Pro', 'MAX', 'Ultra'] as const)(
  'preserves the Mac %s add-on through sign-in',
  async (addonName) => {
    const mac = {
      ...catalog.services[0],
      id: 8,
      title: 'Hosted Mac mini',
      chip: 'm6' as const,
      region: 'kr_seoul' as const,
      hardware_config: '16_256' as const,
      price_cents: 10000,
      quarter_price_cents: 27000,
      annual_price_cents: 96000,
      claude_pro_price_cents: 20000,
      claude_max_price_cents: 100000,
      claude_ultra_price_cents: 250000,
      route: 'mac_mini' as const,
    }
    catalog.services.push(mac)
    try {
      renderSection({})
      await screen.findByText('VM route setup')
      expect(screen.queryByText('Hosted Mac mini')).not.toBeInTheDocument()
      cleanup()
      renderSection({ category: 'mac_mini' })
      await screen.findByText('Hosted Mac mini')
      expect(screen.getByRole('img', { name: 'Apple M6' })).toBeVisible()
      expect(screen.queryByText('VM route setup')).not.toBeInTheDocument()
      expect(screen.getByText('South Korea · Seoul')).toBeVisible()
      expect(screen.getByText('16GB memory + 256GB storage')).toBeVisible()
      const addon = screen.getByRole('checkbox', {
        name: `Add Claude ${addonName} subscription`,
      })
      expect(addon).not.toBeChecked()
      await userEvent.click(addon)
      await userEvent.click(screen.getByText('Yearly', { exact: true }))
      expect(screen.getByText(/Equivalent to ¥80\/month/)).toBeVisible()
      expect(
        screen.getByText('Save ¥240 (20%) vs monthly payments')
      ).toBeVisible()
      expect(
        screen.getByText(
          {
            Pro: 'Total: ¥1,160',
            MAX: 'Total: ¥1,960',
            Ultra: 'Total: ¥3,460',
          }[addonName]
        )
      ).toBeVisible()
      await userEvent.click(
        screen.getByRole('button', { name: 'Book this service' })
      )
      expect(navigate).toHaveBeenCalledWith({
        to: '/sign-in',
        search: {
          redirect: `/guardian/services?service=8&category=mac_mini&billing_period=yearly&claude_${addonName.toLowerCase()}=yes`,
        },
      })
      cleanup()
      useAuthStore
        .getState()
        .auth.setUser({ id: 1, username: 'alice', role: 1 })
      renderSection({
        category: 'mac_mini',
        requestedServiceId: 8,
        requestedBillingPeriod: 'yearly',
        requestedClaudeMax: addonName === 'MAX',
        requestedClaudeUltra: addonName === 'Ultra',
        requestedClaudePro: addonName === 'Pro',
      })
      expect(
        await screen.findByRole('button', {
          name: { Pro: 'Pay ¥1,160', MAX: 'Pay ¥1,960', Ultra: 'Pay ¥3,460' }[
            addonName
          ],
        })
      ).toBeVisible()
      cleanup()
      mac.claude_pro_price_cents = 0
      mac.claude_max_price_cents = 0
      mac.claude_ultra_price_cents = 0
      mac.quarter_price_cents = 0
      mac.annual_price_cents = 130000
      renderSection({ category: 'mac_mini' })
      expect(
        await screen.findByRole('radio', { name: /^Quarterly/ })
      ).toHaveAttribute('aria-disabled', 'true')
      await userEvent.click(screen.getByRole('radio', { name: /^Yearly/ }))
      expect(screen.queryByText(/vs monthly payments/)).not.toBeInTheDocument()
      expect(
        screen.getByRole('checkbox', {
          name: `Add Claude ${addonName} subscription`,
        })
      ).toHaveAttribute('aria-disabled', 'true')
    } finally {
      catalog.services.pop()
    }
  }
)

it('edits the fixed Mac chip choices and clears the chip for environment services', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: {} } })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GuardianServiceDialog
        service={{ ...catalog.services[0], route: 'mac_mini', chip: 'm4' }}
        onClose={() => undefined}
        onSaved={() => undefined}
      />
    </QueryClientProvider>
  )
  expect(screen.getByRole('radio', { name: 'Apple M4' })).toBeChecked()
  expect(
    screen.queryByLabelText('Environment fields at checkout')
  ).not.toBeInTheDocument()
  expect(screen.getAllByRole('radio')).toHaveLength(2)
  await userEvent.click(screen.getByRole('radio', { name: 'Apple M6' }))
  await userEvent.selectOptions(
    screen.getByLabelText('Hosting region'),
    'au_sydney'
  )
  await userEvent.selectOptions(
    screen.getByLabelText('Hardware configuration'),
    '16_256'
  )
  await userEvent.type(screen.getByLabelText('Quarterly total (CNY)'), '270')
  await userEvent.type(screen.getByLabelText('Yearly total (CNY)'), '960')
  await userEvent.type(
    screen.getByLabelText('Claude Pro add-on price (CNY)'),
    '200'
  )
  await userEvent.click(
    screen.getByRole('switch', { name: 'Service out of stock' })
  )
  await userEvent.click(
    screen.getByRole('switch', { name: 'Claude Pro out of stock' })
  )
  await userEvent.type(screen.getByLabelText('Stock notice'), 'Restocking soon')
  await userEvent.type(
    screen.getByLabelText('Claude MAX add-on price (CNY)'),
    '1000'
  )
  await userEvent.type(
    screen.getByLabelText('Claude Ultra add-on price (CNY)'),
    '2500'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  expect(put.mock.calls[0][1]).toMatchObject({
    chip: 'm6',
    route: 'mac_mini',
    region: 'au_sydney',
    hardware_config: '16_256',
    quarter_price_cents: 27000,
    annual_price_cents: 96000,
    claude_max_price_cents: 100000,
    claude_ultra_price_cents: 250000,
    claude_pro_price_cents: 20000,
    out_of_stock: true,
    claude_pro_out_of_stock: true,
    stock_note: 'Restocking soon',
  })
  await userEvent.selectOptions(screen.getByLabelText('Route'), 'vm')
  expect(
    screen.queryByRole('radio', { name: 'Apple M6' })
  ).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  expect(put.mock.calls[1][1]).toMatchObject({
    chip: '',
    route: 'vm',
    region: '',
    hardware_config: '',
    quarter_price_cents: 0,
    annual_price_cents: 0,
    claude_max_price_cents: 0,
    claude_ultra_price_cents: 0,
  })
})

it('shows the saved offer and the original delivery note without a coupon step', async () => {
  const original = catalog.services
  const base = original[0]
  catalog.services = [
    {
      ...base,
      id: 1,
      title: 'Setup',
      tags: ['guardian:setup'],
      price_cents: 29900,
      offer_price_cents: 24900,
      offer_label: '元旦特惠',
      delivery_note: 'Ready tomorrow',
      badge: 'Popular',
    },
    {
      ...base,
      id: 2,
      title: 'Premium AI Pro',
      price_cents: 79800,
      offer_price_cents: 74850,
    },
    { ...base, id: 3, title: 'Claude Pro', price_cents: 49900 },
    {
      ...base,
      id: 4,
      title: 'No reduction',
      price_cents: 29900,
      offer_price_cents: 29900,
    },
  ]
  try {
    renderSection({})
    const cards = await screen.findAllByRole('article')
    expect(screen.getAllByText('Offer price')).toHaveLength(2)
    expect(within(cards[0]).getByText('元旦特惠')).toBeVisible()
    expect(within(cards[0]).getByText('−¥50')).toBeVisible()
    expect(within(cards[0]).getByText('¥249')).toBeVisible()
    expect(within(cards[0]).getByText('¥299').tagName).toBe('DEL')
    expect(within(cards[0]).getByText('Ready tomorrow')).toBeVisible()
    expect(within(cards[0]).getByText('Popular')).toBeVisible()
    expect(within(cards[1]).getByText('Sale')).toBeVisible()
    expect(within(cards[1]).getByText('−¥49.50')).toBeVisible()
    expect(within(cards[1]).getByText('¥748.50')).toBeVisible()
    expect(within(cards[2]).getByText('¥499')).toBeVisible()
    expect(within(cards[3]).getByText('¥299')).toBeVisible()
    await userEvent.click(
      within(cards[1]).getByRole('button', { name: 'Book this service' })
    )
    expect(navigate).toHaveBeenCalledWith({
      to: '/sign-in',
      search: { redirect: '/guardian/services?service=2' },
    })
  } finally {
    catalog.services = original
  }
})

it('validates the offer and previews the saved difference without touching renewal pricing', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: {} } })
  const client = new QueryClient()
  const product = {
    ...catalog.services[0],
    delivery_note: 'Next day',
    renewable_account_enabled: true,
    account_renewal_price_cents: 47400,
  }
  const view = render(
    <QueryClientProvider client={client}>
      <GuardianServiceDialog
        service={product}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </QueryClientProvider>
  )
  const price = screen.getByLabelText('Offer price (CNY)')
  const label = screen.getByLabelText('Sticker text')
  expect(label).toBeDisabled()
  await userEvent.type(price, '0')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(
    await screen.findByText('Enter a price between 0.01 and 100000 yuan')
  ).toBeVisible()
  await userEvent.clear(price)
  await userEvent.type(price, '399')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(
    await screen.findByText(
      'The offer price must be lower than the regular price'
    )
  ).toBeVisible()
  expect(put).not.toHaveBeenCalled()
  await userEvent.clear(price)
  await userEvent.type(price, '348.50')
  await userEvent.type(label, ' 元旦特惠 ')
  expect(screen.getByText('−¥50.50')).toBeVisible()
  expect(screen.getByText('元旦特惠')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  const saved = put.mock.calls[0][1] as GuardianService
  expect(saved).toMatchObject({
    price_cents: 39900,
    offer_price_cents: 34850,
    offer_label: '元旦特惠',
    account_renewal_price_cents: 47400,
    delivery_note: 'Next day',
  })
  view.unmount()
  render(
    <QueryClientProvider client={client}>
      <GuardianServiceDialog
        service={{ ...product, ...saved }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </QueryClientProvider>
  )
  expect(screen.getByLabelText('Offer price (CNY)')).toHaveValue('348.50')
  expect(screen.getByLabelText('Sticker text')).toHaveValue('元旦特惠')
  await userEvent.clear(screen.getByLabelText('Offer price (CNY)'))
  expect(screen.queryByText('Customer preview')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  expect(put.mock.calls[1][1]).toMatchObject({
    price_cents: 39900,
    offer_price_cents: 0,
    offer_label: '',
    account_renewal_price_cents: 47400,
  })
  await userEvent.type(screen.getByLabelText('Offer price (CNY)'), '0.001')
  await userEvent.selectOptions(screen.getByLabelText('Route'), 'mac_mini')
  expect(screen.queryByLabelText('Offer price (CNY)')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Sticker text')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(3))
  expect(put.mock.calls[2][1]).toMatchObject({
    route: 'mac_mini',
    offer_price_cents: 0,
    offer_label: '',
  })
})

it('keeps an out-of-stock service visible but disables booking', async () => {
  catalog.services[0].out_of_stock = true
  catalog.services[0].stock_note = 'Restocking soon'
  try {
    renderSection({})
    expect(await screen.findByText('VM route setup')).toBeVisible()
    expect(screen.getByText('Restocking soon')).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Temporarily out of stock' })
    ).toBeDisabled()
  } finally {
    delete catalog.services[0].out_of_stock
    delete catalog.services[0].stock_note
  }
})

it('filters the suite by category, respects manual choices and keeps unknown services in All', async () => {
  const original = catalog.services
  const base = original[0]
  catalog.services = [
    { ...base, id: 1, title: 'Premium AI' },
    { ...base, id: 2, title: 'Claude Ultra', out_of_stock: true },
    { ...base, id: 3, title: 'Premium AI Pro' },
    { ...base, id: 4, title: 'APEX CLAUDE' },
    {
      ...base,
      id: 5,
      title: 'Claude Max',
      tags: ['guardian:custom', 'Special'],
    },
    { ...base, id: 6, title: 'New listing' },
    {
      ...base,
      id: 7,
      title: 'Mac Mini M4',
      route: 'mac_mini',
      tags: ['guardian:cvp'],
    },
    { ...base, id: 8, title: 'Specialist support', tags: ['guardian:cvp'] },
    { ...base, id: 9, title: 'CVP代过' },
  ]
  // jsdom does not load the Tailwind stylesheet used by entrance animations.
  const style = document.createElement('style')
  style.textContent = '.opacity-0 { opacity: 0 }'
  document.head.append(style)
  try {
    renderSection({})
    const filters = within(
      await screen.findByRole('group', { name: 'Claude Suite category' })
    )
    expect(screen.getAllByRole('article')).toHaveLength(8)
    expect(screen.queryByText('guardian:custom')).not.toBeInTheDocument()
    expect(screen.queryByText('guardian:cvp')).not.toBeInTheDocument()
    expect(screen.queryByText('Mac Mini M4')).not.toBeInTheDocument()
    for (const [name, titles] of [
      ['Environment setup only 1', ['Premium AI']],
      ['Ready-made accounts 1', ['Claude Ultra']],
      ['Setup + account 1', ['Premium AI Pro']],
      ['Premium customization 2', ['APEX CLAUDE', 'Claude Max']],
      ['CVP assistance 2', ['Specialist support', 'CVP代过']],
    ] as const) {
      const button = filters.getByRole('button', { name })
      await userEvent.click(button)
      expect(button).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getAllByRole('article')).toHaveLength(titles.length)
      for (const title of titles) expect(screen.getByText(title)).toBeVisible()
      await userEvent.click(filters.getByRole('button', { name: 'All 8' }))
      const cards = screen.getAllByRole('article')
      expect(cards).toHaveLength(8)
      for (const card of cards) expect(card).toBeVisible()
    }
    expect(screen.getByText('Special')).toBeVisible()
    expect(screen.getByText('New listing')).toBeVisible()
  } finally {
    style.remove()
    catalog.services = original
  }
})

it('shows only the configured CVP service on the Mythos deep link and honors manual categories', async () => {
  const original = catalog.services
  const base = original[0]
  catalog.services = [
    { ...base, id: 12, title: 'Specialist support', tags: ['guardian:cvp'] },
    { ...base, id: 13, title: 'CVP代过', tags: ['guardian:account'] },
    { ...base, id: 14, title: 'Enterprise' },
  ]
  try {
    renderSection({ filter: 'cvp' })
    const filters = within(
      await screen.findByRole('group', { name: 'Claude Suite category' })
    )
    expect(
      filters.getByRole('button', { name: 'CVP assistance 1' })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      filters.getByRole('button', { name: 'Ready-made accounts 1' })
    ).toBeVisible()
    expect(
      filters.getByRole('button', { name: 'Premium customization 1' })
    ).toBeVisible()
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByText('Specialist support')).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  } finally {
    catalog.services = original
  }
})

it('keeps an empty CVP deep link scoped to its category instead of offering unrelated services', async () => {
  renderSection({ filter: 'cvp' })
  expect(
    await screen.findByRole('button', { name: 'CVP assistance 0' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(
    screen.getByText('No services are listed in this category yet.')
  ).toBeVisible()
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'All 1' })).toBeEnabled()
})

it('shows only configured display tags without changing the service price', async () => {
  ;(catalog.services[0] as GuardianService).tags = [
    'Static IP',
    'Claude Pro subscription',
    'guardian:form:route',
  ]
  try {
    renderSection({})
    expect(await screen.findByText('Static IP')).toBeVisible()
    expect(screen.getByText('Claude Pro subscription')).toBeVisible()
    expect(screen.queryByText('guardian:form:route')).not.toBeInTheDocument()
    expect(
      screen.queryByText('Claude Ultra subscription')
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  } finally {
    delete (catalog.services[0] as GuardianService).tags
  }
})

it('edits a manual category separately from display tags and can restore automatic grouping', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: {} } })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GuardianServiceDialog
        service={{
          ...catalog.services[0],
          title: 'Claude Pro',
          tags: ['Custom network', 'guardian:custom'],
        }}
        onClose={() => undefined}
        onSaved={() => undefined}
      />
    </QueryClientProvider>
  )
  const selector = screen.getByLabelText('Claude Suite category')
  expect(selector).toHaveValue('guardian:custom')
  expect(screen.getAllByRole('button', { name: 'Remove tag' })).toHaveLength(1)
  await userEvent.selectOptions(selector, 'guardian:bundle')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  expect(put.mock.calls[0][1]).toMatchObject({
    tags: ['Custom network', 'guardian:bundle'],
  })
  expect(put.mock.calls[0][1]).not.toHaveProperty('category')
  await userEvent.selectOptions(selector, '')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  expect(put.mock.calls[1][1]).toMatchObject({ tags: ['Custom network'] })
  await userEvent.selectOptions(selector, 'CVP assistance')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(3))
  expect(put.mock.calls[2][1]).toMatchObject({
    tags: ['Custom network', 'guardian:cvp'],
  })
})

it('loads the checkout override separately, saves the selected fields and restores category defaults', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: {} } })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GuardianServiceDialog
        service={{
          ...catalog.services[0],
          tags: ['Static IP', 'guardian:account', 'guardian:form:route'],
        }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </QueryClientProvider>
  )
  const fields = screen.getByLabelText('Environment fields at checkout')
  expect(fields).toHaveDisplayValue('Route only')
  expect(screen.getAllByRole('button', { name: 'Remove tag' })).toHaveLength(1)
  await userEvent.selectOptions(fields, 'Operating system only')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  expect(put.mock.calls[0][1]).toMatchObject({
    tags: ['Static IP', 'guardian:account', 'guardian:form:os'],
    price_cents: 39900,
    route: 'vm',
  })
  await userEvent.selectOptions(fields, '')
  expect(fields).toHaveDisplayValue('Follow category (Neither)')
  await userEvent.selectOptions(
    screen.getByLabelText('Claude Suite category'),
    'guardian:setup'
  )
  expect(fields).toHaveDisplayValue(
    'Follow category (Route and operating system)'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  expect(put.mock.calls[1][1]).toMatchObject({
    tags: ['Static IP', 'guardian:setup'],
  })
})

it('keeps existing tags intact when a checkout override exceeds the catalog limit', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: {} } })
  const tags = Array.from({ length: 7 }, (_, i) => `Tag ${i}`)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GuardianServiceDialog
        service={{
          ...catalog.services[0],
          tags: [...tags, 'guardian:account'],
        }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </QueryClientProvider>
  )
  const fields = screen.getByLabelText('Environment fields at checkout')
  await userEvent.selectOptions(fields, 'Route only')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(
    await screen.findByText(/Too many display tags for these checkout settings/)
  ).toBeVisible()
  expect(fields).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getAllByRole('button', { name: 'Remove tag' })).toHaveLength(7)
  expect(put).not.toHaveBeenCalled()
  await userEvent.click(
    screen.getAllByRole('button', { name: 'Remove tag' })[0]
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  expect(put.mock.calls[0][1]).toMatchObject({
    tags: [...tags.slice(1), 'guardian:account', 'guardian:form:route'],
  })
})

it('preserves eight existing tags when a manual category would exceed the limit', async () => {
  const put = vi.spyOn(api, 'put')
  const tags = Array.from({ length: 8 }, (_, i) => `Tag ${i}`)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GuardianServiceDialog
        service={{ ...catalog.services[0], tags }}
        onClose={() => undefined}
        onSaved={() => undefined}
      />
    </QueryClientProvider>
  )
  await userEvent.selectOptions(
    screen.getByLabelText('Claude Suite category'),
    'guardian:account'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(
    await screen.findByText('A manual category allows up to 7 display tags')
  ).toBeVisible()
  expect(screen.getAllByRole('button', { name: 'Remove tag' })).toHaveLength(8)
  expect(put).not.toHaveBeenCalled()
})

it('edits optional display tags and allows removing all tags', async () => {
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: {} } })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GuardianServiceDialog
        service={catalog.services[0]}
        onClose={() => undefined}
        onSaved={() => undefined}
      />
    </QueryClientProvider>
  )
  await userEvent.click(screen.getByRole('button', { name: 'Static IP' }))
  await userEvent.type(
    screen.getByLabelText('Display tags'),
    'Custom network{Enter}'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  expect(put.mock.calls[0][1]).toMatchObject({
    tags: ['Static IP', 'Custom network'],
  })
  for (const remove of screen.getAllByRole('button', { name: 'Remove tag' })) {
    await userEvent.click(remove)
  }
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  expect(put.mock.calls[1][1]).toMatchObject({ tags: [] })
})

it('keeps IP choices off cards and shows them after booking', async () => {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'alice', role: 1 })
  const original = catalog.services[0]
  catalog.services[0] = {
    ...original,
    ip_enabled: true,
    ip_options: [
      {
        id: 'home',
        name: 'Residential IP',
        description: 'Dedicated address',
        price_cents: 5000,
        quarter_price_cents: 14000,
        annual_price_cents: 50000,
        enabled: true,
      },
      {
        id: 'dc',
        name: 'Datacenter IP',
        description: '',
        price_cents: 2000,
        quarter_price_cents: 5500,
        annual_price_cents: 20000,
        enabled: true,
      },
      {
        id: 'off',
        name: 'Hidden IP',
        description: '',
        price_cents: 1000,
        quarter_price_cents: 3000,
        annual_price_cents: 12000,
        enabled: false,
      },
    ],
  }
  try {
    renderSection({})
    await screen.findByRole('button', { name: 'Book this service' })
    expect(screen.queryByText('Residential IP')).not.toBeInTheDocument()
    expect(screen.queryByText('Datacenter IP')).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Book this service' })
    )
    const dialog = within(
      await screen.findByRole('dialog', { name: original.title })
    )
    expect(dialog.getByRole('radio', { name: /Residential IP/ })).toBeVisible()
    expect(dialog.getByRole('radio', { name: /Datacenter IP/ })).toBeVisible()
    expect(dialog.queryByText('Hidden IP')).not.toBeInTheDocument()
    expect(
      dialog.queryByRole('radiogroup', { name: 'IP billing period' })
    ).not.toBeInTheDocument()
  } finally {
    catalog.services[0] = original
  }
})
