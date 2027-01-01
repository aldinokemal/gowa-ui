import { useAppInfo } from '@/hooks/use-app-info'
import { useState, type CSSProperties, type FormEvent } from 'react'
import { sendText, textRequest } from '@/api/send'
import { FormActions } from '@/components/shared/curl-dialog'
import { ResultPanel } from '@/components/shared/result-panel'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useActionMutation } from '@/hooks/use-action-mutation'
import { useRecipientJid } from '@/stores/recipient'
import { ScheduleFields } from '@/features/send/schedule-fields'
import { useScheduleDraft } from '@/features/send/use-schedule-draft'
import { GroupStatusSwitch } from '@/features/send/group-status-switch'
import { useStatusPost } from '@/features/send/use-status-post'

const statusFonts = new Map<string, CSSProperties>([
  ['system', { fontFamily: 'system-ui' }],
  ['system_text', { fontFamily: 'system-ui' }],
  ['fb_script', { fontFamily: '"FB Script", cursive' }],
  ['system_bold', { fontFamily: 'system-ui', fontWeight: 700 }],
  ['morningbreeze_regular', { fontFamily: '"Morning Breeze", sans-serif' }],
  ['calistoga_regular', { fontFamily: 'Calistoga, serif' }],
  ['exo2_extrabold', { fontFamily: '"Exo 2", sans-serif', fontWeight: 800 }],
  ['courierprime_bold', { fontFamily: '"Courier Prime", monospace', fontWeight: 700 }],
])

export function SendTextForm() {
  const jid = useRecipientJid()
  const styling = useAppInfo().data?.status_styling
  const [colors, setColors] = useState<{ background_color: string; text_color: string } | null>(
    null,
  )
  const [font, setFont] = useState('')
  const [message, setMessage] = useState('')
  const [replyId, setReplyId] = useState('')
  const {
    statusPost,
    canPostToGroup,
    asGroupStatus,
    setAsGroupStatus,
    allowReshare,
    setAllowReshare,
  } = useStatusPost()
  const { draft, patch, reset: resetSchedule } = useScheduleDraft()

  const payload = {
    phone: jid,
    message,
    // A status cannot quote a message.
    reply_message_id: (!asGroupStatus && replyId) || undefined,
    allow_reshare: allowReshare || undefined,
    as_group_status: asGroupStatus || undefined,
    ...(statusPost && styling && { ...colors, font }),
    ...draft,
  }

  const mutation = useActionMutation(sendText, {
    successMessage: (r, sent) =>
      r.schedule_id ? r.status : sent.as_group_status ? 'Group status posted' : 'Message sent',
    onSuccess: (_result, sent) => {
      if (JSON.stringify(sent) !== JSON.stringify(payload)) return
      setMessage('')
      setReplyId('')
      setAllowReshare(false)
      setAsGroupStatus(false)
      setColors(null)
      setFont('')
      resetSchedule()
    },
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate(payload)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="text-message">Message</Label>
        <Textarea
          id="text-message"
          rows={4}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          required
        />
      </div>
      {!asGroupStatus && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="text-reply">Reply to message ID (optional)</Label>
          <Input
            id="text-reply"
            value={replyId}
            onChange={(event) => setReplyId(event.target.value)}
          />
        </div>
      )}
      {canPostToGroup && (
        <GroupStatusSwitch checked={asGroupStatus} onCheckedChange={setAsGroupStatus} />
      )}
      {statusPost && (
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={allowReshare} onCheckedChange={setAllowReshare} />
          Allow resharing
        </label>
      )}
      {statusPost && styling && (
        <fieldset className="flex flex-wrap items-end gap-4">
          <legend className="mb-2 text-sm font-medium">Status style</legend>
          <label className="flex h-8 items-center gap-2 text-sm">
            <Switch
              checked={!!colors}
              onCheckedChange={(enabled) => {
                setColors(enabled ? { background_color: '#146c52', text_color: '#ffffff' } : null)
              }}
            />
            Custom colors
          </label>
          {colors && (
            <>
              <label className="grid gap-1 text-sm">
                Background
                <Input
                  type="color"
                  value={colors.background_color}
                  onChange={(e) => {
                    setColors({ ...colors, background_color: e.target.value })
                  }}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Text color
                <Input
                  type="color"
                  value={colors.text_color}
                  onChange={(e) => {
                    setColors({ ...colors, text_color: e.target.value })
                  }}
                />
              </label>
            </>
          )}
          <label className="grid gap-1 text-sm">
            Font
            <select
              value={font}
              onChange={(e) => {
                setFont(e.target.value)
              }}
              className="bg-background h-8 rounded-lg border px-2"
            >
              <option value="">WhatsApp default</option>
              {Array.from(statusFonts.keys(), (name) => (
                <option key={name} value={name}>
                  {name
                    .split('_')
                    .map((part) => part[0].toUpperCase() + part.slice(1))
                    .join(' ')}
                </option>
              ))}
            </select>
          </label>
          {(colors || font) && (
            <div
              className="bg-muted w-full rounded-lg p-4 text-center break-words whitespace-pre-wrap"
              style={{
                ...statusFonts.get(font),
                backgroundColor: colors?.background_color,
                color: colors?.text_color,
              }}
            >
              {message || 'Status preview'}
            </div>
          )}
          {font && (
            <p className="text-muted-foreground text-xs">
              The font may look different in WhatsApp.
            </p>
          )}
        </fieldset>
      )}
      <ScheduleFields draft={draft} patch={patch} />
      <FormActions
        submitLabel={asGroupStatus ? 'Post group status' : 'Send message'}
        pending={mutation.isPending}
        disabled={!jid}
        request={textRequest(payload)}
      />
      <ResultPanel result={mutation.data} />
    </form>
  )
}
