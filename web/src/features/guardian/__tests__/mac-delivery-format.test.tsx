import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import type { ReactNode } from 'react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, describe, expect, test, vi } from 'vitest'

import enLocale from '@/i18n/locales/en.json'
import zhLocale from '@/i18n/locales/zh.json'
import { api } from '@/lib/api'

import { GuardianOrderDialog } from '../components/admin/order-dialog'
import { OrderCard } from '../components/order-card'
import {
  EMPTY_MAC_DELIVERY,
  formatMacDeliveryHistorySummary,
  getBeijingRemainingDays,
  isSafeHttpUrl,
  parseMacDelivery,
  resolveMacSshCommand,
  serializeMacDelivery,
  type MacDeliveryData,
} from '../lib/mac-delivery'
import type { AdminGuardianOrder, GuardianOrder } from '../types'

const clients: QueryClient[] = []

afterEach(() => {
  cleanup()
  clients.forEach((client) => client.clear())
  clients.length = 0
  vi.restoreAllMocks()
})

const fullDelivery: MacDeliveryData = {
  machineId: 'kr-mac-064',
  machineStatus: '已就绪',
  machineSpec: 'Claude Max 成品账号 + Mac mini M4 (16GB 内存 · 256GB SSD)',
  expiresAt: '2027-01-02 23:59',
  uuCode: '917497006',
  uuPassword: 'uu-secret-pass',
  sshIp: '203.236.50.94',
  sshCommand: '',
  adminUser: 'hpc',
  adminPassword: 'admin-secret-pass',
  connectionNote: '在电脑或手机上打开 UU 远程输入连接代码和密码即可连接。',
  machineRegion: 'Mac mini M4 · KR',
  accountTier: 'Max · 已配置',
  claudeAccount: 'tonyt@nknox.com',
  loginLinkAt: '2026-12-03 18:54:38',
  loginLinkUrl: 'https://claude.ai/magic-link/example',
  accountNote: '账号开通后先静置一段时间确认稳定再交付。',
  mailUrl: 'https://sgasgw.com/mail/login',
  mailUser: 'tonyt@nknox.com',
  mailPassword: 'mail-secret-pass',
  mailExpiresAt: '2027-01-03 03:18:42',
  mailNote: '在网页上看 Claude 的登录邮件，不用确认。',
  extraNote: '如有连接问题请联系客服。',
}

function makeOrder(
  overrides: Partial<AdminGuardianOrder> = {}
): AdminGuardianOrder {
  return {
    id: 42,
    trade_no: 'SVCUSR9MAC1761500000',
    user_id: 9,
    username: 'bob',
    service_id: 7,
    service_title: 'Overseas Mac mini M4',
    amount_cents: 99900,
    payment_method: 'alipay',
    status: 'delivered',
    route: 'mac_mini',
    os: 'macos',
    contact_type: 'qq',
    contact: '123456',
    note: '',
    admin_note: '',
    created_at: 1761500000,
    paid_at: 1761500100,
    delivered_at: 1761500200,
    updated_at: 1761500200,
    ...overrides,
  }
}

