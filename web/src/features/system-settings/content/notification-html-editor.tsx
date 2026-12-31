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
import { Expand, ImagePlus, LayoutTemplate } from 'lucide-react'
import { useRef, useState } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { ImageCropInput } from '@/components/image-crop-input'
import {
  NotificationHTML,
  NotificationHTMLDialog,
} from '@/components/notifications/notification-content'
import { notificationHTMLByteLimit } from '@/components/notifications/notification-document'
import type { NotificationSite } from '@/components/notifications/notification-feed'
import { Button } from '@/components/ui/button'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { useDebounce } from '@/hooks/use-debounce'

import { notificationTemplate } from './notification-template'

export function NotificationHTMLEditor({ site }: { site: NotificationSite }) {
  const { t } = useTranslation()
  const { control, setValue } = useFormContext<{
    content: string
    title?: string
  }>()
  const editor = useRef<HTMLTextAreaElement>(null)
  const [inserting, setInserting] = useState(false)
  const [confirmTemplate, setConfirmTemplate] = useState(false)
  const [popup, setPopup] = useState(false)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const content = useDebounce(useWatch({ control, name: 'content' }), 180)
  const title = useWatch({ control, name: 'title' })

  const applyTemplate = () => {
    setValue('content', notificationTemplate(site, t), {
      shouldDirty: true,
      shouldValidate: true,
    })
    setDismissed(null)
    setConfirmTemplate(false)
  }
  const dismissInline = () => setDismissed(content)
  const dismissPopup = () => setPopup(false)

  const tooLarge =
    new TextEncoder().encode(content).length > notificationHTMLByteLimit
  let preview = (
    <p className='text-muted-foreground text-sm'>
      {t('Your notification will appear here.')}
    </p>
  )
  if (tooLarge) {
    preview = (
      <p className='text-destructive text-sm'>
        {t('HTML must not exceed 1 MiB.')}
      </p>
    )
  } else if (dismissed === content && content.trim()) {
    preview = (
      <Button
        type='button'
        variant='outline'
        onClick={() => setDismissed(null)}
      >
        {t('Show preview')}
      </Button>
    )
  } else if (content.trim()) {
    preview = (
      <NotificationHTML
        content={content}
        title={title}
        actions={{ close: dismissInline, read: dismissInline }}
      />
    )
  }

  return (
    <div className='col-span-full grid min-w-0 items-start gap-5 lg:grid-cols-2'>
      <FormField
        control={control}
        name='content'
        render={({ field }) => (
          <FormItem className='min-w-0'>
            <div className='flex min-h-8 flex-wrap items-center gap-2'>
              <FormLabel className='me-auto'>{t('Custom HTML')}</FormLabel>
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() =>
                  field.value.trim()
                    ? setConfirmTemplate(true)
                    : applyTemplate()
                }
              >
                <LayoutTemplate />
                {t('Use template')}
              </Button>
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() => setInserting(true)}
              >
                <ImagePlus />
                {t('Insert image')}
              </Button>
            </div>
            <FormControl>
              <Textarea
                {...field}
                ref={(element) => {
                  editor.current = element
                  field.ref(element)
                }}
                className='[field-sizing:fixed] h-[clamp(14rem,40dvh,26rem)] resize-y font-mono text-sm leading-relaxed'
                spellCheck={false}
                autoCapitalize='off'
                dir='ltr'
                placeholder={t('Paste an HTML document or fragment here.')}
              />
            </FormControl>
            <FormDescription>
              {t(
                'Supports images, CSS and fonts. Up to 1 MiB per notice, including embedded files. No scripts or forms.'
              )}
            </FormDescription>
            <FormMessage />
            <ConfirmDialog
              open={confirmTemplate}
              onOpenChange={setConfirmTemplate}
              title={t('Replace the current HTML?')}
              desc={t(
                'The template will replace the draft in this editor. Published notifications will stay unchanged until you save settings.'
              )}
              confirmText={t('Use template')}
              handleConfirm={applyTemplate}
            />
            <Dialog
              open={inserting}
              onOpenChange={setInserting}
              title={t('Insert image')}
              contentClassName='sm:max-w-md'
            >
              <ImageCropInput
                compressionProfile='document'
                label={t('Choose an image to insert')}
                onChange={(src) => {
                  const element = editor.current
                  if (!element) return
                  element.setRangeText(
                    `<img src="${src}" alt="" />`,
                    element.selectionStart,
                    element.selectionEnd,
                    'end'
                  )
                  field.onChange(element.value)
                  setInserting(false)
                  element.focus()
                }}
              />
            </Dialog>
          </FormItem>
        )}
      />
      <div className='min-w-0 space-y-2'>
        <div className='flex min-h-8 items-center justify-between gap-2'>
          <h3 className='text-sm font-medium'>{t('Live preview')}</h3>
          <Button
            type='button'
            size='sm'
            variant='ghost'
            disabled={tooLarge || !content.trim()}
            onClick={() => setPopup(true)}
          >
            <Expand />
            {t('Preview popup')}
          </Button>
        </div>
        <div className='no-scrollbar max-h-[clamp(16rem,48dvh,31rem)] overflow-auto rounded-xl'>
          {preview}
        </div>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Keep data-notification-action on the template buttons. Missing actions appear below the HTML.'
          )}
        </p>
        {popup && (
          <NotificationHTMLDialog
            title={title}
            content={content}
            actions={{ close: dismissPopup, read: dismissPopup }}
          />
        )}
      </div>
    </div>
  )
}
