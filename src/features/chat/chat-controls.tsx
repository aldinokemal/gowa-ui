import { useAppInfo } from '@/hooks/use-app-info'
import { useQueryClient } from '@tanstack/react-query'
import { Archive, Bell, MoreVertical, Pin, Timer, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  archiveChat,
  deleteChat,
  pinChat,
  setChatMute,
  setDisappearing,
  type ChatInfo,
} from '@/api/chat'
import { deviceStatus } from '@/api/devices'
import { pairedAccount } from '@/features/chat/device-scope'
import { useDeviceStore } from '@/stores/device'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toApiError } from '@/lib/api-error'

const MUTE_OPTIONS = [
  { label: 'Mute for 8 hours', duration: 28_800 },
  { label: 'Mute for 1 week', duration: 604_800 },
  { label: 'Mute always', duration: 0 },
  { label: 'Unmute', duration: 'unmute' },
] as const

const DISAPPEARING_OPTIONS: { label: string; seconds: number }[] = [
  { label: 'Off', seconds: 0 },
  { label: '24 hours', seconds: 86_400 },
  { label: '7 days', seconds: 604_800 },
  { label: '90 days', seconds: 7_776_000 },
]

export function ChatControls({
  chat,
  deviceId,
  onDeleted,
}: {
  chat: ChatInfo
  deviceId: string
  onDeleted: () => void
}) {
  const { data: info } = useAppInfo()
  const isConversation =
    /^([1-9][0-9]{0,14}@s\.whatsapp\.net|[0-9]+@lid|[0-9]+@g\.us|[0-9]+-[0-9]+@g\.us)$/.test(
      chat.jid,
    )
  const queryClient = useQueryClient()

  const currentAccount = async () => {
    const account = pairedAccount(deviceId, await deviceStatus(deviceId))
    if (!account || useDeviceStore.getState().selectedDeviceId !== deviceId) {
      throw new Error(
        'Unable to confirm the connected account. Select a paired device and try again.',
      )
    }
    return account
  }

  const run = async (label: string, action: () => Promise<unknown>) => {
    try {
      if ((await action()) === false) return
      toast.success(label)
      void queryClient.invalidateQueries({ queryKey: ['chats'] })
    } catch (error) {
      toast.error(toApiError(error).message)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Chat actions">
          <MoreVertical className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => run('Chat pinned', () => pinChat(chat.jid, true))}>
          <Pin className="size-4" /> Pin
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => run('Chat unpinned', () => pinChat(chat.jid, false))}>
          <Pin className="size-4" /> Unpin
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            run(chat.archived ? 'Chat unarchived' : 'Chat archived', () =>
              archiveChat(chat.jid, !chat.archived),
            )
          }
        >
          <Archive className="size-4" /> {chat.archived ? 'Unarchive' : 'Archive'}
        </DropdownMenuItem>
        {info?.chat_mute === true && isConversation && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Bell /> Notifications
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent sideOffset={6}>
                {MUTE_OPTIONS.map(({ label, duration }) => (
                  <DropdownMenuItem
                    key={duration}
                    onSelect={() => {
                      toast.promise(setChatMute(chat.jid, duration, deviceId), {
                        success: duration === 'unmute' ? 'Chat unmuted' : 'Chat muted',
                        error: (error) => toApiError(error).message,
                      })
                    }}
                  >
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="flex items-center gap-2">
          <Timer className="size-4" /> Disappearing
        </DropdownMenuLabel>
        {DISAPPEARING_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.seconds}
            onClick={() =>
              run(`Disappearing set: ${option.label}`, () =>
                setDisappearing(chat.jid, option.seconds),
              )
            }
          >
            {option.label}
          </DropdownMenuItem>
        ))}
        {info?.delete_chat && isConversation && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() =>
                run('Chat deleted', async () => {
                  const account = await currentAccount()
                  if (
                    !window.confirm(
                      `Delete chat ${chat.jid} for account ${account} (device ${deviceId}) on linked devices and remove its local history? Other participants keep their messages.`,
                    )
                  )
                    return false

                  if ((await currentAccount()) !== account) {
                    throw new Error('The paired account changed. Review the chat and try again.')
                  }
                  await deleteChat(chat.jid, deviceId)
                  onDeleted()
                  queryClient.removeQueries({ queryKey: ['chat-messages', deviceId, chat.jid] })
                  return true
                })
              }
            >
              <Trash2 className="size-4" /> Delete chat
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
