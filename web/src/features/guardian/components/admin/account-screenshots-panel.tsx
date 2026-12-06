import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { ImageCropInput } from '@/components/image-crop-input'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { TitledCard } from '@/components/ui/titled-card'
import { uploadDocumentImage } from '@/features/site-docs/api'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import {
  accountScreenshotsQuery,
  accountScreenshotUrls,
  saveAccountScreenshots,
} from '../../lib/account-screenshots'

type GalleryChange = { upload: string } | { remove: string }

export function GuardianAccountScreenshotsPanel() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const adminQuery = accountScreenshotsQuery(true)
  const gallery = useQuery(adminQuery)
  const urls = accountScreenshotUrls(gallery.data)
  const [adding, setAdding] = useState(false)
  const [image, setImage] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [scrollEdges, setScrollEdges] = useState({ start: true, end: true })
  const hasOverflow = !scrollEdges.start || !scrollEdges.end

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport || urls.length === 0) {
      setScrollEdges((previous) =>
        previous.start && previous.end ? previous : { start: true, end: true }
      )
      return
    }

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
    if (listRef.current) observer.observe(listRef.current)
    viewport.addEventListener('scroll', syncEdges, { passive: true })
    syncEdges()
    return () => {
      observer.disconnect()
      viewport.removeEventListener('scroll', syncEdges)
    }
  }, [urls.length])

  function scrollRow(direction: -1 | 1) {
    const viewport = viewportRef.current
    if (!viewport?.clientWidth) return
    const step = Math.max(138, Math.floor(viewport.clientWidth * 0.75))
    viewport.scrollTo({
      left: Math.max(0, viewport.scrollLeft + direction * step),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    })
  }
  const change = useMutation({
    mutationFn: async (action: GalleryChange) => {
      const document = await queryClient.fetchQuery(adminQuery)
      const currentUrls = accountScreenshotUrls(document)
      if ('remove' in action) {
        return saveAccountScreenshots(
          document,
          currentUrls.filter((url) => url !== action.remove)
        )
      }
      const { url } = await uploadDocumentImage(action.upload)
      if (document && currentUrls.includes(url)) return document
      return saveAccountScreenshots(document, [url, ...currentUrls])
    },
    onSuccess: (document, action) => {
      queryClient.setQueryData(adminQuery.queryKey, document)
      queryClient.setQueryData(
        accountScreenshotsQuery().queryKey,
        document.published ? document : null
      )
      if ('upload' in action) {
        setImage('')
        setAdding(false)
      } else {
        setRemoving(null)
      }
      toast.success(t('Account screenshot gallery updated'))
    },
    onError: (error) =>
      handleServerError(error, t('Failed to update account screenshots')),
  })

  return (
    <TitledCard title={t('Account screenshots')} disableHoverEffect>
      {gallery.isPending && <LoadingState />}
      {gallery.isError && gallery.data === undefined && (
        <ErrorState
          title={t('Failed to load account screenshots')}
          onRetry={() => void gallery.refetch()}
        />
      )}
      {gallery.data !== undefined && (
        <div className='space-y-4'>
          <div className='flex items-center justify-between gap-2'>
            <Button onClick={() => setAdding(true)}>
              {t('Add screenshot')}
            </Button>
            {hasOverflow && (
              <div className='flex items-center gap-1'>
                <Button
                  variant='outline'
                  size='icon-sm'
                  aria-label={t('Previous slide')}
                  disabled={scrollEdges.start}
                  onClick={() => scrollRow(-1)}
                >
                  <ChevronLeft aria-hidden='true' />
                </Button>
                <Button
                  variant='outline'
                  size='icon-sm'
                  aria-label={t('Next slide')}
                  disabled={scrollEdges.end}
                  onClick={() => scrollRow(1)}
                >
                  <ChevronRight aria-hidden='true' />
                </Button>
              </div>
            )}
          </div>
          {urls.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {t('No account screenshots published yet')}
            </p>
          ) : (
            <ScrollArea
              orientation='horizontal'
              viewportRef={viewportRef}
              scrollbarKeepMounted={hasOverflow}
              scrollbarClassName='bg-muted/80 rounded-full [&_[data-slot=scroll-area-thumb]]:cursor-grab [&_[data-slot=scroll-area-thumb]]:bg-foreground/30 [&_[data-slot=scroll-area-thumb]]:hover:bg-foreground/50 [&_[data-slot=scroll-area-thumb]]:active:cursor-grabbing'
              className='w-full'
            >
              <ul ref={listRef} className='flex w-max flex-nowrap gap-2.5 pb-4'>
                {urls.map((url, index) => {
                  const label = t('Account screenshot {{number}}', {
                    number: formatNumber(index + 1, locale),
                  })
                  return (
                    <li
                      key={url}
                      className='bg-muted/40 w-28 shrink-0 rounded-md border p-1.5 sm:w-32'
                    >
                      <Dialog
                        title={t('Image Preview')}
                        contentClassName='sm:max-w-5xl'
                        trigger={
                          <Button
                            variant='ghost'
                            className='focus-visible:outline-ring relative block h-auto w-full overflow-hidden rounded-sm border-0 p-0 focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-1'
                          >
                            <img
                              src={url}
                              alt={label}
                              loading='lazy'
                              className='aspect-video w-full object-cover'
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
                      <Button
                        variant='ghost'
                        size='xs'
                        className='mt-1 w-full'
                        aria-label={t('Remove account screenshot {{number}}', {
                          number: formatNumber(index + 1, locale),
                        })}
                        onClick={() => setRemoving(url)}
                      >
                        {t('Remove')}
                      </Button>
                    </li>
                  )
                })}
              </ul>
            </ScrollArea>
          )}
        </div>
      )}
      {adding && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !change.isPending) {
              setImage('')
              setAdding(false)
            }
          }}
          title={t('Add screenshot')}
          description={t(
            'Screenshots are public. Hide personal information before uploading.'
          )}
          footer={
            <>
              {image && (
                <Button
                  variant='outline'
                  disabled={change.isPending}
                  onClick={() => setImage('')}
                >
                  {t('Change image')}
                </Button>
              )}
              <Button
                disabled={!image || change.isPending}
                onClick={() => change.mutate({ upload: image })}
              >
                {change.isPending ? t('Saving...') : t('Publish screenshot')}
              </Button>
            </>
          }
        >
          <ImageCropInput
            label={t('Account screenshots')}
            value={image}
            compressionProfile='document'
            disabled={Boolean(image) || change.isPending}
            onChange={setImage}
          />
        </Dialog>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open && !change.isPending) setRemoving(null)
        }}
        title={t('Remove screenshot?')}
        desc={t(
          'The screenshot will leave the gallery. Its existing link will still work.'
        )}
        confirmText={t('Remove')}
        destructive
        isLoading={change.isPending}
        handleConfirm={() => {
          if (removing) change.mutate({ remove: removing })
        }}
      />
    </TitledCard>
  )
}
