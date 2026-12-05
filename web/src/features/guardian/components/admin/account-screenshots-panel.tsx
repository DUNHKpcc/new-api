import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { ImageCropInput } from '@/components/image-crop-input'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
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
          <Button onClick={() => setAdding(true)}>{t('Add screenshot')}</Button>
          {urls.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {t('No account screenshots published yet')}
            </p>
          ) : (
            <ul className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
              {urls.map((url, index) => {
                const label = t('Account screenshot {{number}}', {
                  number: formatNumber(index + 1, locale),
                })
                return (
                  <li key={url} className='bg-muted/40 rounded-md border p-2'>
                    <img
                      src={url}
                      alt={label}
                      loading='lazy'
                      className='aspect-video w-full object-contain'
                    />
                    <Button
                      variant='ghost'
                      size='sm'
                      className='mt-2'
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
