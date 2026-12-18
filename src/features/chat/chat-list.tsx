import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, Search } from 'lucide-react'
import { LabelBadges, LabelTools } from '@/features/chat/labels'
import { listChats, type ChatInfo, type ChatLabel } from '@/api/chat'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { chatListQueryKey } from '@/features/chat/device-scope'
import { chatDisplayName } from '@/features/chat/display-name'
import { formatDate, isZeroTime } from '@/lib/format'
import { connectionPlaceholder, trackedQueryFn } from '@/lib/private-query'
import { cn } from '@/lib/utils'
import { toApiError } from '@/lib/api-error'
import { useConnection } from '@/stores/connection'

const PAGE_SIZE = 25

export function ChatList({
  deviceId,
  selectedJid,
  labels,
  onSelect,
}: {
  deviceId: string
  labels?: ChatLabel[]
  selectedJid: string | null
  onSelect: (chat: ChatInfo) => void
}) {
  const connectionId = useConnection((state) => state.connectionId)
  const [search, setSearch] = useState('')
  const [hasMedia, setHasMedia] = useState(false)
  const [offset, setOffset] = useState(0)
  const [selectedLabel, setSelectedLabel] = useState('')
  const labelId = labels?.some((label) => label.id === selectedLabel) ? selectedLabel : undefined
  // A catalog refresh can remove the active filter without a user selection.
  if (selectedLabel && !labelId) {
    setSelectedLabel('')
    setOffset(0)
  }
  const filters = { search, hasMedia, offset, labelId }

  const query = useQuery({
    queryKey: chatListQueryKey(deviceId, filters, connectionId),
    queryFn: trackedQueryFn(connectionId, () =>
      listChats(
        {
          search: search || undefined,
          label_id: labelId,
          has_media: hasMedia || undefined,
          limit: PAGE_SIZE,
          offset,
        },
        deviceId,
      ),
    ),
    enabled: connectionId !== null,
    placeholderData: connectionPlaceholder<Awaited<ReturnType<typeof listChats>>>(connectionId),
  })

  const chats = query.data?.data ?? []
  const total = query.data?.pagination.total ?? 0

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search className="text-muted-foreground absolute top-2.5 left-2 size-4" />
          <Input
            className="pl-8"
            placeholder="Search chats"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setOffset(0)
            }}
          />
        </div>
        {labels && (
          <LabelTools
            labels={labels}
            deviceId={deviceId}
            value={labelId ?? ''}
            onChange={(id) => {
              setSelectedLabel(id)
              setOffset(0)
            }}
          />
        )}
        <label className="text-muted-foreground flex items-center gap-2 text-sm">
          <Switch
            checked={hasMedia}
            onCheckedChange={(value) => {
              setHasMedia(value)
              setOffset(0)
            }}
          />
          With media only
        </label>
      </div>

      <ScrollArea className="min-h-0 flex-1 rounded-md border">
        {query.isError && (
          <p role="alert" className="text-destructive p-4 text-sm">
            {toApiError(query.error).message}
          </p>
        )}
        {query.isLoading ? (
          <div className="flex justify-center p-6">
            <Loader2 className="text-muted-foreground size-5 animate-spin" />
          </div>
        ) : query.isError && !query.data ? null : chats.length === 0 ? (
          <p className="text-muted-foreground p-6 text-center text-sm">No chats found</p>
        ) : (
          <ul className="divide-y">
            {chats.map((chat) => (
              <li key={chat.jid}>
                <button
                  type="button"
                  onClick={() => onSelect(chat)}
                  className={cn(
                    'hover:bg-muted/50 flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                    selectedJid === chat.jid && 'bg-accent/60',
                  )}
                >
                  <span className="bg-accent font-heading text-accent-foreground flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
                    {chatDisplayName(chat).slice(0, 1).toUpperCase()}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="w-full truncate text-sm font-medium">
                      {chatDisplayName(chat)}
                    </span>
                    <span className="text-muted-foreground w-full truncate text-xs">
                      {isZeroTime(chat.last_message_time)
                        ? chat.jid
                        : formatDate(chat.last_message_time)}
                    </span>
                    {labels && <LabelBadges labels={labels} chat={chat} />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>

      <div className="text-muted-foreground flex items-center justify-between text-xs">
        <span>{total} chats</span>
        <div className="flex gap-1">
          <Button
            variant="outline"
            size="sm"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            Prev
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={query.isPlaceholderData || offset + PAGE_SIZE >= total}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  )
}
