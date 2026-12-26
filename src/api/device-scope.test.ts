import type { AxiosAdapter, AxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getChatMessages as currentGetChatMessages,
  listChats as currentListChats,
  type ChatMessagesParams,
  type ListChatsParams,
} from '@/api/chat'
import { loginDevice, loginDeviceWithCode, logoutDevice, reconnectDevice } from '@/api/devices'
import { downloadMedia as currentDownloadMedia } from '@/api/message'
import { http } from '@/lib/http'
import { useConnection } from '@/stores/connection'
import { useDeviceStore } from '@/stores/device'

type DeviceScopedListChats = (params: ListChatsParams, deviceId: string) => Promise<unknown>
type DeviceScopedGetChatMessages = (
  chatJid: string,
  params: ChatMessagesParams,
  deviceId: string,
) => Promise<unknown>
type DeviceScopedDownloadMedia = (
  messageId: string,
  phone: string,
  deviceId: string,
) => Promise<unknown>

const listChats = currentListChats as DeviceScopedListChats
const getChatMessages = currentGetChatMessages as DeviceScopedGetChatMessages
const downloadMedia = currentDownloadMedia as DeviceScopedDownloadMedia

describe('device-scoped API requests', () => {
  let originalAdapter: AxiosRequestConfig['adapter']
  let capturedConfig: AxiosRequestConfig | undefined

  beforeEach(() => {
    originalAdapter = http.defaults.adapter
    capturedConfig = undefined

    const adapter: AxiosAdapter = async (config) => {
      capturedConfig = config
      return {
        data: { code: 'SUCCESS', message: 'ok', results: {} },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    http.defaults.adapter = adapter
  })

  afterEach(() => {
    http.defaults.adapter = originalAdapter
    vi.restoreAllMocks()
  })

  it.each([
    ['chat list', () => listChats({ limit: 25, offset: 0 }, 'device-a/slot')],
    [
      'chat messages',
      () => getChatMessages('628123@s.whatsapp.net', { limit: 30, offset: 0 }, 'device-a/slot'),
    ],
    ['media download', () => downloadMedia('message-1', '628123@s.whatsapp.net', 'device-a/slot')],
  ])('binds the %s request to its query device', async (_name, request) => {
    await request()

    expect(capturedConfig?.headers?.['X-Device-Id']).toBe('device-a%2Fslot')
  })

  const id = 'sales +1'
  const key = 'gowa_dev_fixture'
  it.each([
    ['get', 'login', () => loginDevice(id, key)],
    ['post', 'login/code', () => loginDeviceWithCode(id, '15550000001', true, key)],
    ['post', 'logout', () => logoutDevice(id, key)],
    ['post', 'reconnect', () => reconnectDevice(id, key)],
  ])('uses the clicked device and its key only for %s %s', async (method, path, request) => {
    vi.spyOn(useDeviceStore, 'getState').mockReturnValue({
      selectedDeviceId: 'other',
      selectDevice: vi.fn(),
    })
    vi.spyOn(useConnection, 'getState').mockReturnValue({
      ...useConnection.getState(),
      baseUrl: 'https://api.example',
      username: 'admin',
      password: 'fixture',
      connectionId: 'conn',
    })

    await request()
    expect(capturedConfig?.method).toBe(method)
    expect(capturedConfig?.url).toBe(`/devices/sales%20%2B1/${path}`)
    expect(capturedConfig?.headers?.['X-Device-Id']).toBe('sales%20%2B1')
    expect(capturedConfig?.headers?.Authorization).toBe(`Bearer ${key}`)
    expect(capturedConfig?.params).toBeUndefined()
    expect(capturedConfig?.data).toBe(
      path === 'login/code' ? JSON.stringify({ phone: '15550000001' }) : undefined,
    )

    await reconnectDevice('other')
    expect(capturedConfig?.headers?.Authorization).toBe('Basic ' + btoa('admin:fixture'))
    expect(capturedConfig?.headers?.['X-Device-Id']).toBe('other')
  })
})
