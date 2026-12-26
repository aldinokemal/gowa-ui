import type { DeviceStatus, LoginQr, PairCode, RegistryDevice } from '@/api/types'
import { http, results } from '@/lib/http'
import { listPage, type ListPage } from '@/lib/list-page'

export interface AddDevicePayload {
  device_id?: string
  webhook_url?: string
  webhook_secret?: string
  webhook_events?: string
  webhook_insecure_skip_verify?: boolean
  webhook_headers?: Record<string, string>
  /** socks5, http or https URL; carries credentials, so never log or persist it. */
  proxy_url?: string
}

const enc = encodeURIComponent

export async function listDevices(offset = 0): Promise<ListPage<RegistryDevice>> {
  const response = await results<RegistryDevice[] | ListPage<RegistryDevice> | null>(
    http.get('/devices', {
      params: { limit: 25, offset, include_sender_ref: true, include_api_key_scopes: true },
    }),
  )
  if (response === null || Array.isArray(response)) return listPage(response)
  if (!response?.pagination) throw new Error('Invalid pagination in device registry response')
  return listPage(response.data, response.pagination)
}

export async function addDevice(payload: AddDevicePayload): Promise<RegistryDevice> {
  return results(http.post('/devices', payload))
}

export async function removeDevice(deviceId: string): Promise<void> {
  await http.delete(`/devices/${enc(deviceId)}`)
}

/** In memory only for the lifetime of one protected pairing dialog. */
export interface PairingSession {
  deviceId: string
  connectionId: string | null
  apiKey: string
}

export function validateDeviceKey(apiKey: string) {
  if (!/^gowa_dev_[A-Za-z0-9_-]+$/.test(apiKey)) {
    throw new Error('Enter a device API key starting with gowa_dev_.')
  }
}

/** The clicked card may differ from the device selected in the top bar. */
export function sessionHeaders(deviceId: string, apiKey?: string) {
  const headers = { 'X-Device-Id': enc(deviceId) }
  if (apiKey === undefined) return headers
  validateDeviceKey(apiKey)
  return { ...headers, Authorization: `Bearer ${apiKey}` }
}

export async function loginDevice(deviceId: string, apiKey?: string): Promise<LoginQr> {
  return results(
    http.get(`/devices/${enc(deviceId)}/login`, { headers: sessionHeaders(deviceId, apiKey) }),
  )
}

export async function loginDeviceWithCode(
  deviceId: string,
  phone: string,
  useBody: boolean,
  apiKey?: string,
): Promise<PairCode> {
  const path = `/devices/${enc(deviceId)}/login/code`
  const headers = sessionHeaders(deviceId, apiKey)
  return results(
    useBody
      ? http.post(path, { phone }, { headers })
      : http.post(path, undefined, { headers, params: { phone } }),
  )
}

export async function logoutDevice(deviceId: string, apiKey?: string): Promise<void> {
  await http.post(`/devices/${enc(deviceId)}/logout`, undefined, {
    headers: sessionHeaders(deviceId, apiKey),
  })
}

export async function reconnectDevice(deviceId: string, apiKey?: string): Promise<void> {
  await http.post(`/devices/${enc(deviceId)}/reconnect`, undefined, {
    headers: sessionHeaders(deviceId, apiKey),
  })
}

export async function deviceStatus(deviceId: string): Promise<DeviceStatus> {
  return results(http.get(`/devices/${enc(deviceId)}/status`))
}

/** The server returns api_key once and stores only its hash: never log, cache or persist it. */
export interface IssuedDeviceApiKey {
  device_id: string
  api_key: string
  scopes: string[]
}

export async function generateDeviceApiKey(
  deviceId: string,
  scopes: string[],
): Promise<IssuedDeviceApiKey> {
  return results(http.post(`/devices/${enc(deviceId)}/api-key`, { scopes }))
}

export async function rotateDeviceApiKey(
  deviceId: string,
  scopes: string[],
): Promise<IssuedDeviceApiKey> {
  return results(http.post(`/devices/${enc(deviceId)}/api-key/rotate`, { scopes }))
}

export async function revokeDeviceApiKey(deviceId: string): Promise<void> {
  await http.delete(`/devices/${enc(deviceId)}/api-key`)
}

export interface DeviceWebhookConfig {
  device_id: string
  webhook_url: string
  /** New servers return only presence flags. Earlier servers return the values. */
  webhook_secret_set?: boolean
  webhook_headers_set?: boolean
  webhook_secret?: string
  webhook_events: string
  webhook_insecure_skip_verify: boolean
  /** Absent on servers before v10; null when none are set. */
  webhook_headers?: Record<string, string> | null
}

export interface UpdateDeviceWebhookPayload {
  /** Required on older servers. An empty string disables the webhook. */
  webhook_url?: string
  webhook_secret?: string
  webhook_events?: string
  webhook_insecure_skip_verify?: boolean
  /** On write-only servers, omit to keep existing headers or send {} to remove all. */
  webhook_headers?: Record<string, string>
}

export async function getDeviceWebhook(deviceId: string): Promise<DeviceWebhookConfig> {
  return results(http.get(`/devices/${enc(deviceId)}/webhook`))
}

export async function updateDeviceWebhook(
  deviceId: string,
  payload: UpdateDeviceWebhookPayload,
): Promise<DeviceWebhookConfig> {
  return results(http.patch(`/devices/${enc(deviceId)}/webhook`, payload))
}

/** Proxy URLs come back masked; an empty proxy_url means the device uses the global proxy. */
export interface DeviceProxySettings {
  device_id: string
  proxy_url: string
  effective_proxy_url: string
  reconnected: boolean
}

export interface DeviceProxyCheck {
  proxy_url: string
  reachable: boolean
  status_code?: number
  latency_ms: number
  error?: string
}

export async function getDeviceProxy(deviceId: string): Promise<DeviceProxySettings> {
  return results(http.get(`/devices/${enc(deviceId)}/proxy`))
}

/** An empty proxyUrl returns the device to the global WHATSAPP_PROXY. */
export async function setDeviceProxy(
  deviceId: string,
  proxyUrl: string,
): Promise<DeviceProxySettings> {
  return results(http.put(`/devices/${enc(deviceId)}/proxy`, { proxy_url: proxyUrl }))
}

/** Without proxyUrl the server checks the device's current proxy. */
export async function checkDeviceProxy(
  deviceId: string,
  proxyUrl?: string,
): Promise<DeviceProxyCheck> {
  return results(
    http.post(
      `/devices/${enc(deviceId)}/proxy/check`,
      proxyUrl ? { proxy_url: proxyUrl } : undefined,
    ),
  )
}
