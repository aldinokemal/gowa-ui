import { useState, type FormEvent, type ReactNode } from 'react'
import {
  deleteRequest,
  forwardRequest,
  playedRequest,
  pollVoteRequest,
  reactRequest,
  readRequest,
  revokeRequest,
  starRequest,
  unstarRequest,
  updateRequest,
} from '@/api/message'
import { exec, type ApiRequest } from '@/api/request'
import { FormActions } from '@/components/shared/curl-dialog'
import { ResultPanel } from '@/components/shared/result-panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useActionMutation } from '@/hooks/use-action-mutation'
import { useRecipientJid } from '@/stores/recipient'
import type { SendResult } from '@/api/send'
import { ScheduleFields } from '@/features/send/schedule-fields'
import { useScheduleDraft } from '@/features/send/use-schedule-draft'

export interface MessageActionProps {
  messageId: string
}

/** Shared shell: submit + cURL + result. Recipient and message ID come from the workspace. */
function MessageActionForm({
  messageId,
  submitLabel,
  successMessage,
  request,
  children,
  extraValid = true,
  onSuccess,
}: MessageActionProps & {
  submitLabel: string
  successMessage: string
  request: (messageId: string, phone: string) => ApiRequest
  children?: ReactNode
  extraValid?: boolean
  onSuccess?: () => void
}) {
  const jid = useRecipientJid()
  const submission = { request: request(messageId.trim(), jid), successMessage }
  const mutation = useActionMutation(
    async (submitted: typeof submission) => {
      const result = await exec<SendResult | undefined>(submitted.request)
      return result?.schedule_id ? result : { status: submitted.successMessage }
    },
    {
      successMessage: (result) => result.status,
      onSuccess: (_result, sent) => {
        if (onSuccess && JSON.stringify(sent) === JSON.stringify(submission)) onSuccess()
      },
    },
  )

  const disabled = !messageId.trim() || !jid || !extraValid
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!disabled && !mutation.isPending) mutation.mutate(submission)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      {children}
      <FormActions
        submitLabel={submitLabel}
        pending={mutation.isPending}
        disabled={disabled}
        request={submission.request}
      />
      {mutation.isSuccess && <ResultPanel result={mutation.data} />}
    </form>
  )
}

export function PollVoteForm({ messageId }: MessageActionProps) {
  const [choices, setChoices] = useState('')
  const [withdraw, setWithdraw] = useState(false)
  const options = choices.split('\n').filter((option) => option.trim())
  return (
    <MessageActionForm
      messageId={messageId}
      submitLabel={withdraw ? 'Withdraw vote' : 'Vote'}
      successMessage={withdraw ? 'Vote withdrawn' : 'Vote sent'}
      extraValid={withdraw || options.length > 0}
      request={(id, phone) => pollVoteRequest(id, { phone, options: withdraw ? [] : options })}
      onSuccess={() => {
        setChoices('')
        setWithdraw(false)
      }}
    >
      <label className="grid gap-2 text-sm">
        Exact option names, one per line
        <Textarea
          value={choices}
          onChange={(event) => {
            setChoices(event.target.value)
          }}
          required={!withdraw}
          disabled={withdraw}
        />
      </label>
      {!withdraw && options.some((option) => option !== option.trim()) && (
        <div className="flex items-center gap-2 text-sm">
          Spaces at the start or end count as part of an option.
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setChoices(options.map((option) => option.trim()).join('\n'))
            }}
          >
            Trim spaces
          </Button>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={withdraw}
          onChange={(event) => {
            setWithdraw(event.target.checked)
          }}
        />
        Withdraw my vote
      </label>
    </MessageActionForm>
  )
}

export function ReactForm({ messageId }: MessageActionProps) {
  const [emoji, setEmoji] = useState('')
  const [remove, setRemove] = useState(false)
  return (
    <MessageActionForm
      messageId={messageId}
      submitLabel={remove ? 'Remove reaction' : 'Send reaction'}
      successMessage={remove ? 'Reaction removed' : 'Reaction sent'}
      extraValid={remove || emoji.trim().length > 0}
      request={(id, phone) => reactRequest(id, { phone, emoji: remove ? '' : emoji.trim() })}
      onSuccess={() => setRemove(false)}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="reaction-emoji">Emoji</Label>
        <Input
          id="reaction-emoji"
          value={emoji}
          onChange={(event) => setEmoji(event.target.value)}
          placeholder="👍"
          disabled={remove}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={remove}
          onChange={(event) => setRemove(event.target.checked)}
        />
        Remove my reaction
      </label>
    </MessageActionForm>
  )
}

export function UpdateForm({ messageId }: MessageActionProps) {
  const [message, setMessage] = useState('')
  return (
    <MessageActionForm
      messageId={messageId}
      submitLabel="Update message"
      successMessage="Message updated"
      extraValid={message.trim().length > 0}
      request={(id, phone) => updateRequest(id, { phone, message })}
    >
      <div className="flex flex-col gap-2">
        <Label>New text</Label>
        <Textarea rows={3} value={message} onChange={(event) => setMessage(event.target.value)} />
      </div>
    </MessageActionForm>
  )
}

export function DeleteForm({ messageId }: MessageActionProps) {
  return (
    <MessageActionForm
      messageId={messageId}
      submitLabel="Delete for everyone"
      successMessage="Message deleted"
      request={(id, phone) => deleteRequest(id, { phone })}
    />
  )
}

export function RevokeForm({ messageId }: MessageActionProps) {
  return (
    <MessageActionForm
      messageId={messageId}
      submitLabel="Revoke message"
      successMessage="Message revoked"
      request={(id, phone) => revokeRequest(id, { phone })}
    />
  )
}

export function ReadForm({ messageId }: MessageActionProps) {
  return (
    <MessageActionForm
      messageId={messageId}
      submitLabel="Mark as read"
      successMessage="Marked as read"
      request={(id, phone) => readRequest(id, { phone })}
    />
  )
}

export function PlayedForm({ messageId }: MessageActionProps) {
  return (
    <MessageActionForm
      messageId={messageId}
      submitLabel="Mark as played"
      successMessage="Played receipt sent"
      request={(id, phone) => playedRequest(id, { phone })}
    />
  )
}

export function StarForm({ messageId }: MessageActionProps) {
  const [starred, setStarred] = useState(true)
  return (
    <MessageActionForm
      messageId={messageId}
      submitLabel={starred ? 'Star message' : 'Unstar message'}
      successMessage={starred ? 'Message starred' : 'Message unstarred'}
      request={(id, phone) => (starred ? starRequest(id, { phone }) : unstarRequest(id, { phone }))}
    >
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant={starred ? 'default' : 'outline'}
          onClick={() => setStarred(true)}
        >
          Star
        </Button>
        <Button
          type="button"
          size="sm"
          variant={!starred ? 'default' : 'outline'}
          onClick={() => setStarred(false)}
        >
          Unstar
        </Button>
      </div>
    </MessageActionForm>
  )
}

export function ForwardForm({ messageId }: MessageActionProps) {
  const [reupload, setReupload] = useState(false)
  const { draft, patch, reset } = useScheduleDraft()
  return (
    <MessageActionForm
      messageId={messageId}
      submitLabel="Forward message"
      successMessage="Message forwarded"
      onSuccess={reset}
      request={(id, phone) => forwardRequest(id, { phone, force_reupload: reupload, ...draft })}
    >
      <label className="text-muted-foreground flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={reupload}
          onChange={(event) => setReupload(event.target.checked)}
        />
        Force re-upload media
      </label>
      <ScheduleFields draft={draft} patch={patch} />
    </MessageActionForm>
  )
}
