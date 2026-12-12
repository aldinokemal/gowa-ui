import { Button } from '@/components/ui/button'
import { toApiError } from '@/lib/api-error'

interface ListMoreProps {
  query: {
    hasNextPage: boolean
    isFetching: boolean
    isFetchingNextPage: boolean
    isFetchNextPageError: boolean
    error: unknown
    fetchNextPage: () => Promise<unknown>
  }
  label?: string
}

export function ListMore({ query, label = 'Load more' }: ListMoreProps) {
  if (!query.hasNextPage) return null
  return (
    <div className="flex flex-col items-center gap-2">
      {query.isFetchNextPageError && (
        <p role="alert" className="text-destructive text-sm">
          {toApiError(query.error).message}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={query.isFetching}
        onClick={() => void query.fetchNextPage()}
      >
        {query.isFetchingNextPage
          ? 'Loading…'
          : query.isFetchNextPageError
            ? 'Retry loading more'
            : label}
      </Button>
    </div>
  )
}