async function renderWithApp(node: ReactNode, lng: 'en' | 'zh' = 'zh') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  const i18n = createInstance()
  await i18n.init({
    lng,
    resources: {
      en: { translation: enLocale.translation },
      zh: { translation: zhLocale.translation },
    },
  })
  const router = createRouter({
    routeTree: createRootRoute({ component: () => node }),
    history: createMemoryHistory({ initialEntries: ['/guardian/orders'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>
  )
}

describe('mac-delivery codec & helpers', () => {
  test('round-trips structured Mac delivery compactly within 2000 characters', () => {
    const serialized = serializeMacDelivery(fullDelivery)
    expect(serialized.length).toBeLessThan(1000)

    const parsed = parseMacDelivery(serialized)
    expect(parsed.structured).toBe(true)
    expect(parsed.data).toEqual(fullDelivery)
  })

  test('falls back to plain text when no structured Mac fields are filled or payload is malformed', () => {
    const plain = serializeMacDelivery({
      ...EMPTY_MAC_DELIVERY,
      extraNote: '  Plain support message  ',
    })
    expect(plain).toBe('Plain support message')
    expect(parseMacDelivery(plain)).toEqual({
      structured: false,
      data: { ...EMPTY_MAC_DELIVERY, extraNote: 'Plain support message' },
    })

    const broken = parseMacDelivery('__guardian_mac_delivery_v1__:{bad-json')
    expect(broken.structured).toBe(false)
    expect(broken.data.extraNote).toBe('__guardian_mac_delivery_v1__:{bad-json')
  })

  test('derives SSH command, validates safe URLs, computes Beijing remaining days, and masks secrets in history', () => {
    expect(
      resolveMacSshCommand({
        sshCommand: '',
        adminUser: 'hpc',
        sshIp: '203.236.50.94',
      })
    ).toBe('ssh hpc@203.236.50.94')
    expect(
      resolveMacSshCommand({
        sshCommand: 'ssh -p 2222 hpc@203.236.50.94',
        adminUser: 'hpc',
        sshIp: '203.236.50.94',
      })
    ).toBe('ssh -p 2222 hpc@203.236.50.94')

    expect(isSafeHttpUrl('https://sgasgw.com/mail/login')).toBe(true)
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false)

    // 2026-12-03 23:59:00+08:00 -> 2027-01-02 23:59:00+08:00 = 30 days
    const now = new Date('2026-12-03T15:59:00.000Z')
    expect(getBeijingRemainingDays('2027-01-02 23:59', now)).toBe(30)
    expect(getBeijingRemainingDays('not-a-date', now)).toBeNull()

    const summary = formatMacDeliveryHistorySummary(
      serializeMacDelivery(fullDelivery),
      (key) => key
    )
    expect(summary).toContain('Machine ID: kr-mac-064')
    expect(summary).toContain('SSH command: ssh hpc@203.236.50.94')
    expect(summary).not.toContain('uu-secret-pass')
    expect(summary).not.toContain('admin-secret-pass')
    expect(summary).not.toContain('mail-secret-pass')
    expect(summary).toContain('UU Remote password: ••••••••')
  })
})

describe('Mac delivery customer & admin views', () => {
  test('renders structured Mac delivery card on OrderCard with reveal/hide secrets, copy actions, and safe links', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const order: GuardianOrder = makeOrder({
      admin_note: serializeMacDelivery(fullDelivery),
    })

    await renderWithApp(<OrderCard order={order} />, 'zh')

    const section = screen.getByRole('region', { name: 'Mac 交付信息' })
    expect(within(section).getByText('kr-mac-064')).toBeInTheDocument()
    expect(within(section).getByText('已就绪')).toBeInTheDocument()
    // Detailed credentials stay out of the inline order card until the floating dialog opens.
    expect(screen.queryByText('917497006')).toBeNull()

    await userEvent.click(
      within(section).getByRole('button', { name: '查看交付信息' })
    )

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('917497006')).toBeInTheDocument()
    expect(
      within(dialog).getByText('ssh hpc@203.236.50.94')
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Mac mini M4 · KR')).toBeInTheDocument()
    expect(within(dialog).getByText('Max · 已配置')).toBeInTheDocument()

    // Passwords stay masked until explicitly revealed.
    expect(within(dialog).queryByText('uu-secret-pass')).toBeNull()
    expect(within(dialog).queryByText('admin-secret-pass')).toBeNull()
    expect(within(dialog).queryByText('mail-secret-pass')).toBeNull()

    const showUuButton = within(dialog).getByRole('button', {
      name: '显示UU 远程密码',
    })
    fireEvent.click(showUuButton)
    expect(within(dialog).getByText('uu-secret-pass')).toBeInTheDocument()

    const copySshButton = within(dialog).getByRole('button', {
      name: '复制SSH 命令',
    })
    fireEvent.click(copySshButton)
    expect(writeText).toHaveBeenCalledWith('ssh hpc@203.236.50.94')

    // Neither login link nor mailbox URL exposes a clickable Open button; users copy them to the overseas Mac.
    expect(within(dialog).queryByRole('link')).toBeNull()
    expect(
      within(dialog).getByText(
        '邮箱登录和邮件查看均须在海外 Mac 上进行，切勿在本地设备打开。'
      )
    ).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', { name: '复制登录链接' })
    )
    expect(writeText).toHaveBeenCalledWith(
      'https://claude.ai/magic-link/example'
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: '复制邮箱登录网址' })
    )
    expect(writeText).toHaveBeenCalledWith('https://sgasgw.com/mail/login')
  })

  test('does not render clickable external links for unsafe URLs and keeps plain-text fallback for legacy Mac orders', async () => {
    const unsafeOrder: GuardianOrder = makeOrder({
      admin_note: serializeMacDelivery({
        ...EMPTY_MAC_DELIVERY,
        machineId: 'kr-mac-065',
        loginLinkUrl: 'javascript:alert(1)',
        mailUrl: 'javascript:void(0)',
      }),
    })
    await renderWithApp(<OrderCard order={unsafeOrder} />, 'zh')
    const section = screen.getByRole('region', { name: 'Mac 交付信息' })
    await userEvent.click(
      within(section).getByRole('button', { name: '查看交付信息' })
    )
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByRole('link')).toBeNull()

    cleanup()
    const legacyOrder: GuardianOrder = makeOrder({
      admin_note: '旧版纯文本交付说明',
    })
    await renderWithApp(<OrderCard order={legacyOrder} />, 'zh')
    expect(screen.queryByRole('region', { name: 'Mac 交付信息' })).toBeNull()
    expect(screen.getByText('旧版纯文本交付说明')).toBeInTheDocument()
  })

  test('opens secondary 3-tab Mac delivery dialog in GuardianOrderDialog and saves serialized admin_note', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({
      data: { success: true, message: '', data: makeOrder() },
    })
    const onSaved = vi.fn()

    await renderWithApp(
      <GuardianOrderDialog
        order={makeOrder({ status: 'in_progress' })}
        onClose={() => undefined}
        onSaved={onSaved}
      />,
      'zh'
    )

    await userEvent.click(screen.getByRole('button', { name: '编辑交付信息' }))
    await userEvent.type(screen.getByLabelText('机器编号'), 'kr-mac-064')
    await userEvent.type(screen.getByLabelText('UU 远程连接代码'), '917497006')
    await userEvent.type(screen.getByLabelText('Mac IP'), '203.236.50.94')
    await userEvent.type(screen.getByLabelText('管理员账户'), 'hpc')
    await userEvent.click(screen.getByRole('tab', { name: '机器与账号' }))
    await userEvent.type(
      screen.getByLabelText('Claude 账号'),
      'tonyt@nknox.com'
    )
    await userEvent.click(screen.getByRole('button', { name: '完成' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    const payload = put.mock.calls[0]?.[1] as {
      status: string
      admin_note: string
    }
    expect(payload.status).toBe('in_progress')
    const parsed = parseMacDelivery(payload.admin_note)
    expect(parsed.structured).toBe(true)
    expect(parsed.data.machineId).toBe('kr-mac-064')
    expect(parsed.data.uuCode).toBe('917497006')
    expect(parsed.data.sshIp).toBe('203.236.50.94')
    expect(parsed.data.adminUser).toBe('hpc')
    expect(parsed.data.claudeAccount).toBe('tonyt@nknox.com')
  })

  test('masks structured Mac delivery passwords in order history diff', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          total: 1,
          items: [
            {
              id: 1,
              actor_id: 2,
              actor_type: 'admin',
              action: 'admin_updated',
              created_at: 1761500200,
              before: {
                status: 'in_progress',
                admin_note: '',
                contact_type: 'qq',
                contact: '123456',
                note: '',
              },
              after: {
                status: 'delivered',
                admin_note: serializeMacDelivery(fullDelivery),
                contact_type: 'qq',
                contact: '123456',
                note: '',
              },
            },
          ],
        },
      },
    })

    await renderWithApp(
      <GuardianOrderDialog
        order={makeOrder()}
        onClose={() => undefined}
        onSaved={() => undefined}
      />,
      'zh'
    )

    await userEvent.click(screen.getByRole('button', { name: '订单变更记录' }))
    expect(await screen.findByText(/机器编号: kr-mac-064/)).toBeInTheDocument()
    expect(screen.queryByText(/uu-secret-pass/)).toBeNull()
    expect(screen.queryByText(/admin-secret-pass/)).toBeNull()
    expect(screen.queryByText(/mail-secret-pass/)).toBeNull()
  })
})
