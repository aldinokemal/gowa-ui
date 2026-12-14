import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  Pause,
  Play,
  Plus,
  RefreshCw,
  XCircle,
} from 'lucide-react'
import {
  blastStatuses,
  PAGE_SIZE,
  recipientStatuses,
  type Blast,
  type BlastAction,
  type BlastScope,
  type Recipient,
} from '@/api/blast'
import { EmptyState } from '@/components/shared/empty-state'
import { PageHeader } from '@/components/shared/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { CreateBlast } from '@/features/blast/create'
import { pollInterval } from '@/features/blast/draft'
import {
  blastScope,
  forgetMissingBlast,
  readBlastPage,
  runBlastAction,
  type BlastPageData,
} from '@/features/blast/monitor'
import { useAppInfo } from '@/hooks/use-app-info'
import { DeviceGuard, useSelectedDevice } from '@/hooks/use-device-guard'
import { useDevices } from '@/hooks/use-devices'
import { toApiError } from '@/lib/api-error'
import { formatDate } from '@/lib/format'
import { scopedQueryKey, trackedQueryFn } from '@/lib/private-query'
import { useConnection } from '@/stores/connection'

function Summary({
  blast,
  busy,
  act,
  details,
}: {
  blast: Blast
  busy: boolean
  act: (action: BlastAction) => void
  details?: () => void
}) {
  const canPause = blast.status === 'running' || blast.status === 'queued'
  const canResume = blast.status === 'paused'
  const done = blast.total - blast.pending - blast.sending
  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-base font-semibold wrap-anywhere">{blast.name}</h2>
              <Badge variant={canPause ? 'default' : 'secondary'}>{blast.status}</Badge>
            </div>
            <p className="text-muted-foreground text-xs">
              <span className="capitalize">{blast.message_type}</span> · {blast.interval_seconds}s
              interval · Start {formatDate(blast.scheduled_at)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canPause && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => act('pause')}>
                <Pause />
                Pause
              </Button>
            )}
            {canResume && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => act('resume')}>
                <Play />
                Resume
              </Button>
            )}
            {(canPause || canResume) && (
              <Button size="sm" variant="destructive" disabled={busy} onClick={() => act('cancel')}>
                <XCircle />
                Cancel
              </Button>
            )}
            {details && (
              <Button size="sm" variant="outline" onClick={details}>
                Details
                <ChevronRight />
              </Button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <progress
            className="accent-primary h-2 min-w-0 flex-1"
            aria-label="Processed recipients"
            max={blast.total}
            value={done}
          />
          <span className="text-xs font-medium tabular-nums">
            {done} / {blast.total} processed
          </span>
        </div>
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {recipientStatuses.map((status) => (
            <div key={status} className="flex gap-1.5">
              <dt className="text-muted-foreground capitalize">{status}</dt>
              <dd
                className={
                  (status === 'failed' || status === 'unknown') && blast[status] > 0
                    ? 'text-destructive font-semibold'
                    : 'font-semibold'
                }
              >
                {blast[status]}
              </dd>
            </div>
          ))}
        </dl>
        {blast.last_error && <p className="text-destructive wrap-anywhere">{blast.last_error}</p>}
        {canResume && (
          <p className="text-muted-foreground text-xs">
            A paused blast holds up later blasts on this device until resumed or cancelled.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function Recipients({ rows }: { rows: Recipient[] }) {
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Row</TableHead>
            <TableHead>Phone</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Message</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.row}>
              <TableCell>{row.row}</TableCell>
              <TableCell className="font-mono text-xs">{row.phone}</TableCell>
              <TableCell>
                <Badge
                  variant={
                    row.status === 'failed' || row.status === 'unknown'
                      ? 'destructive'
                      : 'secondary'
                  }
                >
                  {row.status}
                </Badge>
                {row.sent_at && (
                  <p className="text-muted-foreground mt-1 text-xs">{formatDate(row.sent_at)}</p>
                )}
                {row.message_id && (
                  <p className="text-muted-foreground mt-1 max-w-44 font-mono text-xs wrap-anywhere whitespace-normal">
                    {row.message_id}
                  </p>
                )}
              </TableCell>
              <TableCell className="min-w-52 wrap-anywhere whitespace-pre-wrap">
                {row.message}
                {row.last_error && <p className="text-destructive">{row.last_error}</p>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function Manager({ scope }: { scope: BlastScope }) {
  const client = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [id, setId] = useState<string>()
  const [status, setStatus] = useState('all')
  const [offset, setOffset] = useState(0)
  const [lastOffset, setLastOffset] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const prefix = ['blasts', scope]
  const query = useQuery<BlastPageData>({
    queryKey: scopedQueryKey([...prefix, id, status, offset], scope.connectionId),
    enabled: !creating,
    queryFn: (ctx) =>
      trackedQueryFn(scope.connectionId, () => readBlastPage(scope, id, status, offset, ctx))(),
    refetchInterval: ({ state }) =>
      pollInterval(
        state.data?.blasts ?? [],
        id,
        status,
        state.error ? toApiError(state.error).status : state.data?.error?.status,
      ),
  })
  const data = query.data
  const error = query.error ? toApiError(query.error) : data?.error
  // Return to the previously loaded page if a page change fails.
  useEffect(() => {
    if (offset === lastOffset || query.isFetching) return
    if (error && error.status !== 404) {
      setActionError(error.message)
      setOffset(lastOffset)
    } else if (data && !error) setLastOffset(offset)
  }, [data, error, offset, lastOffset, query.isFetching])
  const changePage = (next: number) => {
    setActionError('')
    setOffset(next)
  }
  const open = (next?: string) => {
    setCreating(false)
    setId(next)
    setStatus('all')
    setOffset(0)
    setLastOffset(0)
    setActionError('')
  }
  const run = async (blast: Blast, action: BlastAction) => {
    if (
      action === 'cancel' &&
      !window.confirm(
        'Cancel “' +
          blast.name +
          '”? Pending sends will be cancelled. An in-flight message can still finish.',
      )
    )
      return
    setBusy(true)
    setActionError('')
    try {
      await runBlastAction(client, scope, blast.id, action)
    } catch (err) {
      const error = toApiError(err)
      if (error.status === 404) forgetMissingBlast(client, scope, blast.id, error)
      else void client.invalidateQueries({ queryKey: prefix })
      setActionError(error.message)
    } finally {
      setBusy(false)
    }
  }
  if (creating)
    return (
      <CreateBlast
        scope={scope}
        close={() => setCreating(false)}
        created={(next) => {
          void client.invalidateQueries({ queryKey: prefix })
          open(next)
        }}
      />
    )
  const total = data?.pagination?.total ?? 0
  const count = (id ? data?.recipients.length : data?.blasts.length) ?? 0
  const summary = data?.blasts.map((blast) => (
    <Summary
      key={blast.id}
      blast={blast}
      busy={busy}
      act={(action) => void run(blast, action)}
      details={id ? undefined : () => open(blast.id)}
    />
  ))
  return (
    <>
      <PageHeader
        title={id ? 'Blast details' : 'Blast'}
        description={
          id
            ? 'Sent means WhatsApp acknowledged the message. Unknown outcomes are never retried automatically.'
            : 'Personalized messages for a CSV list of recipients.'
        }
        actions={
          id ? (
            <Button variant="outline" onClick={() => open()}>
              <ArrowLeft />
              All blasts
            </Button>
          ) : (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              Create Blast
            </Button>
          )
        }
      />
      {id && summary}
      {id && <h2 className="font-heading text-lg font-semibold">Recipients</h2>}
      <div className="flex items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          aria-label="Filter by status"
          variant="outline"
          size="sm"
          className="flex-wrap"
          value={status}
          onValueChange={(value) => {
            if (value) {
              setStatus(value)
              setOffset(0)
              setLastOffset(0)
              setActionError('')
            }
          }}
        >
          {['all', ...(id ? recipientStatuses : blastStatuses)].map((value) => (
            <ToggleGroupItem key={value} value={value} className="capitalize">
              {value}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Refresh"
          disabled={query.isFetching}
          onClick={() => {
            setActionError('')
            void query.refetch()
          }}
        >
          <RefreshCw className={query.isFetching ? 'animate-spin' : ''} />
        </Button>
      </div>
      {(actionError || error) && (
        <p role="alert" className="text-destructive text-sm wrap-anywhere">
          {actionError || error?.message}
        </p>
      )}
      {query.isLoading && <Skeleton className="h-32" />}
      {data && !error && !count && (
        <EmptyState
          icon={Megaphone}
          title={id ? 'No recipients' : 'No blasts'}
          hint={
            status !== 'all' || offset > 0
              ? 'No matching results on this page.'
              : 'Choose Create Blast to get started.'
          }
        />
      )}
      {id ? data && count > 0 && <Recipients rows={data.recipients} /> : summary}
      {error?.status !== 404 && (offset > 0 || total > PAGE_SIZE) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-sm">
            {count ? offset + 1 + '–' + (offset + count) : 0} of {total}
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!offset || query.isLoading}
              onClick={() => changePage(offset - PAGE_SIZE)}
            >
              <ChevronLeft />
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => changePage(offset + PAGE_SIZE)}
            >
              Next
              <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </>
  )
}

export default function BlastPage() {
  const { data: info, isLoading } = useAppInfo()
  const device = useSelectedDevice()
  const devices = useDevices()
  const connectionId = useConnection((state) => state.connectionId)
  if (isLoading) return <Skeleton className="h-32" />
  if (!connectionId || info?.blast_sends !== true)
    return <EmptyState icon={Megaphone} title="Blast is unavailable on this server" />
  const slot = devices.rows.find((row) => row.id === device)
  if (device && !slot && devices.isFetching) return <Skeleton className="h-32" />
  if (!slot) return <DeviceGuard />
  const scope = blastScope(connectionId, slot)
  return <Manager key={JSON.stringify(scope)} scope={scope} />
}
