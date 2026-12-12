import type { Pagination } from '@/api/types'

export interface ListPage<T> {
  data: T[]
  pagination?: Pagination
}

// v9 can encode an empty, unpaged collection as null.
export function listPage<T>(data: T[] | null, pagination?: Pagination): ListPage<T> {
  if (pagination === undefined && data === null) return { data: [] }
  if (!Array.isArray(data)) throw new Error('Invalid list response')
  if (pagination === undefined) return { data }
  if (
    !pagination ||
    !Number.isSafeInteger(pagination.limit) ||
    pagination.limit < 0 ||
    !Number.isSafeInteger(pagination.offset) ||
    pagination.offset < 0 ||
    !Number.isSafeInteger(pagination.total) ||
    pagination.total < 0 ||
    // limit 0: the server returned the whole list without a page size.
    (pagination.limit > 0 && data.length > pagination.limit) ||
    (data.length === 0 && pagination.offset < pagination.total)
  )
    throw new Error('Invalid pagination in list response')
  return { data, pagination }
}

export function nextListOffset<T>(page: ListPage<T>): number | undefined {
  if (!page.pagination || page.data.length === 0) return undefined
  const next = page.pagination.offset + page.data.length
  return next < page.pagination.total ? next : undefined
}
