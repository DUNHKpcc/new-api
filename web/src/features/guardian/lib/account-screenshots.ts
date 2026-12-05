import { queryOptions } from '@tanstack/react-query'
import { isAxiosError } from 'axios'

import {
  getDocument,
  GUARDIAN_ACCOUNT_SCREENSHOTS_SLUG,
  saveDocument,
  type SiteDocument,
} from '@/features/site-docs/api'

const galleryDocumentTitle = 'Guardian account screenshots'
const galleryImage =
  /^!\[Account screenshot\]\((\/api\/site-doc-images\/[a-f0-9]{64})\)$/gm

export function accountScreenshotsQuery(admin = false) {
  return queryOptions({
    queryKey: ['guardian', 'account-screenshots', admin],
    queryFn: async () => {
      try {
        return await getDocument(GUARDIAN_ACCOUNT_SCREENSHOTS_SLUG, admin)
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) return null
        throw error
      }
    },
    meta: { errorToast: false },
  })
}

export function accountScreenshotUrls(document?: SiteDocument | null) {
  return [
    ...new Set(
      Array.from(
        (document?.content ?? '').matchAll(galleryImage),
        (match) => match[1]
      )
    ),
  ]
}

export function saveAccountScreenshots(
  document: SiteDocument | null,
  urls: string[]
) {
  return saveDocument(
    {
      slug: GUARDIAN_ACCOUNT_SCREENSHOTS_SLUG,
      title: galleryDocumentTitle,
      category: 'Guardian',
      content: [
        `# ${galleryDocumentTitle}`,
        ...urls.map((url) => `![Account screenshot](${url})`),
      ].join('\n\n'),
      published: urls.length > 0,
      sort_order: document?.sort_order ?? 0,
      version: document?.version ?? 0,
      updated_at: document?.updated_at ?? 0,
    },
    document === null
  )
}
