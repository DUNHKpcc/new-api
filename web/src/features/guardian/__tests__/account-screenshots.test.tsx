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

import { GuardianAccountScreenshotGallery } from '../components/account-screenshot-gallery'
import { GuardianAccountScreenshotsPanel } from '../components/admin/account-screenshots-panel'

const publicGalleryPath = '/api/site-docs/guardian-account-screenshots'
const adminGalleryPath = '/api/site-docs-admin/guardian-account-screenshots'
const imageUrl = `/api/site-doc-images/${'a'.repeat(64)}`
const secondImageUrl = `/api/site-doc-images/${'b'.repeat(64)}`
const document = {
  slug: 'guardian-account-screenshots',
  title: 'Guardian account screenshots',
  category: 'Guardian',
  content: `# Guardian account screenshots\n\n![Account screenshot](${imageUrl})`,
  published: true,
  sort_order: 0,
  version: 1,
  updated_at: 0,
}
const success = <T,>(data: T) => ({ data: { success: true, data } })

function renderGallery(admin = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      {admin ? (
        <GuardianAccountScreenshotsPanel />
      ) : (
        <GuardianAccountScreenshotGallery />
      )}
    </QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('opens a full screenshot in place and ignores external URLs and duplicates', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue(
    success({
      ...document,
      content: `${document.content}\n![Account screenshot](https://example.com/image.webp)\n![Account screenshot](${imageUrl})\n![Account screenshot](${secondImageUrl})`,
    })
  )
  renderGallery()

  const gallery = await screen.findByRole('region', {
    name: 'Account screenshots',
  })
  const buttons = within(gallery).getAllByRole('button')
  expect(buttons).toHaveLength(2)
  expect(buttons[0].querySelector('img')).toHaveAttribute('src', imageUrl)
  expect(buttons[1].querySelector('img')).toHaveAttribute('src', secondImageUrl)
  const user = userEvent.setup()
  buttons[1].focus()
  await user.keyboard('{Enter}')
  const preview = await screen.findByRole('dialog', { name: 'Image Preview' })
  expect(
    within(preview).getByRole('img', { name: 'Account screenshot 2' })
  ).toHaveAttribute('src', secondImageUrl)
  await user.keyboard('{Escape}')
  await waitFor(() => expect(preview).not.toBeInTheDocument())
  await waitFor(() => expect(buttons[1]).toHaveFocus())
  expect(get).toHaveBeenCalledWith(publicGalleryPath)
})

it('keeps the public page clear when the gallery has not been published', async () => {
  const get = vi.spyOn(api, 'get').mockRejectedValue({
    isAxiosError: true,
    response: { status: 404 },
  })
  renderGallery()

  await waitFor(() => expect(get).toHaveBeenCalledWith(publicGalleryPath))
  expect(
    screen.queryByRole('region', { name: 'Account screenshots' })
  ).not.toBeInTheDocument()
  expect(
    screen.queryByText('Failed to load account screenshots')
  ).not.toBeInTheDocument()
})

