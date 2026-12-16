import { useAppInfo } from '@/hooks/use-app-info'
import { useState, type FormEvent } from 'react'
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
import { useAllowReshare } from '@/features/send/use-allow-reshare'

const statusFonts = [
  'system',
  'system_text',
  'fb_script',
  'system_bold',
  'morningbreeze_regular',
  'calistoga_regular',
  'exo2_extrabold',
  'courierprime_bold',
]

export function SendTextForm() {
  const jid = useRecipientJid()
  const styling = useAppInfo().data?.status_styling
  const [colors, setColors] = useState<{ background_color: string; text_color: string } | null>(
    null,
  )
  const [font, setFont] = useState('')
  const [message, setMessage] = useState('')
  const [replyId, setReplyId] = useState('')
  const { statusRecipient, allowReshare, setAllowReshare } = useAllowReshare()
  const { draft, patch, reset: resetSchedule } = useScheduleDraft()

  const mutation = useActionMutation(sendText, {
    successMessage: (r) => (r.schedule_id ? r.status : 'Message sent'),
    onSuccess: () => {
      setMessage('')
      setReplyId('')
      setAllowReshare(false)
      setColors(null)
      setFont('')
      resetSchedule()
    },
  })

  const payload = {
    phone: jid,
    message,
    reply_message_id: replyId || undefined,
    allow_reshare: allowReshare || undefined,
    ...(statusRecipient && styling && { ...colors, font }),
    ...draft,
  }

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
      <div className="flex flex-col gap-2">
        <Label htmlFor="text-reply">Reply to message ID (optional)</Label>
        <Input
          id="text-reply"
          value={replyId}
          onChange={(event) => setReplyId(event.target.value)}
        />
      </div>
      {statusRecipient && (
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={allowReshare} onCheckedChange={setAllowReshare} />
          Allow resharing
        </label>
      )}
      {statusRecipient && styling && (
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
              {statusFonts.map((name) => (
                <option key={name} value={name}>
                  {name
                    .split('_')
                    .map((part) => part[0].toUpperCase() + part.slice(1))
                    .join(' ')}
                </option>
              ))}
            </select>
          </label>
          {colors && (
            <div
              className="w-full rounded-lg p-4 text-center break-words whitespace-pre-wrap"
              style={{ backgroundColor: colors.background_color, color: colors.text_color }}
            >
              {message || 'Status color preview'}
            </div>
          )}
        </fieldset>
      )}
      <ScheduleFields draft={draft} patch={patch} />
      <FormActions
        submitLabel="Send message"
        pending={mutation.isPending}
        disabled={!jid}
        request={textRequest(payload)}
      />
      <ResultPanel result={mutation.data} />
    </form>
  )
}
