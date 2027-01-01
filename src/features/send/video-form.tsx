import { useState, type FormEvent } from 'react'
import { sendVideo, videoRequest, type MediaQuality } from '@/api/send'
import { FormActions } from '@/components/shared/curl-dialog'
import { FileOrUrlInput, type FileOrUrl } from '@/components/shared/file-or-url-input'
import { ResultPanel } from '@/components/shared/result-panel'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { MediaQualityField } from '@/features/send/media-quality-field'
import { useActionMutation } from '@/hooks/use-action-mutation'
import { useAppInfo } from '@/hooks/use-app-info'
import { isNewsletter } from '@/lib/jid'
import { useRecipientJid, useRecipientStore } from '@/stores/recipient'
import { ScheduleFields } from '@/features/send/schedule-fields'
import { useScheduleDraft } from '@/features/send/use-schedule-draft'
import { GroupStatusSwitch } from '@/features/send/group-status-switch'
import { sameDraft } from '@/features/send/same-draft'
import { useStatusPost } from '@/features/send/use-status-post'

export function SendVideoForm() {
  const jid = useRecipientJid()
  const supportsNotes = useAppInfo().data?.video_note === true
  const newsletter = useRecipientStore(({ recipient }) =>
    isNewsletter(recipient.phone, recipient.type),
  )
  const [asNote, setAsNote] = useState(false)
  const [source, setSource] = useState<FileOrUrl>({ url: '' })
  const [caption, setCaption] = useState('')
  const [viewOnce, setViewOnce] = useState(false)
  const {
    statusPost,
    canPostToGroup,
    asGroupStatus,
    setAsGroupStatus,
    allowReshare,
    setAllowReshare,
  } = useStatusPost()
  const canSendNote = supportsNotes && !statusPost && !newsletter && !jid.endsWith('@broadcast')
  const blocked = asNote && !canSendNote
  const [quality, setQuality] = useState<MediaQuality>('standard')
  const [gifPlayback, setGifPlayback] = useState(false)
  const { draft, patch, reset: resetSchedule } = useScheduleDraft()

  const mutation = useActionMutation(sendVideo, {
    successMessage: (r, sent) =>
      r.schedule_id
        ? r.status
        : sent.as_note
          ? 'Video note sent'
          : sent.as_group_status
            ? 'Group status posted'
            : 'Video sent',
    onSuccess: (_result, sent) => {
      if (!sameDraft(sent, payload)) return
      setSource({ url: '' })
      setCaption('')
      setAsNote(false)
      setViewOnce(false)
      setAllowReshare(false)
      setAsGroupStatus(false)
      setQuality('standard')
      setGifPlayback(false)
      resetSchedule()
    },
  })

  const payload = {
    phone: jid,
    file: source.file,
    fileUrl: source.url || undefined,
    as_note: asNote,
    caption,
    view_once: viewOnce && !asGroupStatus,
    allow_reshare: allowReshare || undefined,
    as_group_status: asGroupStatus || undefined,
    quality,
    gif_playback: gifPlayback,
    // view_once messages cannot be forwarded per the WhatsApp protocol
    is_forwarded: !asNote && viewOnce ? false : undefined,
    ...draft,
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (jid && !blocked) mutation.mutate(payload)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <FileOrUrlInput label="Video" accept="video/*" value={source} onChange={setSource} />
      {(canSendNote || asNote) && (
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={asNote} onCheckedChange={setAsNote} disabled={mutation.isPending} />
          Video note
        </label>
      )}
      {blocked && (
        <p role="alert" className="text-destructive text-sm">
          {supportsNotes
            ? 'Choose a private chat or group, or turn off Video note.'
            : 'This server does not support video notes. Turn off Video note to send a regular video.'}
        </p>
      )}
      {!asNote && (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor="video-caption">Caption</Label>
            <Input
              id="video-caption"
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
            />
          </div>
          {canPostToGroup && (
            <GroupStatusSwitch checked={asGroupStatus} onCheckedChange={setAsGroupStatus} />
          )}
          {!asGroupStatus && (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={viewOnce} onCheckedChange={setViewOnce} />
              View once
            </label>
          )}
          {statusPost && (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={allowReshare} onCheckedChange={setAllowReshare} />
              Allow resharing
            </label>
          )}
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={gifPlayback} onCheckedChange={setGifPlayback} />
            GIF playback
          </label>
        </>
      )}
      <MediaQualityField value={quality} onChange={setQuality} />
      <ScheduleFields draft={draft} patch={patch} />
      <FormActions
        submitLabel={
          asNote ? 'Send video note' : asGroupStatus ? 'Post group status' : 'Send video'
        }
        pending={mutation.isPending}
        disabled={!jid || blocked}
        request={videoRequest(payload)}
      />
      <ResultPanel result={mutation.data} />
    </form>
  )
}
