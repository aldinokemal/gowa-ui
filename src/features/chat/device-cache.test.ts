import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import {
  cacheLabelAssignment,
  chatListQueryKey,
  chatMessagesQueryKey,
  messageMediaQueryKey,
  pairedAccount,
  selectedChatForDevice,
} from '@/features/chat/device-scope'
import type { ChatInfo } from '@/api/chat'

async function fetchForTwoDevices(
  firstKey: readonly unknown[],
  secondKey: readonly unknown[],
): Promise<string> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })

  await client.fetchQuery({ queryKey: firstKey, queryFn: async () => 'device-a' })
  return client.fetchQuery({ queryKey: secondKey, queryFn: async () => 'device-b' })
}

describe('device-scoped chat query caching', () => {
  it('keeps both pages on the newly selected device after another device cached page 1', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    })
    const page = (deviceId: string, offset: number, name: string) =>
      client.fetchQuery({
        queryKey: chatListQueryKey(
          deviceId,
          { search: '', hasMedia: false, offset },
          'connection-a',
        ),
        queryFn: async () => [{ name }],
      })

    await page('device-a', 0, 'Device A contact')
    const deviceBPage1 = await page('device-b', 0, 'Device B recent contact')
    const deviceBPage2 = await page('device-b', 25, 'Device B older contact')

    expect([deviceBPage1, deviceBPage2]).toEqual([
      [{ name: 'Device B recent contact' }],
      [{ name: 'Device B older contact' }],
    ])
  })

  it('keeps filtered chats separate from all chats and other labels', () => {
    const filters = { search: '', hasMedia: false, offset: 0 }
    const key = (labelId?: string) => chatListQueryKey('a', { ...filters, labelId }, 'server')
    expect(key('1')).not.toEqual(key())
    expect(key('1')).not.toEqual(key('2'))
  })

  it('retains accepted label changes in both caches if refreshing fails', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const chat = { jid: '123@lid', labels: ['1'] }
    const other = { jid: '456@lid' }
    const list = (device: string, connection: string) =>
      chatListQueryKey(device, { search: '', hasMedia: false, offset: 25 }, connection)
    const current = list('a', 'server')
    const sibling = list('b', 'server')
    const remote = list('a', 'other')
    const messages = chatMessagesQueryKey(
      'a',
      chat.jid,
      { search: '', mediaOnly: false, offset: 0 },
      'server',
    )
    for (const key of [current, sibling, remote]) client.setQueryData(key, { data: [chat, other] })
    client.setQueryData(messages, { chat_info: chat })
    for (const labeled of [true, false]) {
      cacheLabelAssignment(client, 'a', 'server', { chat_jid: chat.jid, label_id: '2', labeled })
      for (const queryKey of [current, messages]) {
        await expect(
          client.fetchQuery({
            queryKey,
            queryFn: async () => {
              throw new Error('offline')
            },
          }),
        ).rejects.toThrow('offline')
      }
      const updated = { ...chat, labels: labeled ? ['1', '2'] : ['1'] }
      expect(client.getQueryData(current)).toEqual({ data: [updated, other] })
      expect(client.getQueryData(messages)).toEqual({ chat_info: updated })
      expect(client.getQueryData(sibling)).toEqual({ data: [chat, other] })
      expect(client.getQueryData(remote)).toEqual({ data: [chat, other] })
    }
  })

  it('does not reuse chat messages from another device', async () => {
    const filters = { search: '', mediaOnly: false, offset: 0 }

    const result = await fetchForTwoDevices(
      chatMessagesQueryKey('device-a', '628123@s.whatsapp.net', filters, 'connection-a'),
      chatMessagesQueryKey('device-b', '628123@s.whatsapp.net', filters, 'connection-a'),
    )

    expect(result).toBe('device-b')
  })

  it('does not reuse downloaded media from another device', async () => {
    const result = await fetchForTwoDevices(
      messageMediaQueryKey('device-a', 'message-1', '628123@s.whatsapp.net', 'connection-a'),
      messageMediaQueryKey('device-b', 'message-1', '628123@s.whatsapp.net', 'connection-a'),
    )

    expect(result).toBe('device-b')
  })

  it('does not reuse chats cached for the same device on another connection', async () => {
    const filters = { search: '', hasMedia: false, offset: 0 }
    const result = await fetchForTwoDevices(
      chatListQueryKey('device-a', filters, 'connection-a'),
      chatListQueryKey('device-a', filters, 'connection-b'),
    )

    expect(result).toBe('device-b')
  })
})

describe('device-scoped chat selection', () => {
  it('hides the previous device selection immediately after switching devices', () => {
    const chat = { jid: '628123@s.whatsapp.net', name: 'Alice' } as ChatInfo

    expect(selectedChatForDevice({ deviceId: 'device-a', chat }, 'device-b')).toBeNull()
    expect(selectedChatForDevice({ deviceId: 'device-a', chat }, 'device-a')).toBe(chat)
  })
})

it('requires a connected account on the exact slot before deleting a chat', () => {
  const status = {
    device_id: 'a',
    is_connected: true,
    is_logged_in: true,
    jid: '123@s.whatsapp.net',
  }
  expect(pairedAccount('a', status)).toBe(status.jid)
  expect(pairedAccount('b', status)).toBeNull()
  expect(pairedAccount('a', { ...status, is_connected: false })).toBeNull()
  expect(pairedAccount('a', { ...status, is_logged_in: false })).toBeNull()
  expect(pairedAccount('a', { ...status, jid: ' ' })).toBeNull()
  expect(pairedAccount('a', { ...status, jid: undefined })).toBeNull()
})