it('packs six screenshots edge to edge and puts extra screenshots on a horizontal page', async () => {
  const urls = [...'abcdef0'].map(
    (digit) => `/api/site-doc-images/${digit.repeat(64)}`
  )
  vi.spyOn(api, 'get').mockResolvedValue(
    success({
      ...document,
      content: urls.map((url) => `![Account screenshot](${url})`).join('\n'),
    })
  )
  renderGallery()

  const gallery = await screen.findByRole('region', {
    name: 'Account screenshots',
  })
  const [first, second] = within(gallery).getAllByRole('list')
  expect(second).toHaveClass('w-full', 'shrink-0')
  const tiles = within(first).getAllByRole('listitem')
  expect(tiles).toHaveLength(6)
  expect(tiles[0]).toHaveClass('col-span-5', 'row-span-2')
  expect(tiles[1]).toHaveClass('col-span-4')
  expect(tiles[2]).toHaveClass('col-span-3')
  expect(tiles[3]).toHaveClass('col-span-3')
  expect(tiles[4]).toHaveClass('col-span-2')
  expect(tiles[5]).toHaveClass('col-span-2')
  const lead = within(first).getByRole('button', {
    name: 'Account screenshot 1',
  })
  expect(lead).toHaveClass('border-0', 'rounded-none')
  expect(lead.querySelector('img')).toHaveClass('object-cover')
  expect(
    within(second).getByRole('button', { name: 'Account screenshot 7' })
  ).toBeInTheDocument()

  const viewport = gallery.querySelector<HTMLDivElement>(
    '[data-slot="scroll-area-viewport"]'
  )
  if (!viewport) throw new Error('Screenshot viewport is missing')
  const scrollTo = vi.fn((options: ScrollToOptions) => {
    viewport.scrollLeft = options.left ?? 0
    fireEvent.scroll(viewport)
  })
  Object.defineProperties(viewport, {
    clientWidth: { value: 600 },
    scrollWidth: { value: 1200 },
    scrollTo: { value: scrollTo },
  })
  fireEvent.scroll(viewport)

  const previous = within(gallery).getByRole('button', {
    name: 'Previous slide',
  })
  const next = within(gallery).getByRole('button', { name: 'Next slide' })
  expect(previous).toBeDisabled()
  await userEvent.click(next)
  expect(scrollTo).toHaveBeenLastCalledWith(
    expect.objectContaining({ left: 600 })
  )
  expect(next).toBeDisabled()
  await userEvent.click(previous)
  expect(scrollTo).toHaveBeenLastCalledWith(
    expect.objectContaining({ left: 0 })
  )
  expect(previous).toBeDisabled()
})

it('starts small thumbnails at screenshot seven and fills each page before adding another', async () => {
  const urls = Array.from({ length: 19 }, (_, index) => {
    const hex = index.toString(16).padStart(2, '0')
    return `/api/site-doc-images/${hex.repeat(32)}`
  })
  vi.spyOn(api, 'get').mockResolvedValue(
    success({
      ...document,
      content: urls.map((url) => `![Account screenshot](${url})`).join('\n'),
    })
  )
  renderGallery()

  const gallery = await screen.findByRole('region', {
    name: 'Account screenshots',
  })
  const pages = within(gallery).getAllByRole('list')
  const tiles = pages.map((page) => within(page).getAllByRole('listitem'))
  expect(tiles.map((page) => page.length)).toEqual([6, 12, 1])
  for (const tile of [...tiles[1], ...tiles[2]]) {
    expect(tile).toHaveClass('col-span-2')
    expect(tile).not.toHaveClass('row-span-2')
  }
  expect(
    within(pages[1]).getByRole('button', { name: 'Account screenshot 7' })
  ).toBeInTheDocument()
  expect(
    within(pages[2]).getByRole('button', { name: 'Account screenshot 19' })
  ).toBeInTheDocument()
})

