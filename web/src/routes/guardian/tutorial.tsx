import { createFileRoute } from '@tanstack/react-router'

import { GuardianTutorial } from '@/features/guardian/tutorial'
import { wikiSlug } from '@/features/guardian/wiki'

export const Route = createFileRoute('/guardian/tutorial')({
  validateSearch: (search: Record<string, unknown>): { article?: string } => ({
    article: wikiSlug(search.article),
  }),
  component: TutorialPage,
})

function TutorialPage() {
  const search = Route.useSearch()
  return <GuardianTutorial article={search.article} />
}
