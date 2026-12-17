import { describe, expect, it } from 'vitest'
import {
  chatwootPayload,
  defaultInboxName,
  editInboxId,
  initialInboxSetup,
  usesAutoCreate,
  type ChatwootDraft,
} from '@/api/chatwoot'

const draft: ChatwootDraft = {
  url: ' https://chat.example.com ',
  accountId: '7',
  inboxId: '12',
  autoCreate: false,
  inboxName: 'Sales',
  token: ' token ',
  secret: '',
  removeSecret: false,
  enabled: true,
}

describe('chatwoot payload', () => {
  it('sends the inbox ID and no inbox name for manual setup', () => {
    expect(chatwootPayload(draft)).toEqual({
      chatwoot_url: 'https://chat.example.com',
      account_id: 7,
      inbox_id: 12,
      api_token: 'token',
      enabled: true,
      webhook_secret: undefined,
    })
  })

  it('asks GOWA to set up the inbox and leaves out the inbox ID', () => {
    const payload = chatwootPayload({ ...draft, autoCreate: true, inboxName: ' Sales ' })
    expect(payload).toMatchObject({ auto_create: true, inbox_name: 'Sales' })
    expect(payload).not.toHaveProperty('inbox_id')
  })

  it('lets GOWA pick the name when none is typed', () => {
    const payload = chatwootPayload({ ...draft, autoCreate: true, inboxName: '  ' })
    expect(payload.inbox_name).toBeUndefined()
  })

  it('keeps the secret rules of a manual save', () => {
    expect(chatwootPayload({ ...draft, autoCreate: true, secret: ' s ' }).webhook_secret).toBe('s')
    expect(
      chatwootPayload({ ...draft, autoCreate: true, secret: 's', removeSecret: true })
        .webhook_secret,
    ).toBe('')
  })
})

describe('default inbox name', () => {
  it('uses the paired number', () => {
    expect(defaultInboxName({ id: 'sales', jid: '6281234567890:12@s.whatsapp.net' })).toBe(
      'WhatsApp 6281234567890',
    )
  })

  it('falls back to the device ID before pairing', () => {
    expect(defaultInboxName({ id: 'sales' })).toBe('WhatsApp sales')
    expect(defaultInboxName({ id: 'sales', jid: '' })).toBe('WhatsApp sales')
  })
})

describe('inbox setup mode', () => {
  it('defaults a new draft to automatic setup where the server offers it', () => {
    expect(usesAutoCreate(initialInboxSetup(null), true)).toBe(true)
    expect(usesAutoCreate(initialInboxSetup(null), false)).toBe(false)
  })

  it('opens an existing config in manual mode with its inbox ID', () => {
    const setup = initialInboxSetup({ inbox_id: 12 })
    expect(setup.inboxId).toBe('12')
    expect(usesAutoCreate(setup, true)).toBe(false)
  })

  it('keeps a typed Inbox ID when the server gains automatic setup during editing', () => {
    // Older server: the form shows the Inbox ID field and the user fills it in.
    const setup = editInboxId(initialInboxSetup(null), '12')
    // A reconnect refreshes /app/info from an upgraded server before Save.
    const autoCreate = usesAutoCreate(setup, true)
    expect(autoCreate).toBe(false)
    const payload = chatwootPayload({ ...draft, inboxId: setup.inboxId, autoCreate })
    expect(payload.inbox_id).toBe(12)
    expect(payload).not.toHaveProperty('auto_create')
  })

  it('still lets the user switch to automatic setup after typing an ID', () => {
    const setup = { ...editInboxId(initialInboxSetup(null), '12'), choice: true }
    expect(usesAutoCreate(setup, true)).toBe(true)
  })
})
