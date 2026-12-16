import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, describe, expect, test, vi } from 'vitest'

import enLocale from '@/i18n/locales/en.json'
import zhLocale from '@/i18n/locales/zh.json'

import { GuardianHero } from '../components/hero'
import { PartnersMarqueeSection } from '../components/partners-marquee-section'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function createTestI18n(lng: 'en' | 'zh' = 'en') {
  const i18n = createInstance()
  await i18n.init({
    lng,
    resources: {
      en: { translation: enLocale.translation },
      zh: { translation: zhLocale.translation },
    },
  })
  return i18n
}

describe('PartnersMarqueeSection', () => {
  test('renders all six README partners across two marquee rows with exact links, banner images, and promo codes in Chinese', async () => {
    const i18n = await createTestI18n('zh')

    render(
      <I18nextProvider i18n={i18n}>
        <PartnersMarqueeSection />
      </I18nextProvider>
    )

    const region = screen.getByRole('region', { name: '合作伙伴与生态服务' })
    const primaryLists = within(region).getAllByRole('list', {
      name: '合作伙伴',
    })
    expect(primaryLists).toHaveLength(2)

    const links = within(region).getAllByRole('link')
    expect(links).toHaveLength(6)
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://www.adspower.net/share/PcqC78',
      'https://proxylane.dev/?r=xrrkv5c14udx9pfz41f62icz',
      'https://api.dpccgaming.xyz',
      'https://api.dpccgaming.xyz/guardian',
      'https://api.dpccgaming.xyz/guardian/services?category=mac_mini',
      'https://www.qsu.hk/aff/WQWMVWIF',
    ])

    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }

    const images = within(region).getAllByRole('img')
    expect(images.map((img) => img.getAttribute('src'))).toEqual([
      '/images/guardian/partners/adspower.jpg',
      '/images/guardian/partners/proxylane-zh-light.png',
      '/images/guardian/partners/dpcc-api.webp',
      '/images/guardian/partners/guardian-setup.webp',
      '/images/guardian/partners/mac-mini.png',
      '/images/guardian/partners/qiansu.png',
    ])
    expect(
      region.querySelector(
        'img[src="/images/guardian/partners/proxylane-zh-dark.png"]'
      )
    ).not.toBeNull()

    expect(within(primaryLists[0]).getByText('PcqC78')).toBeInTheDocument()
    expect(
      within(primaryLists[0]).getByText('首月 9 折 · 年付 5 折')
    ).toBeInTheDocument()
    expect(within(primaryLists[0]).getByText('GUARDIAN30')).toBeInTheDocument()
    expect(within(primaryLists[0]).getByText('静态 IP 7 折')).toBeInTheDocument()
    expect(within(primaryLists[1]).getByText('qsuyun888')).toBeInTheDocument()
  })

  test('switches ProxyLane banner variants to English when locale is en', async () => {
    const i18n = await createTestI18n('en')

    render(
      <I18nextProvider i18n={i18n}>
        <PartnersMarqueeSection />
      </I18nextProvider>
    )

    const primaryLists = screen.getAllByRole('list', { name: 'Partners' })
    expect(primaryLists).toHaveLength(2)
    expect(
      primaryLists[0].querySelector(
        'img[src="/images/guardian/partners/proxylane-en-light.png"]'
      )
    ).not.toBeNull()
    expect(
      primaryLists[0].querySelector(
        'img[src="/images/guardian/partners/proxylane-en-dark.png"]'
      )
    ).not.toBeNull()
  })

  test('keeps the duplicated marquee tracks hidden from assistive tech and keyboard focus', async () => {
    const i18n = await createTestI18n('en')

    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <PartnersMarqueeSection />
      </I18nextProvider>
    )

    const cloneLists = container.querySelectorAll('[data-marquee-clone="true"]')
    expect(cloneLists).toHaveLength(4)
    for (const cloneList of cloneLists) {
      expect(cloneList).toHaveAttribute('aria-hidden', 'true')
      const cloneLinks = cloneList.querySelectorAll('a')
      expect(cloneLinks).toHaveLength(3)
      for (const link of cloneLinks) {
        expect(link).toHaveAttribute('tabindex', '-1')
      }
      expect(cloneList.querySelectorAll('button')).toHaveLength(0)
    }

    // Only the two primary tracks' 6 links and 3 promo copy buttons are exposed to accessible queries.
    expect(screen.getAllByRole('link')).toHaveLength(6)
    expect(screen.getAllByRole('button')).toHaveLength(3)
  })

  test('copies all partner promo codes via the shared CopyButton', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const i18n = await createTestI18n('en')

    render(
      <I18nextProvider i18n={i18n}>
        <PartnersMarqueeSection />
      </I18nextProvider>
    )

    const adsPowerCopy = screen.getByRole('button', {
      name: 'Copy promo code PcqC78',
    })
    fireEvent.click(adsPowerCopy)
    expect(writeText).toHaveBeenCalledWith('PcqC78')

    const proxyLaneCopy = screen.getByRole('button', {
      name: 'Copy promo code GUARDIAN30',
    })
    fireEvent.click(proxyLaneCopy)
    expect(writeText).toHaveBeenCalledWith('GUARDIAN30')

    const qiansuCopy = screen.getByRole('button', {
      name: 'Copy promo code qsuyun888',
    })
    fireEvent.click(qiansuCopy)
    expect(writeText).toHaveBeenCalledWith('qsuyun888')
    expect(
      await screen.findAllByRole('button', { name: 'Copied' })
    ).toHaveLength(3)
  })

  test('links the hero scroll cue to the partners section right below the hero', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { enabled: false } },
    })
    const i18n = await createTestI18n('en')
    const root = createRootRoute()
    const guardian = createRoute({
      getParentRoute: () => root,
      path: '/guardian',
      component: () => (
        <>
          <GuardianHero />
          <PartnersMarqueeSection />
        </>
      ),
    })
    const router = createRouter({
      routeTree: root.addChildren([guardian]),
      history: createMemoryHistory({ initialEntries: ['/guardian'] }),
    })
    await router.load()

    render(
      <QueryClientProvider client={client}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>
    )

    const scrollCue = screen.getByRole('link', { name: 'Scroll to explore' })
    expect(scrollCue).toHaveAttribute('href', '/guardian#partners')
    expect(document.querySelector('#partners')).not.toBeNull()
  })

  test('defines hover/focus pause, reduced-motion fallback, and 8px radius cap rules in guardian.css', () => {
    const css = readFileSync(
      resolve(process.cwd(), 'src/styles/guardian.css'),
      'utf8'
    )

    expect(css).toContain('@keyframes guardian-partners-marquee')
    expect(css).toContain('.guardian-root .g-partners-track-reverse')
    expect(css).toContain(
      '.guardian-root .g-partners-viewport:hover .g-partners-track'
    )
    expect(css).toContain(
      '.guardian-root .g-partners-viewport:focus-within .g-partners-track'
    )
    expect(css).toContain('animation-play-state: paused;')
    expect(css).toContain(
      ".guardian-root .g-partners-group[data-marquee-clone='true']"
    )
    expect(css).toContain('--g-radius: 8px;')
    expect(css).not.toContain('border-radius: 999px;')
    expect(css).not.toContain('border-radius: 0.375rem;')
  })
})
