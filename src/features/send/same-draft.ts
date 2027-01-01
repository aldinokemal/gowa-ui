/**
 * Whether the form still holds what was sent. Files compare by identity, which
 * JSON cannot do. Check it before clearing a form once a slow send finishes.
 */
export function sameDraft<T extends object>(sent: T, current: T): boolean {
  return (Object.keys(current) as (keyof T)[]).every((key) => Object.is(sent[key], current[key]))
}
