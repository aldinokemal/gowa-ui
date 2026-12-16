import { describe, expect, it } from 'vitest'
import { chatwootPayload, defaultInboxName, type ChatwootDraft } from '@/api/chatwoot'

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