it('compresses the full screenshot by default and publishes the first image through the existing storage API', async () => {
  vi.spyOn(api, 'get').mockRejectedValue({
    isAxiosError: true,
    response: { status: 404 },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockImplementation(async (url) =>
      url === '/api/site-docs-admin/images'
        ? success({ url: imageUrl, size: 4 })
        : success(document)
    )
  const bitmap = { width: 1440, height: 900, close: vi.fn() }
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:account-screenshot')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  const drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    (callback) => callback(new Blob(['webp'], { type: 'image/webp' }))
  )
  renderGallery(true)

  await userEvent.click(
    await screen.findByRole('button', { name: 'Add screenshot' })
  )
  const dialog = screen.getByRole('dialog', { name: 'Add screenshot' })
  const publish = within(dialog).getByRole('button', {
    name: 'Publish screenshot',
  })
  expect(publish).toBeDisabled()
  await userEvent.upload(
    within(dialog).getByLabelText('Account screenshots'),
    new File(['png'], 'screenshot.png', { type: 'image/png' })
  )
  const preview = within(dialog).getByRole('img', {
    name: 'Account screenshots',
  })
  Object.defineProperties(preview, {
    naturalWidth: { value: bitmap.width },
    naturalHeight: { value: bitmap.height },
  })
  fireEvent.load(preview)
  await userEvent.click(within(dialog).getByRole('button', { name: 'Apply' }))
  await waitFor(() => expect(publish).toBeEnabled())
  expect(drawImage).toHaveBeenCalledWith(
    bitmap,
    0,
    0,
    1440,
    900,
    0,
    0,
    1440,
    900
  )
  await userEvent.click(publish)

  expect(
    await screen.findByRole('img', { name: 'Account screenshot 1' })
  ).toHaveAttribute('src', imageUrl)
  expect(post).toHaveBeenNthCalledWith(1, '/api/site-docs-admin/images', {
    image: expect.stringMatching(/^data:image\/webp;base64,/),
  })
  expect(post).toHaveBeenNthCalledWith(2, '/api/site-docs-admin', {
    ...document,
    version: 0,
  })
})

it('unpublishes the gallery when an administrator removes its last image', async () => {
  vi.spyOn(api, 'get').mockResolvedValue(success(document))
  const put = vi.spyOn(api, 'put').mockResolvedValue(
    success({
      ...document,
      content: '# Guardian account screenshots',
      published: false,
      version: 2,
    })
  )
  renderGallery(true)

  await userEvent.click(
    await screen.findByRole('button', { name: 'Remove account screenshot 1' })
  )
  const dialog = screen.getByRole('alertdialog', { name: 'Remove screenshot?' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))

  expect(
    await screen.findByText('No account screenshots published yet')
  ).toBeVisible()
  expect(put).toHaveBeenCalledWith(adminGalleryPath, {
    ...document,
    content: '# Guardian account screenshots',
    published: false,
  })
})

it('renders admin screenshots as a compact single-row thumbnail strip with click preview and horizontal scroll controls', async () => {
  const urls = [...'abcdef'].map(
    (digit) => `/api/site-doc-images/${digit.repeat(64)}`
  )
  vi.spyOn(api, 'get').mockResolvedValue(
    success({
      ...document,
      content: urls.map((url) => `![Account screenshot](${url})`).join('\n'),
    })
  )
  renderGallery(true)

  const list = await screen.findByRole('list')
  expect(list).toHaveClass('flex', 'w-max', 'flex-nowrap')
  const viewport = list.closest<HTMLDivElement>(
    '[data-slot="scroll-area-viewport"]'
  )
  if (!viewport) throw new Error('Admin screenshot viewport is missing')

  const items = within(list).getAllByRole('listitem')
  expect(items).toHaveLength(6)
  for (const item of items) {
    expect(item).toHaveClass('w-28', 'sm:w-32', 'shrink-0', 'p-1.5')
  }

  const thumb = within(items[1]).getByRole('img', {
    name: 'Account screenshot 2',
  })
  expect(thumb).toHaveClass('aspect-video', 'object-cover')

  const scrollTo = vi.fn((options: ScrollToOptions) => {
    viewport.scrollLeft = options.left ?? 0
    fireEvent.scroll(viewport)
  })
  Object.defineProperties(viewport, {
    clientWidth: { value: 400 },
    scrollWidth: { value: 820 },
    scrollTo: { value: scrollTo },
  })
  fireEvent.scroll(viewport)

  const previous = await screen.findByRole('button', {
    name: 'Previous slide',
  })
  const next = screen.getByRole('button', { name: 'Next slide' })
  expect(previous).toBeDisabled()
  expect(next).toBeEnabled()
  expect(
    viewport.parentElement?.querySelector('[data-slot="scroll-area-scrollbar"]')
  ).toBeInTheDocument()

  await userEvent.click(next)
  expect(scrollTo).toHaveBeenLastCalledWith(
    expect.objectContaining({ left: 300 })
  )
  expect(previous).toBeEnabled()

  await userEvent.click(next)
  expect(scrollTo).toHaveBeenLastCalledWith(
    expect.objectContaining({ left: 600 })
  )
  expect(next).toBeDisabled()

  await userEvent.click(previous)
  expect(scrollTo).toHaveBeenLastCalledWith(
    expect.objectContaining({ left: 300 })
  )

  await userEvent.click(
    within(items[1]).getByRole('button', { name: 'Account screenshot 2' })
  )
  const preview = await screen.findByRole('dialog', { name: 'Image Preview' })
  expect(
    within(preview).getByRole('img', { name: 'Account screenshot 2' })
  ).toHaveAttribute('src', secondImageUrl)
})
