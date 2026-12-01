import type { UseQueryResult } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { type ReactNode, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Input } from '@/components/ui/input'
import type { MarkdownLinkResolver } from '@/components/ui/markdown'
import { cn } from '@/lib/utils'

import { DocumentBody, type ReaderDocument } from './document-body'

export function DocumentReader(props: {
  catalog: UseQueryResult<Array<ReaderDocument & { category: string }>>
  article: UseQueryResult<ReaderDocument>
  slug: string
  defaultSlug?: string
  route: '/docs' | '/guardian/tutorial'
  className?: string
  navigationClassName?: string
  sourceLink?: ReactNode
  resolveLink?: MarkdownLinkResolver
  imageBaseUrl?: string
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const slug = props.slug
  const groups = useMemo(() => {
    const result = new Map<string, NonNullable<typeof props.catalog.data>>()
    const keyword = search.trim().toLocaleLowerCase()
    for (const doc of props.catalog.data ?? []) {
      if (
        keyword &&
        !`${doc.title} ${doc.category}`.toLocaleLowerCase().includes(keyword)
      ) {
        continue
      }
      const group = result.get(doc.category) ?? []
      group.push(doc)
      result.set(doc.category, group)
    }
    return [...result]
  }, [props.catalog.data, search])

  return (
    <div
      className={cn(
        'container mx-auto px-4 pb-4 lg:overflow-hidden',
        props.className ?? 'pt-20 lg:h-svh'
      )}
    >
      {props.catalog.isPending && <LoadingState />}
      {props.catalog.isError && (
        <ErrorState
          onRetry={() => void props.catalog.refetch()}
          action={props.sourceLink}
        />
      )}
      {props.catalog.isSuccess && (
        <div className='grid min-w-0 gap-6 lg:h-full lg:min-h-0 lg:grid-cols-[200px_minmax(0,1fr)_160px] xl:grid-cols-[240px_minmax(0,1fr)_190px] xl:gap-10'>
          <aside className='min-w-0 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain'>
            {props.sourceLink && <div className='mb-3'>{props.sourceLink}</div>}
            <Input
              aria-label={t('Search documents')}
              placeholder={t('Search documents')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <nav
              aria-label={t('Docs')}
              className={cn('mt-5 space-y-5', props.navigationClassName)}
            >
              {groups.map(([category, docs]) => (
                <div key={category}>
                  {category && (
                    <h2 className='text-muted-foreground mb-2 text-xs font-semibold'>
                      {category}
                    </h2>
                  )}
                  <ul className='space-y-1'>
                    {docs.map((doc) => (
                      <li key={doc.slug}>
                        <Link
                          to={props.route}
                          search={{
                            article:
                              doc.slug === props.defaultSlug
                                ? undefined
                                : doc.slug,
                          }}
                          resetScroll
                          aria-current={slug === doc.slug ? 'page' : undefined}
                          className={cn(
                            'block rounded-md px-3 py-2 text-sm leading-6 hover:bg-muted',
                            slug === doc.slug &&
                              'bg-primary/10 text-primary font-medium'
                          )}
                        >
                          {doc.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {groups.length === 0 && (
                <p className='text-muted-foreground text-sm'>
                  {t('No documents found')}
                </p>
              )}
            </nav>
          </aside>
          {!slug && <p>{t('No documents found')}</p>}
          {slug && props.article.isPending && <LoadingState />}
          {slug && props.article.isError && (
            <ErrorState
              onRetry={() => void props.article.refetch()}
              action={props.sourceLink}
            />
          )}
          {slug && props.article.isSuccess && (
            <DocumentBody
              key={slug}
              document={props.article.data}
              resolveLink={props.resolveLink}
              imageBaseUrl={props.imageBaseUrl}
            />
          )}
        </div>
      )}
    </div>
  )
}
