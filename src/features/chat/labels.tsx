import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Tag, Tags, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  createLabel,
  deleteLabel,
  labelChat,
  updateLabel,
  type ChatInfo,
  type ChatLabel,
} from '@/api/chat'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cacheLabelAssignment } from '@/features/chat/device-scope'
import { useConnection } from '@/stores/connection'
import { toApiError } from '@/lib/api-error'

// The API stores a palette index. These swatches are dashboard previews.
const colors = [
  '#ff9485',
  '#64c4ff',
  '#ffd429',
  '#dfaef0',
  '#99b6c1',
  '#55ccb3',
  '#ff9dff',
  '#d3a91d',
  '#6d87e6',
  '#d7e752',
  '#00d0e2',
  '#ffc5c7',
  '#93ceac',
  '#f74848',
  '#00a884',
  '#83e422',
  '#ffaf04',
  '#b5ebff',
  '#9ba6ff',
  '#9368cf',
]

function LabelName({ label }: { label: ChatLabel }) {
  return (
    <>
      <span
        className="size-2.5 shrink-0 rounded-full ring-1 ring-black/10"
        style={{ backgroundColor: colors[label.color] ?? 'var(--muted-foreground)' }}
      />
      <span className="truncate">{label.name || label.type}</span>
    </>
  )
}

export function LabelBadges({ labels, chat }: { labels: ChatLabel[]; chat: ChatInfo }) {
  const applied = labels.filter((label) => chat.labels?.includes(label.id))
  if (!applied.length) return null
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {applied.map((label) => (
        <Badge key={label.id} variant="secondary" className="max-w-full" title={label.name}>
          <LabelName label={label} />
        </Badge>
      ))}
    </span>
  )
}

function refreshChats(client: ReturnType<typeof useQueryClient>, deviceId: string) {
  return Promise.all(
    ['chats', 'chat-messages'].map((key) =>
      client.invalidateQueries({ queryKey: [key, deviceId] }),
    ),
  )
}

