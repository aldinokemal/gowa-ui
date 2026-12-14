import type { Query, QueryClient, QueryFunctionContext, QueryKey } from '@tanstack/react-query'
import {
  getBlast,
  listBlasts,
  listRecipients,
  type Blast,
  type BlastScope,
  type Recipient,
} from '@/api/blast'
import type { ApiError, Pagination, RegistryDevice } from '@/api/types'
import { toApiError } from '@/lib/api-error'

// Login can change the account without changing the alias. Purge can reuse both.
export function blastScope(connectionId: string, slot: RegistryDevice) {
  return {
    connectionId,
    device: slot.id,
    createdAt: slot.created_at,
    account: slot.jid || slot.phone_number,
    senderRef: slot.sender_ref,
  }
}

export interface BlastPageData {
  blasts: Blast[]
  recipients: Recipient[]
  pagination?: Pagination
  error?: ApiError
}

// A confirmed deletion applies to every cached filter and offset, including requests
// still in flight. The read that saw the 404 will return the empty page itself.
export function forgetMissingBlast(
  client: QueryClient,
  scope: BlastScope,
  id: string | undefined,
  error: ApiError,
  current?: QueryKey,
): BlastPageData {
  const missingDevice = error.code === 'DEVICE_NOT_FOUND'
  const filter = {
    queryKey: missingDevice
      ? ['blasts', { connectionId: scope.connectionId, device: scope.device }]
      : ['blasts', scope, id],
    predicate: (query: Query) => query.queryKey !== current,
  }
  const empty = { blasts: [], recipients: [], error }
  client.removeQueries({ ...filter, type: 'inactive' })
  // An action or late response can also invalidate the page currently on screen.
  void client.cancelQueries(filter)
  client.setQueriesData(filter, empty)
  if (missingDevice) void client.invalidateQueries({ queryKey: ['devices'] })
  return empty
}

export async function readBlastPage(
  scope: BlastScope,
  id: string | undefined,
  status: string,
  offset: number,
  ctx: QueryFunctionContext,
): Promise<BlastPageData> {
  const { client, queryKey } = ctx
  let blast: Blast | undefined
  try {
    if (!id) {
      const page = await listBlasts(scope, status, offset)
      return { blasts: page.data, recipients: [], pagination: page.pagination }
    }
    // Read rows after the summary so the final poll reflects any finishing send.
    blast = await getBlast(scope, id)
    const page = await listRecipients(scope, id, status, offset)
    return { blasts: [blast], recipients: page.data, pagination: page.pagination }
  } catch (err) {
    const error = toApiError(err)
    if (error.status === 404) {
      // A cancelled poll cannot publish its empty result. Clear its replacement too,
      // even when both requests share a query key.
      return forgetMissingBlast(client, scope, id, error, ctx.signal.aborted ? undefined : queryKey)
    }
    if (!blast) throw err
    const previous = client.getQueryData<BlastPageData>(queryKey)
    return {
      blasts: [blast],
      recipients: previous?.recipients ?? [],
      pagination: previous?.pagination,
      error,
    }
  }
}
