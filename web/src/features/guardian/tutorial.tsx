import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight } from 'lucide-react'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { buttonVariants } from '@/components/ui/button'
import { DocumentReader } from '@/features/site-docs/document-reader'

import { GuardianShell } from './components/guardian-shell'
import {
  fetchWikiPage,
  resolveWikiLink,
  WIKI_HOME,
  wikiCatalog,
  wikiMarkdownUrl,
  wikiPageUrl,
} from './wiki'

function wikiPageQuery(slug: string) {
  return {
    queryKey: ['guardian', 'wiki', slug],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchWikiPage(slug, signal),
    staleTime: 5 * 60_000,
    retry: false,
    meta: { errorToast: false },
  }
}

function selectCatalog(page: Awaited<ReturnType<typeof fetchWikiPage>>) {
  return [
    { slug: WIKI_HOME, title: page.title, category: '' },
    ...wikiCatalog(page.content),
  ]
}

export function GuardianTutorial(props: { article?: string }) {
  const { t } = useTranslation()
  const slug = props.article ?? WIKI_HOME
  const catalog = useQuery({
    ...wikiPageQuery(WIKI_HOME),
    select: selectCatalog,
  })
  const article = useQuery(wikiPageQuery(slug))
  const resolveLink = useCallback(
    (href: string) => resolveWikiLink(href, slug),
    [slug]
  )

  return (
    <GuardianShell>
      <DocumentReader
        catalog={catalog}
        article={article}
        defaultSlug={WIKI_HOME}
        slug={slug}
        route='/guardian/tutorial'
        className='pt-5 lg:h-[calc(100svh-4rem)]'
        navigationClassName='max-h-48 overflow-y-auto overscroll-contain lg:max-h-none lg:overflow-visible'
        sourceLink={
          <a
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
            href={wikiPageUrl(slug)}
            target='_blank'
            rel='noopener noreferrer'
          >
            {t('GitHub Wiki')}
            <ArrowUpRight aria-hidden='true' />
          </a>
        }
        resolveLink={resolveLink}
        imageBaseUrl={wikiMarkdownUrl(slug)}
      />
    </GuardianShell>
  )
}
