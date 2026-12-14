import { useEffect, useState } from 'react'
import { Camera, ChevronRight, FileText, Play, UserRound, Video } from 'lucide-react'
import type { BlastDraft, BlastPreview } from '@/api/blast'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { FormattedText } from '@/features/chat/formatted-text'
import { formatBytes } from '@/lib/format'

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return [
    hours && hours + 'h',
    minutes && minutes + 'm',
    (seconds % 60 || seconds === 0) && (seconds % 60) + 's',
  ]
    .filter(Boolean)
    .join(' ')
}

export function Counts({
  preview,
  showDuration = false,
}: {
  preview: BlastPreview
  showDuration?: boolean
}) {
  return (
    <>
      <dl className="bg-muted/50 flex flex-wrap justify-between gap-3 rounded-lg border p-4">
        <div>
          <dt className="text-muted-foreground text-xs">Total</dt>
          <dd className="font-heading text-xl font-semibold">{preview.total}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Valid</dt>
          <dd className="font-heading text-xl font-semibold">{preview.valid}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Invalid</dt>
          <dd
            className={
              preview.invalid
                ? 'text-destructive font-heading text-xl font-semibold'
                : 'font-heading text-xl font-semibold'
            }
          >
            {preview.invalid}
          </dd>
        </div>
        {showDuration && (
          <div>
            <dt className="text-muted-foreground text-xs">Minimum duration</dt>
            <dd className="font-heading text-xl font-semibold">
              {duration(preview.estimated_duration_seconds)}
            </dd>
          </div>
        )}
      </dl>
      {preview.invalid > 0 && (
        <div role="alert" className="text-destructive space-y-1">
          <p className="font-medium">Correct all errors before continuing.</p>
          <ul className="max-h-48 overflow-auto text-sm">
            {preview.errors?.map(({ row, message }, index) => (
              <li key={index}>
                Row {row} · {message}
              </li>
            ))}
          </ul>
          {preview.invalid > (preview.errors?.length ?? 0) && (
            <p className="text-xs">Showing the first {preview.errors?.length} errors.</p>
          )}
        </div>
      )}
    </>
  )
}

const avatarColors = [
  'bg-teal-100 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300',
  'bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300',
  'bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
]

function RecipientAvatar({ index }: { index: number }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full sm:size-11',
        avatarColors[index],
      )}
    >
      <UserRound className="size-5 fill-current/15" strokeWidth={1.8} />
    </span>
  )
}

function Attachment({
  draft,
  url,
  thumbnail = false,
}: {
  draft: BlastDraft
  url?: string
  thumbnail?: boolean
}) {
  const { upload, message_type: type } = draft
  if (!upload) return null
  if (type === 'file') {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-lg',
          thumbnail
            ? 'bg-muted text-muted-foreground size-12 shrink-0'
            : 'bg-background/50 gap-2 p-3',
        )}
      >
        <FileText className="size-5 shrink-0" aria-hidden="true" />
        {!thumbnail && (
          <div className="min-w-0 flex-1">
            <p className="font-medium wrap-anywhere">{upload.name}</p>
            <p className="text-xs opacity-75">{formatBytes(upload.size)}</p>
          </div>
        )}
      </div>
    )
  }
  if (!url) return null
  const size = thumbnail
    ? 'size-12 shrink-0 rounded-lg object-cover'
    : 'max-h-[55dvh] w-full rounded-lg object-contain'
  if (type === 'image') return <img src={url} className={size} alt={thumbnail ? '' : upload.name} />
  if (type === 'video') {
    return thumbnail ? (
      <div aria-hidden="true" className="relative size-12 shrink-0">
        <video src={url} className={size} muted playsInline preload="metadata" />
        <span className="absolute inset-0 grid place-items-center rounded-lg bg-black/40 text-white">
          <Play className="size-4 fill-current" />
        </span>
      </div>
    ) : (
      <video
        src={url}
        className={size}
        controls
        playsInline
        preload="metadata"
        aria-label={upload.name}
      />
    )
  }
  return null
}

export function MessagePreviews({
  draft,
  samples,
}: {
  draft: BlastDraft
  samples: BlastPreview['previews']
}) {
  const { upload, message_type: type } = draft
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!upload || (type !== 'image' && type !== 'video')) return
    const objectUrl = URL.createObjectURL(upload)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [upload, type])

  const MediaIcon = { text: null, image: Camera, video: Video, file: null }[type]
  const fallback = { text: '', image: 'Photo', video: 'Video', file: upload?.name }[type]
  return (
    <ul aria-label="Recipient previews" className="overflow-hidden rounded-lg border">
      {samples.slice(0, 3).map(({ phone, message }, index) => (
        <li
          key={phone}
          className="hover:bg-muted/60 focus-within:bg-muted/60 relative flex items-center gap-3 pl-3 sm:pl-4"
        >
          <RecipientAvatar index={index} />
          <div
            className={cn(
              'flex min-h-20 min-w-0 flex-1 items-center gap-2 py-3 pr-3 sm:gap-4 sm:pr-4',
              index > 0 && 'border-t',
            )}
          >
            <div className="min-w-0 flex-1">
              <Dialog>
                <DialogTrigger
                  aria-label={'Preview message for +' + phone}
                  className="focus-visible:after:ring-ring max-w-full cursor-pointer text-left text-[15px] font-semibold wrap-anywhere tabular-nums outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-inset"
                >
                  +{phone}
                </DialogTrigger>
                <DialogContent
                  aria-describedby={undefined}
                  className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-md"
                >
                  <DialogTitle className="flex items-center gap-3 border-b py-3 pr-12 pl-4">
                    <RecipientAvatar index={index} />
                    <span className="font-sans text-[15px] font-semibold tabular-nums">
                      +{phone}
                    </span>
                  </DialogTitle>
                  <div className="bg-muted/60 min-w-0 overflow-y-auto p-4">
                    <div className="bg-bubble-out ml-auto w-fit max-w-full space-y-2 rounded-xl rounded-tr-sm p-2 text-sm shadow-xs">
                      <Attachment draft={draft} url={url} />
                      {message && <FormattedText text={message} className="px-1 wrap-anywhere" />}
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
              {type === 'file' && upload && message && (
                <p className="text-muted-foreground mt-0.5 truncate text-xs">{upload.name}</p>
              )}
              <div className="text-muted-foreground mt-1 flex items-start gap-1.5 text-sm leading-5">
                {MediaIcon && <MediaIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
                {message ? (
                  <FormattedText text={message} className="line-clamp-2 min-w-0 wrap-anywhere" />
                ) : (
                  <span className="truncate">{fallback}</span>
                )}
              </div>
            </div>
            <Attachment draft={draft} url={url} thumbnail />
            <ChevronRight
              aria-hidden="true"
              className="text-muted-foreground hidden size-4 shrink-0 sm:block"
            />
          </div>
        </li>
      ))}
    </ul>
  )
}
