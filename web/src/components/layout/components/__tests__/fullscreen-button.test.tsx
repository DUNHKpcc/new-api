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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, expect, it, vi } from 'vitest'

import { FullscreenButton } from '../fullscreen-button'

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const root = document.documentElement
const request = vi.fn()
const exit = vi.fn()

function setFullscreen(element: Element | null) {
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    value: element,
  })
  fireEvent(document, new Event('fullscreenchange'))
}

function enableFullscreen(enabled = true) {
  Object.defineProperties(document, {
    fullscreenEnabled: { configurable: true, value: enabled },
    exitFullscreen: { configurable: true, value: exit },
  })
  Object.defineProperty(root, 'requestFullscreen', {
    configurable: true,
    value: request,
  })
}

afterEach(() => {
  for (const key of [
    'fullscreenEnabled',
    'fullscreenElement',
    'exitFullscreen',
  ]) {
    Reflect.deleteProperty(document, key)
  }
  Reflect.deleteProperty(root, 'requestFullscreen')
})

it('hides the control when the API is missing or blocked by policy', () => {
  const { rerender } = render(<FullscreenButton />)
  expect(screen.queryByRole('button')).toBeNull()
  enableFullscreen(false)
  rerender(<FullscreenButton />)
  expect(screen.queryByRole('button')).toBeNull()
})

it('requests the root on click and follows browser entry and external exit', () => {
  enableFullscreen()
  render(<FullscreenButton />)
  const button = screen.getByRole('button', { name: 'Enter fullscreen' })
  expect(request).not.toHaveBeenCalled()
  fireEvent.click(button)
  expect(request).toHaveBeenCalledWith({ navigationUI: 'hide' })
  expect(button).toHaveAccessibleName('Enter fullscreen')
  setFullscreen(root)
  expect(button).toHaveAccessibleName('Exit fullscreen')
  fireEvent.click(button)
  expect(exit).toHaveBeenCalledOnce()
  setFullscreen(null)
  setFullscreen(root)
  setFullscreen(null)
  expect(button).toHaveAccessibleName('Enter fullscreen')
  expect(exit).toHaveBeenCalledOnce()
})

it('keeps the actual state and reports a rejected request', async () => {
  enableFullscreen()
  request.mockRejectedValueOnce(new TypeError('Denied'))
  render(<FullscreenButton />)
  fireEvent.click(screen.getByRole('button'))
  await waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
  expect(screen.getByRole('button')).toHaveAccessibleName('Enter fullscreen')
})
