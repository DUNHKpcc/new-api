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
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { AnnouncementsSection } from '../announcements-section'
import { GlobalNotificationsSection } from '../global-notifications-section'

const legacy = {
  id: 1,
  content: 'Main **text**',
  extra: 'Main footnote',
  image: 'data:image/webp;base64,AAAA',
  type: 'default',
  publishDate: '2026-12-30T00:00:00Z',
}
const clients: QueryClient[] = []

function renderSettings(ordinary = false) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  clients.push(client)
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  render(
    <QueryClientProvider client={client}>
      {ordinary ? (
        <AnnouncementsSection data='[]' enabled />
      ) : (
        <GlobalNotificationsSection
          data={JSON.stringify([legacy])}
          enabled
          guardianData='[]'
          guardianEnabled={false}
        />
      )}
    </QueryClientProvider>
  )
  return put
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  clients.splice(0).forEach((client) => client.clear())
})

it('keeps independent drafts and saves Guardian HTML without a separate image or main-site entries', async () => {
  const put = renderSettings()
  const user = userEvent.setup()
  expect(screen.getByRole('tab', { name: 'Main site' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await user.click(screen.getByRole('tab', { name: 'Guardian' }))
  expect(screen.getByRole('switch', { name: 'Enabled' })).not.toBeChecked()
  await user.click(screen.getByRole('switch', { name: 'Enabled' }))
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/option/', {
      key: 'console_setting.guardian_global_notifications_enabled',
      value: true,
    })
  )
  await user.click(screen.getByRole('button', { name: 'Add notification' }))
  const dialog = within(screen.getByRole('dialog'))
  const source = dialog.getByRole('textbox', { name: 'Custom HTML' })
  expect(dialog.queryByLabelText('Upload announcement image')).toBeNull()
  const html = `<style>.x{font:16px serif}</style><h2 class="x">Guardian update</h2><p>${'a'.repeat(510)}</p>`
  fireEvent.change(source, { target: { value: html } })
  await waitFor(() =>
    expect(
      dialog.getByTitle('Notification content').getAttribute('srcdoc')
    ).toContain('font:16px serif')
  )
  await user.click(dialog.getByRole('button', { name: 'Add' }))
  expect(await screen.findByText(/Guardian update/)).toBeVisible()
  await user.click(screen.getByRole('tab', { name: 'Main site' }))
  expect(screen.getByRole('button', { name: 'Save Settings' })).toBeDisabled()
  expect(screen.getByRole('switch', { name: 'Enabled' })).toBeChecked()
  await user.click(screen.getByRole('tab', { name: 'Guardian' }))
  await user.click(screen.getByRole('button', { name: 'Save Settings' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  const saved = put.mock.calls[1][1] as { key: string; value: string }
  expect(saved.key).toBe('console_setting.guardian_global_notifications')
  expect(JSON.parse(saved.value)).toEqual([
    expect.objectContaining({ kind: 'html', content: html }),
  ])
  expect(saved.value).not.toContain('"image"')
})

it('prepares the old image, Markdown and footnote for HTML editing but keeps cancel non-destructive', async () => {
  const put = renderSettings()
  await userEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  const source = screen.getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Custom HTML',
  })
  expect(source.value).toContain(legacy.image)
  expect(source.value).toContain('<strong>text</strong>')
  expect(source.value).toContain(legacy.extra)
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('button', { name: 'Save Settings' })).toBeDisabled()
  expect(put).not.toHaveBeenCalled()
})

it('rejects script-bearing markup in the editor before it reaches the notification list', async () => {
  const put = renderSettings()
  await userEvent.click(
    screen.getByRole('button', { name: 'Add notification' })
  )
  const source = screen.getByRole('textbox', { name: 'Custom HTML' })
  fireEvent.change(source, {
    target: { value: '<p>Hi</p><script>bad()</script>' },
  })
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(source).toHaveAttribute('aria-invalid', 'true'))
  expect(put).not.toHaveBeenCalled()
})

it('keeps ordinary announcements on the existing 500-character Markdown form', async () => {
  renderSettings(true)
  await userEvent.click(
    screen.getByRole('button', { name: 'Add Announcement' })
  )
  expect(screen.queryByLabelText('Custom HTML')).toBeNull()
  const content = screen.getByRole('textbox', { name: 'Content' })
  fireEvent.change(content, { target: { value: 'a'.repeat(501) } })
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(content).toHaveAttribute('aria-invalid', 'true'))
})

it('provides a customizable template with a working local preview and protects existing drafts', async () => {
  const put = renderSettings()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Add notification' }))
  await user.click(screen.getByRole('button', { name: 'Use template' }))
  const source = screen.getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Custom HTML',
  })
  const template = source.value
  expect(template).toContain('data-notification-action="close"')
  expect(template).toContain('data-notification-action="read"')
  expect(template).not.toContain('<script')
  await waitFor(() =>
    expect(
      screen.getByTitle('Notification content').getAttribute('srcdoc')
    ).toContain('data-notification-action="read"')
  )
  fireEvent.change(source, { target: { value: '<p>Custom text</p>' } })
  await user.click(screen.getByRole('button', { name: 'Use template' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Cancel',
    })
  )
  expect(source.value).toBe('<p>Custom text</p>')
  fireEvent.change(source, { target: { value: template } })
  await user.click(screen.getByRole('button', { name: 'Add' }))
  await user.click(screen.getByRole('button', { name: 'Save Settings' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  const saved = put.mock.calls[0][1] as { key: string; value: string }
  expect(saved.key).toBe('console_setting.global_notifications')
  expect(JSON.parse(saved.value)).toEqual([
    legacy,
    expect.objectContaining({ kind: 'html', content: template }),
  ])
})
