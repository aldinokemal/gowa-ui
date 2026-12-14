import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, Download, Loader2, Send } from 'lucide-react'
import {
  BlastSenderError,
  createBlast,
  previewBlast,
  type BlastDraft,
  type BlastScope,
  type BlastPreview,
} from '@/api/blast'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { browserTimezone } from '@/features/send/use-schedule-draft'
import { toApiError } from '@/lib/api-error'
import { cn } from '@/lib/utils'
import { Compose } from './compose'
import { attemptFor, type Attempt, canStart, patchDraft, validRows, type Review } from './draft'
import { forgetMissingBlast } from './monitor'
import { Counts, MessagePreviews } from './preview'

const template = 'data:text/csv;charset=utf-8,' + encodeURIComponent('phone,name\r\n')
const steps = ['Recipients', 'Compose', 'Preview']
type Source = { file: File; summary: BlastPreview }

export function CreateBlast({
  scope,
  close,
  created,
}: {
  scope: BlastScope
  close: () => void
  created: (id: string) => void
}) {
  const client = useQueryClient()
  const [step, setStep] = useState(0)
  const [source, setSource] = useState<Source>()
  const [draft, setDraft] = useState<BlastDraft>(() => ({
    name: '',
    message_type: 'text',
    template: '',
    interval_seconds: 2,
    timezone: browserTimezone(),
  }))
  const [review, setReview] = useState<Review>()
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState<Attempt>()

  // Keep files and preview contents local to this device's wizard, outside the query cache.
  const invalidate = () => {
    setReview(undefined)
    setConsent(false)
    setError('')
    setAttempt(undefined)
  }
  const patch = (change: Partial<BlastDraft>) => {
    const next = patchDraft(draft, change)
    if (next === draft) return
    setDraft(next)
    invalidate()
  }
  const request = async (run: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await run()
    } catch (err) {
      const error = toApiError(err)
      const missing = error.status === 404 && error.code === 'DEVICE_NOT_FOUND'
      if (missing || err instanceof BlastSenderError || error.status === 409) {
        setReview(undefined)
        setConsent(false)
        if (step === 2) setStep(1)
        if (missing) forgetMissingBlast(client, scope, undefined, error)
        else void client.invalidateQueries({ queryKey: ['devices'] })
      }
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }
  const upload = (file: File) => {
    setSource(undefined)
    invalidate()
    if (!/\.csv$/i.test(file.name)) return setError('Choose a .csv file.')
    if (file.size > 10 * 1024 * 1024) return setError('The CSV exceeds 10 MiB.')
    void request(async () => setSource({ file, summary: await previewBlast(scope, file) }))
  }
  const back = () => {
    if (!attempt) setReview(undefined)
    setConsent(false)
    setError('')
    if (step === 0) close()
    else setStep(step - 1)
  }

  // Expire a scheduled preview even when the operator leaves it open without editing.
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!draft.scheduled_at) return
    if (Date.parse(draft.scheduled_at) <= now) return
    const delay = Date.parse(draft.scheduled_at) - Date.now()
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(delay, 2_147_483_647)))
    return () => clearTimeout(timer)
  }, [draft.scheduled_at, now])
  // Only an exact replay can recover a lost response after the original start time.
  const replay = attempt?.draft === draft && review?.draft === draft
  const expired = Boolean(
    !replay && draft.scheduled_at && Date.parse(draft.scheduled_at) <= Date.now(),
  )
  const ready =
    draft.name.trim() &&
    (draft.message_type === 'text' ? draft.template.trim() : draft.upload) &&
    Number.isInteger(draft.interval_seconds) &&
    draft.interval_seconds >= 2 &&
    draft.interval_seconds <= 60 &&
    !expired
  const allowed =
    source &&
    validRows(source.summary) &&
    (step === 0 || (ready && (step === 1 || (review && canStart(draft, review, consent, attempt)))))
  const advance = () => {
    if (!source || !allowed || busy) return
    if (step === 0) return setStep(1)
    void request(async () => {
      if (step === 1) {
        if (!replay) {
          const preview = await previewBlast(scope, source.file, draft)
          setReview({ draft, preview })
        }
        setStep(2)
      } else if (review?.preview.sender_ref && canStart(draft, review, consent, attempt)) {
        const submission = attemptFor(draft, attempt)
        setAttempt(submission)
        const result = await createBlast(
          scope,
          source.file,
          draft,
          submission.key,
          review.preview.sender_ref,
        )
        created(result.id)
      }
    })
  }

  return (
    <>
      <PageHeader
        title="Create Blast"
        description="Send a personalized message to each recipient on this device."
      />
      <Card>
        <ol className="flex flex-wrap gap-3 border-b px-4 pb-4 sm:gap-6">
          {steps.map((label, index) => (
            <li
              key={label}
              aria-current={index === step ? 'step' : undefined}
              className={cn(
                'flex items-center gap-1.5 text-xs font-medium sm:text-sm',
                index !== step && 'text-muted-foreground',
              )}
            >
              <span
                className={cn(
                  'grid size-6 place-items-center rounded-full text-xs',
                  index <= step ? 'bg-primary text-primary-foreground' : 'bg-muted',
                )}
              >
                {index < step ? <Check className="size-3.5" /> : index + 1}
              </span>
              {label}
            </li>
          ))}
        </ol>
        <CardContent>
          <fieldset disabled={busy} className="grid min-w-0 gap-5">
            {step === 0 && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="font-heading text-base font-semibold">Recipient list</h2>
                    <p className="text-muted-foreground max-w-lg">
                      Use a comma-separated UTF-8 CSV up to 10 MiB. Include one unique international
                      phone number per row, such as +12025550101. Extra columns become message
                      variables. Limits are 100,000 data rows, 256 columns and 256 KiB per record.
                    </p>
                  </div>
                  <Button variant="outline" asChild>
                    <a download="blast-template.csv" href={template}>
                      <Download />
                      Download CSV Template
                    </a>
                  </Button>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="recipients-csv">Recipients CSV</Label>
                  <Input
                    id="recipients-csv"
                    type="file"
                    accept=".csv"
                    onClick={(event) => {
                      event.currentTarget.value = ''
                    }}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) upload(file)
                    }}
                  />
                </div>
                {source && (
                  <div className="grid gap-3">
                    <p className="truncate font-medium">Checked · {source.file.name}</p>
                    <Counts preview={source.summary} />
                  </div>
                )}
                {busy && <p role="status">Checking recipients…</p>}
              </>
            )}
            {step === 1 && source && (
              <Compose draft={draft} patch={patch} variables={source.summary.variables} />
            )}
            {step === 2 && review && (
              <>
                <div className="space-y-1">
                  <h2 className="font-heading text-base font-semibold wrap-anywhere">
                    {draft.name}
                  </h2>
                  <p className="text-muted-foreground">
                    {draft.scheduled_at
                      ? new Intl.DateTimeFormat(undefined, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                          timeZone: draft.timezone,
                        }).format(new Date(draft.scheduled_at)) +
                        ' · ' +
                        draft.timezone
                      : 'Start now'}{' '}
                    · {draft.interval_seconds}s between attempts
                  </p>
                </div>
                <Counts preview={review.preview} showDuration />
                {review.preview.previews?.length > 0 && (
                  <div className="grid gap-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-medium">Message preview</h3>
                      {review.preview.valid > review.preview.previews.length && (
                        <span className="text-muted-foreground text-xs">
                          First {review.preview.previews.length} of{' '}
                          {review.preview.valid.toLocaleString()} valid recipients
                        </span>
                      )}
                    </div>
                    <MessagePreviews draft={draft} samples={review.preview.previews} />
                  </div>
                )}
                <p className="wrap-anywhere">
                  Sending from <strong>{scope.account}</strong>
                </p>
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="blast-consent"
                    checked={consent}
                    onCheckedChange={(value) => setConsent(value === true)}
                  />
                  <Label htmlFor="blast-consent">
                    I confirm that every recipient has agreed to receive this message.
                  </Label>
                </div>
              </>
            )}
          </fieldset>
          {(error || (step > 0 && expired)) && (
            <p role="alert" className="text-destructive mt-3 wrap-anywhere">
              {error || 'Choose a scheduled start in the future.'}
            </p>
          )}
        </CardContent>
        <CardFooter className="justify-between">
          <Button variant="outline" disabled={busy} onClick={back}>
            <ArrowLeft />
            {step === 0 ? 'Cancel' : 'Back'}
          </Button>
          <Button disabled={busy || !allowed} onClick={advance}>
            {busy ? <Loader2 className="animate-spin" /> : step === 2 ? <Send /> : null}
            {['Continue', 'Preview', 'Start Blast'][step]}
            {step !== 2 && !busy && <ArrowRight />}
          </Button>
        </CardFooter>
      </Card>
    </>
  )
}
