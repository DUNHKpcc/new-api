import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  accountScreenshotsQuery,
  accountScreenshotUrls,
} from '../lib/account-screenshots'

const mosaicPageSize = 6
const thumbnailsPerPage = 12
const mosaicLayouts = [
  ['col-span-12 row-span-2'],
  ['col-span-7 row-span-2', 'col-span-5 row-span-2'],
  ['col-span-7 row-span-2', 'col-span-5', 'col-span-5'],
  ['col-span-5 row-span-2', 'col-span-7', 'col-span-4', 'col-span-3'],
  [
    'col-span-5 row-span-2',
    'col-span-4',
    'col-span-3',
    'col-span-4',
    'col-span-3',
  ],
  [
    'col-span-5 row-span-2',
    'col-span-4',
    'col-span-3',
    'col-span-3',
    'col-span-2',
    'col-span-2',
  ],
]

export function GuardianAccountScreenshotGallery() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const gallery = useQuery(accountScreenshotsQuery())
  const urls = accountScreenshotUrls(gallery.data)
  const thumbnailPageCount = Math.ceil(
    Math.max(0, urls.length - mosaicPageSize) / thumbnailsPerPage
  )
  const pages = [
    { offset: 0, screenshots: urls.slice(0, mosaicPageSize) },
    ...Array.from({ length: thumbnailPageCount }, (_, page) => {
      const offset = mosaicPageSize + page * thumbnailsPerPage
      return {
        offset,
        screenshots: urls.slice(offset, offset + thumbnailsPerPage),
      }
    }),
  ]
  const pageCount = pages.length
  const hasMore = pageCount > 1
  const viewportRef = useRef<HTMLDivElement>(null)
  const [scrollEdges, setScrollEdges] = useState({ start: true, end: false })

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport || pageCount < 2) return

    const syncEdges = () => {
      const start = viewport.scrollLeft <= 1
      const end =
        viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 1
      setScrollEdges((previous) =>
        previous.start === start && previous.end === end
          ? previous
          : { start, end }
      )
    }
    const observer = new ResizeObserver(syncEdges)
    observer.observe(viewport)
    viewport.addEventListener('scroll', syncEdges, { passive: true })
    syncEdges()
    return () => {
      observer.disconnect()
      viewport.removeEventListener('scroll', syncEdges)
    }
  }, [pageCount])

  if (gallery.isError && !gallery.data) {
    return (
      <ErrorState
        title={t('Failed to load account screenshots')}
        onRetry={() => void gallery.refetch()}
      />
    )
  }
  if (urls.length === 0) return null

  function scrollToAdjacentPage(direction: -1 | 1) {
    const viewport = viewportRef.current
    if (!viewport?.clientWidth) return
    const { scrollLeft, clientWidth } = viewport
    const page =
      direction === 1
        ? Math.floor((scrollLeft + 1) / clientWidth) + 1
        : Math.ceil((scrollLeft - 1) / clientWidth) - 1
    viewport.scrollTo({
      left: page * clientWidth,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    })
  }

  return (
    <section
      aria-labelledby='guardian-account-screenshots-title'
      className='g-rule relative mt-8 rounded-xl border bg-[var(--g-paper-raised)] p-5'
    >
      <h2
        id='guardian-account-screenshots-title'
        className='g-display text-2xl'
      >
        {t('Account screenshots')}
      </h2>
      <p className='mt-2 text-sm leading-relaxed text-[var(--g-ink-soft)]'>
        {t(
          'Only account status screenshots from customers who purchased a service and have a status on record are included, covering all Claude Suite and Overseas Mac services. Sensitive information has been redacted.'
        )}
      </p>
      <ScrollArea
        orientation='horizontal'
        viewportRef={viewportRef}
        className={cn('mt-3', hasMore && 'pb-11')}
        scrollbarClassName='bg-border/60 bottom-[11px]! right-auto! left-1/2! w-36 -translate-x-1/2 rounded-full border-0 p-0 [&_[data-slot=scroll-area-thumb]]:cursor-grab [&_[data-slot=scroll-area-thumb]]:bg-[var(--g-ink-soft)]/55 [&_[data-slot=scroll-area-thumb]]:hover:bg-[var(--g-accent)] [&_[data-slot=scroll-area-thumb]]:active:cursor-grabbing'
      >
        <div className='flex'>
          {pages.map(({ offset, screenshots }) => (
            <ul
              key={screenshots[0]}
              className='grid h-[clamp(9rem,24vw,17rem)] w-full shrink-0 grid-cols-12 grid-rows-2'
            >
              {screenshots.map((url, index) => {
                const label = t('Account screenshot {{number}}', {
                  number: formatNumber(offset + index + 1, locale),
                })
                return (
                  <li
                    key={url}
                    className={cn(
                      'min-w-0',
                      offset > 0
                        ? 'col-span-2'
                        : mosaicLayouts[screenshots.length - 1][index]
                    )}
                  >
                    <Dialog
                      title={t('Image Preview')}
                      contentClassName='sm:max-w-5xl'
                      trigger={
                        <Button
                          variant='ghost'
                          aria-label={label}
                          className='relative block size-full overflow-hidden rounded-none border-0 p-0 focus-visible:z-10 focus-visible:ring-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--g-accent)]'
                        >
                          <img
                            src={url}
                            alt=''
                            loading={
                              offset === 0 && index === 0 ? 'eager' : 'lazy'
                            }
                            draggable={false}
                            className='absolute inset-0 size-full object-cover'
                          />
                        </Button>
                      }
                    >
                      <img
                        src={url}
                        alt={label}
                        className='mx-auto block max-h-[75dvh] max-w-full object-contain'
                      />
                    </Dialog>
                  </li>
                )
              })}
            </ul>
          ))}
        </div>
      </ScrollArea>
      {hasMore && (
        <div className='pointer-events-none absolute bottom-5 left-1/2 flex w-56 -translate-x-1/2 justify-between [--g-button-hover:var(--g-paper-sunk)] [--g-button-ink:var(--g-ink-soft)] [--g-button:transparent]'>
          <Button
            variant='ghost'
            size='icon'
            className='pointer-events-auto'
            aria-label={t('Previous slide')}
            disabled={scrollEdges.start}
            onClick={() => scrollToAdjacentPage(-1)}
          >
            <ChevronLeft aria-hidden='true' />
          </Button>
          <Button
            variant='ghost'
            size='icon'
            className='pointer-events-auto'
            aria-label={t('Next slide')}
            disabled={scrollEdges.end}
            onClick={() => scrollToAdjacentPage(1)}
          >
            <ChevronRight aria-hidden='true' />
          </Button>
        </div>
      )}
    </section>
  )
}
