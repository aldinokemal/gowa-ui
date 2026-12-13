import type { Blast, BlastDraft, BlastPreview } from '@/api/blast'

export interface Review {
  draft: BlastDraft
  preview: BlastPreview
}

export function isActive(blast: Pick<Blast, 'status' | 'sending'>) {
  return blast.status === 'running' || blast.status === 'queued' || blast.sending > 0
}

// Empty filters can gain rows, and another operator can resume a paused blast.
export function pollInterval(
  blasts: Pick<Blast, 'status' | 'sending'>[],
  id: string | undefined,
  status: string,
) {
  if (blasts.some(isActive) || (!id && (status === 'queued' || status === 'running'))) return 2000
  if (!id || blasts[0]?.status === 'paused') return 10000
  return false
}

export interface Attempt {
  draft: BlastDraft
  key: string
}

export function attemptFor(draft: BlastDraft, previous?: Attempt): Attempt {
  if (previous?.draft === draft) return previous
  return { draft, key: crypto.getRandomValues(new Uint32Array(4)).join('-') }
}

export function insertVariable(value: string, start: number, end: number, variable: string) {
  const tag = '{{' + variable + '}}'
  return { value: value.slice(0, start) + tag + value.slice(end), cursor: start + tag.length }
}

export function validRows(preview: BlastPreview) {
  return (
    preview.valid > 0 &&
    preview.total === preview.valid &&
    preview.invalid === 0 &&
    !preview.errors?.length
  )
}

export function canStart(draft: BlastDraft, review: Review, consent: boolean, attempt?: Attempt) {
  return (
    consent &&
    draft === review.draft &&
    validRows(review.preview) &&
    review.preview.previews?.length > 0 &&
    (attempt?.draft === draft || !draft.scheduled_at || Date.parse(draft.scheduled_at) > Date.now())
  )
}
