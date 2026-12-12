import { useMemo } from 'react'
import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query'
import { type ListPage, nextListOffset } from '@/lib/list-page'
import { scopedQueryKey, trackedQueryFn } from '@/lib/private-query'
import { useConnection } from '@/stores/connection'

export function useListPages<T>(options: {
  queryKey: QueryKey
  queryFn: (offset: number) => Promise<ListPage<T>>
  enabled?: boolean
  refetchInterval?: number | false
}) {
  const connectionId = useConnection((state) => state.connectionId)
  const query = useInfiniteQuery({
    queryKey: scopedQueryKey(options.queryKey, connectionId),
    enabled: connectionId !== null && (options.enabled ?? true),
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      trackedQueryFn(connectionId, async () => {
        const page = await options.queryFn(pageParam)
        if (pageParam !== (page.pagination?.offset ?? 0)) {
          throw new Error('The server returned an unexpected page offset')
        }
        return page
      })(),
    getNextPageParam: nextListOffset<T>,
    refetchInterval: options.refetchInterval,
  })
  const rows = useMemo(() => query.data?.pages.flatMap((page) => page.data) ?? [], [query.data])
  return { ...query, rows }
}
