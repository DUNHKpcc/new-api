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
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { BrandWordmark } from '../BrandWordmark'
import { isNewYear, useNewYearStage } from '../new-year'
import { NewYearTheme } from '../NewYearTheme'

function TestPage() {
  const stage = useNewYearStage()
  return (
    <main ref={stage}>
      <div data-testid='existing-background' />
      <a href='/guardian'>
        <BrandWordmark>Claude-Guardian</BrandWordmark>
      </a>
      <h1>
        <BrandWordmark brand='DPCC API'>DPCC API for</BrandWordmark>
      </h1>
      <button type='button'>Test page action</button>
    </main>
  )
}

function page(pathname: string) {
  return (
    <NewYearTheme pathname={pathname}>
      <TestPage />
    </NewYearTheme>
  )
}

function motionPreference(reduce: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((media) => ({
    media,
    matches: reduce && media.includes('prefers-reduced-motion'),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
  }))
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-31T16:00:00Z'))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  motionPreference(false)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('uses the Beijing calendar for the two festival days, irrespective of browser time zone', () => {
  expect(isNewYear(Date.parse('2026-12-30T15:59:59.999Z'))).toBe(false)
  expect(isNewYear(Date.parse('2026-12-30T16:00:00Z'))).toBe(true)
  expect(isNewYear(Date.parse('2027-01-01T15:59:59.999Z'))).toBe(true)
  expect(isNewYear(Date.parse('2027-01-01T16:00:00Z'))).toBe(false)
})

it('starts automatically on a deep link, plays once per path and leaves the page usable', async () => {
  const frames = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(42)
  const clearRect = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    function (this: HTMLCanvasElement) {
      if (!this.hasAttribute('data-new-year-fireworks')) return null
      return {
        canvas: this,
        clearRect,
        beginPath: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
        setTransform: vi.fn(),
      } as unknown as CanvasRenderingContext2D
    }
  )
  const { rerender } = render(page('/guardian/services'))
  const surface = screen.getByRole('main')
  const original = screen.getByTestId('existing-background')
  const canvas = surface.querySelector('[data-new-year-fireworks]')
  expect(canvas).toHaveAttribute('aria-hidden', 'true')
  expect(canvas).toHaveClass('pointer-events-none')
  expect(screen.getByRole('link')).toHaveAccessibleName('Claude-Guardian')
  expect(screen.getByRole('heading')).toHaveTextContent('DPCC API for')
  await waitFor(() => expect(frames).toHaveBeenCalled())
  const finish = frames.mock.calls.at(-1)?.[0]
  expect(finish).toBeDefined()
  act(() => finish?.(performance.now() + 8000))
  expect(clearRect).toHaveBeenCalled()
  expect(surface.querySelector('[data-new-year-fireworks]')).toBeNull()
  fireEvent.click(screen.getByRole('button'))
  rerender(page('/guardian/services'))
  expect(surface.querySelector('[data-new-year-fireworks]')).toBeNull()
  rerender(page('/pricing'))
  expect(surface.querySelector('[data-new-year-fireworks]')).not.toBeNull()
  expect(screen.getByTestId('existing-background')).toBe(original)
})

it('keeps the brand text and existing background without fireworks under reduced motion', () => {
  motionPreference(true)
  const { container } = render(page('/guardian/orders'))
  expect(container.querySelector('[data-new-year-fireworks]')).toBeNull()
  expect(screen.getByRole('link')).toHaveTextContent('Claude-Guardian')
  expect(screen.getByTestId('existing-background')).toBeInTheDocument()
})

it('restores plain brand text when the holiday ends in an open tab', () => {
  vi.restoreAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-01T15:59:59Z'))
  motionPreference(true)
  const { container } = render(page('/wallet'))
  expect(container.querySelector('a canvas')).not.toBeNull()
  act(() => vi.advanceTimersByTime(1000))
  expect(container.querySelector('canvas')).toBeNull()
  expect(screen.getByRole('link')).toHaveTextContent('Claude-Guardian')
  expect(screen.getByRole('heading')).toHaveTextContent('DPCC API for')
})