export function ChatLabelMenu({
  chat,
  deviceId,
  labels,
}: {
  chat: ChatInfo
  deviceId: string
  labels: ChatLabel[]
}) {
  const client = useQueryClient()
  const connectionId = useConnection((state) => state.connectionId)
  const toggle = useMutation({
    mutationFn: (label: ChatLabel) =>
      labelChat(deviceId, chat.jid, label.id, !chat.labels?.includes(label.id)),
    onSuccess: (assignment) => {
      cacheLabelAssignment(client, deviceId, connectionId, assignment)
      return refreshChats(client, deviceId)
    },
    onError: (error) => toast.error(toApiError(error).message),
  })
  const choices = labels.filter((label) => ['CUSTOM', 'NONE', 'PREDEFINED'].includes(label.type))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Chat labels"
          title="Chat labels"
          disabled={toggle.isPending}
        >
          <Tag />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Chat labels</DropdownMenuLabel>
        {choices.length === 0 && (
          <p className="text-muted-foreground px-2 py-1 text-sm">
            Create a label in Manage labels first.
          </p>
        )}
        {choices.map((label) => (
          <DropdownMenuCheckboxItem
            key={label.id}
            checked={chat.labels?.includes(label.id) ?? false}
            onCheckedChange={() => {
              toggle.mutate(label)
            }}
          >
            <LabelName label={label} />
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface LabelDraft {
  original?: ChatLabel
  name: string
  color: number
}

function changedName({ original, name }: LabelDraft) {
  const trimmed = name.trim()
  return name === original?.name || trimmed === original?.name ? undefined : trimmed
}

interface LabelToolsProps {
  deviceId: string
  labels: ChatLabel[]
  value: string
  onChange: (id: string) => void
}

export function LabelTools({ deviceId, labels, value, onChange }: LabelToolsProps) {
  const client = useQueryClient()
  const [editing, setEditing] = useState<LabelDraft | null>(null)
  const save = useMutation({
    mutationFn: (draft: LabelDraft) => {
      const { original, name, color } = draft
      if (!original) return createLabel(deviceId, { name: name.trim(), color })
      return updateLabel(deviceId, original.id, {
        name: changedName(draft),
        color: color === original.color ? undefined : color,
      })
    },
    onSuccess: async () => {
      setEditing(null)
      await client.invalidateQueries({ queryKey: ['labels', deviceId] })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })
  const remove = useMutation({
    mutationFn: (id: string) => deleteLabel(deviceId, id),
    onSuccess: async (_, id) => {
      if (value === id) onChange('')
      await Promise.all([
        client.invalidateQueries({ queryKey: ['labels', deviceId] }),
        refreshChats(client, deviceId),
      ])
    },
    onError: (error) => toast.error(toApiError(error).message),
  })
  const busy = save.isPending || remove.isPending
  const original = editing?.original
  return (
    <div className="flex items-center gap-2">
      <Select
        value={value || 'all'}
        onValueChange={(id) => {
          onChange(id === 'all' ? '' : id)
        }}
      >
        <SelectTrigger className="min-w-0 flex-1" aria-label="Filter by label">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All labels</SelectItem>
          {labels.map((label) => (
            <SelectItem key={label.id} value={label.id}>
              <LabelName label={label} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Dialog
        onOpenChange={() => {
          setEditing(null)
        }}
      >
        <DialogTrigger asChild>
          <Button variant="outline" aria-label="Manage labels" title="Manage labels">
            <Tags />
            Manage
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? (original ? 'Edit label' : 'New label') : 'Manage labels'}
            </DialogTitle>
            <DialogDescription className="break-all">
              WhatsApp labels for {deviceId}
            </DialogDescription>
          </DialogHeader>
          {editing ? (
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault()
                save.mutate(editing)
              }}
            >
              <label className="grid gap-2 font-medium">
                Label name
                <Input
                  autoFocus
                  disabled={busy}
                  value={editing.name}
                  onChange={(e) => {
                    setEditing({ ...editing, name: e.target.value })
                  }}
                />
              </label>
              <fieldset disabled={busy}>
                <legend className="mb-2 font-medium">Color · {editing.color}</legend>
                <div className="grid grid-cols-10 gap-y-2">
                  {colors.map((color, index) => (
                    <button
                      key={color}
                      type="button"
                      className="aria-pressed:ring-foreground aria-pressed:ring-offset-background mx-auto size-6 rounded-full ring-1 ring-black/10 aria-pressed:ring-2 aria-pressed:ring-offset-2"
                      aria-label={`Color ${index}`}
                      aria-pressed={editing.color === index}
                      style={{ backgroundColor: color }}
                      onClick={() => {
                        setEditing({ ...editing, color: index })
                      }}
                    />
                  ))}
                </div>
              </fieldset>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditing(null)
                  }}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  disabled={
                    busy ||
                    !editing.name.trim() ||
                    (original &&
                      changedName(editing) === undefined &&
                      original.color === editing.color)
                  }
                >
                  Save label
                </Button>
              </div>
            </form>
          ) : (
            <>
              <ul className="max-h-[55svh] divide-y overflow-y-auto">
                {labels.map((label) => (
                  <li key={label.id} className="flex items-center gap-2 py-1.5">
                    <LabelName label={label} />
                    <Button
                      variant="ghost"
                      className="ml-auto"
                      size="icon"
                      aria-label={`Edit ${label.name}`}
                      disabled={busy}
                      onClick={() => {
                        setEditing({ original: label, name: label.name, color: label.color })
                      }}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${label.name}`}
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete “${label.name}” from WhatsApp and all chats on ${deviceId}?`,
                          )
                        )
                          remove.mutate(label.id)
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
              <Button
                disabled={busy}
                onClick={() => {
                  setEditing({ name: '', color: 0 })
                }}
              >
                <Plus />
                New label
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
