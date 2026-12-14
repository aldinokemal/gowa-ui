import { useRef } from 'react'
import { FileText, Image, MessageSquare, Video } from 'lucide-react'
import { messageTypes, type BlastDraft } from '@/api/blast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { DateTimeField, TimezoneField } from '@/features/send/schedule-fields'
import { nextMinute, rezone } from '@/features/send/use-schedule-draft'
import { insertVariable } from './draft'

const icons = { text: MessageSquare, image: Image, video: Video, file: FileText }

export function Compose({
  draft,
  patch,
  variables,
}: {
  draft: BlastDraft
  patch: (change: Partial<BlastDraft>) => void
  variables: string[]
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const type = draft.message_type
  const now = new Date()
  const insert = (variable: string) => {
    const field = input.current
    if (!field) return
    const { value, cursor } = insertVariable(
      field.value,
      field.selectionStart,
      field.selectionEnd,
      variable,
    )
    patch({ template: value })
    requestAnimationFrame(() => {
      field.focus()
      field.setSelectionRange(cursor, cursor)
    })
  }

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="blast-name">Name</Label>
          <Input
            id="blast-name"
            required
            value={draft.name}
            placeholder="Event reminder"
            onChange={(e) => patch({ name: e.target.value })}
          />
        </div>
        <div className="grid gap-2">
          <Label>Message type</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            className="flex-wrap"
            size="sm"
            aria-label="Message type"
            value={type}
            onValueChange={(value) => {
              if (value)
                patch({ message_type: value as BlastDraft['message_type'], upload: undefined })
            }}
          >
            {messageTypes.map((value) => {
              const Icon = icons[value]
              return (
                <ToggleGroupItem className="capitalize" key={value} value={value}>
                  <Icon />
                  {value}
                </ToggleGroupItem>
              )
            })}
          </ToggleGroup>
        </div>
      </div>
      {type !== 'text' && (
        <div className="grid gap-2">
          <Label htmlFor="blast-media">Shared {type}</Label>
          <Input
            key={type}
            type="file"
            id="blast-media"
            accept={type === 'file' ? undefined : type + '/*'}
            onChange={(e) => patch({ upload: e.target.files?.[0] })}
          />
          {draft.upload && (
            <span className="text-muted-foreground truncate text-xs">
              Selected for all recipients · {draft.upload.name}
            </span>
          )}
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="blast-template">{type === 'text' ? 'Message' : 'Caption (optional)'}</Label>
        <Textarea
          ref={input}
          id="blast-template"
          value={draft.template}
          className="max-h-72 min-h-28"
          placeholder="Hi {{name}}, see you tomorrow!"
          onChange={(e) => patch({ template: e.target.value })}
        />
        <p className="text-muted-foreground text-xs">
          Up to 64 KiB per template or personalized message and 32 MiB across all messages.
        </p>
        <div className="flex max-h-32 flex-wrap items-center gap-1.5 overflow-auto">
          <span className="text-muted-foreground text-xs">Insert variable</span>
          {variables.map((variable) => (
            <Button
              key={variable}
              size="xs"
              variant="secondary"
              className="font-mono"
              onClick={() => insert(variable)}
            >
              {'{{' + variable + '}}'}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="blast-interval">Interval (seconds)</Label>
          <Input
            id="blast-interval"
            type="number"
            min={2}
            max={60}
            step={1}
            value={Number.isNaN(draft.interval_seconds) ? '' : draft.interval_seconds}
            onChange={(e) => patch({ interval_seconds: e.target.valueAsNumber })}
          />
          <p className="text-muted-foreground text-xs">Wait 2–60 seconds after each attempt.</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label>Start time</Label>
          <ToggleGroup
            type="single"
            aria-label="Start time"
            variant="outline"
            value={draft.scheduled_at ? 'later' : 'now'}
            onValueChange={(value) => {
              if (value)
                patch({
                  scheduled_at:
                    value === 'later'
                      ? nextMinute(new Date(Date.now() + 9 * 60_000)).toISOString()
                      : undefined,
                })
            }}
          >
            <ToggleGroupItem value="now">Now</ToggleGroupItem>
            <ToggleGroupItem value="later">Schedule once</ToggleGroupItem>
          </ToggleGroup>
        </div>
        {draft.scheduled_at && (
          <>
            <DateTimeField
              id="blast-at"
              label="Scheduled start"
              value={draft.scheduled_at}
              min={now}
              timeZone={draft.timezone}
              required
              onChange={(scheduled_at) => patch({ scheduled_at })}
            />
            <TimezoneField
              value={draft.timezone}
              onChange={(timezone) => {
                if (timezone === draft.timezone) return
                const moved = rezone(draft.scheduled_at, draft.timezone, timezone)
                patch({
                  timezone,
                  scheduled_at:
                    moved && new Date(moved) <= now ? nextMinute(now).toISOString() : moved,
                })
              }}
            />
          </>
        )}
      </div>
    </>
  )
}
