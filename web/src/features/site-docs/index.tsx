import { useQuery } from '@tanstack/react-query'

import { PublicLayout } from '@/components/layout'

import { getDocument, listDocuments } from './api'
import { DocumentReader } from './document-reader'

export function SiteDocs(props: { article?: string }) {
  const catalog = useQuery({
    queryKey: ['site-docs', 'catalog'],
    queryFn: () => listDocuments(),
    staleTime: 60_000,
  })
  const slug = props.article || catalog.data?.[0]?.slug || ''
  const article = useQuery({
    queryKey: ['site-docs', 'article', slug],
    queryFn: () => getDocument(slug),
    enabled: Boolean(slug),
    staleTime: 60_000,
  })
  return (
    <PublicLayout showMainContainer={false}>
      <DocumentReader
        catalog={catalog}
        article={article}
        slug={slug}
        route='/docs'
      />
    </PublicLayout>
  )
}
