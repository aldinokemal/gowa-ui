import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import type { ResponseData } from '@/api/types'
import { basicAuthHeader, toApiError, TransportGuardError } from '@/lib/api-error'
import { queryClient } from '@/lib/query-client'
import { hasBasicCredentials, useConnection } from '@/stores/connection'
import { useDeviceStore } from '@/stores/device'
import { refusesInsecureCredentials } from '@/lib/url'

export const http = axios.create({ timeout: 45_000 })

type GuardedConfig = InternalAxiosRequestConfig & { gowaConnectionId?: string | null }

function hasDeviceCredentials(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false
  if ('webhook_secret' in data && data.webhook_secret) return true
  // The response to a Device API key request carries the new secret.
  if ('scopes' in data) return true
  // Chatwoot config saves; automatic inbox setup needs an administrator token.
  if ('api_token' in data && typeof data.api_token === 'string' && data.api_token) return true
  if ('webhook_headers' in data && data.webhook_headers && Object.keys(data.webhook_headers).length)
    return true
  return 'proxy_url' in data && typeof data.proxy_url === 'string' && data.proxy_url.includes('@')
}

http.interceptors.request.use(
  (config) => {
    const { baseUrl, username, password, allowInsecureHttp, connectionId } =
      useConnection.getState()
    const hasCredentials =
      config.headers.has('Authorization') ||
      hasBasicCredentials(username, password) ||
      hasDeviceCredentials(config.data)
    if (baseUrl && refusesInsecureCredentials(baseUrl, hasCredentials, allowInsecureHttp)) {
      throw new TransportGuardError(
        'INSECURE_TRANSPORT',
        'Refusing to send credentials over insecure HTTP',
      )
    }
    const guarded = config as GuardedConfig
    guarded.baseURL = baseUrl ?? ''
    guarded.gowaConnectionId = connectionId
    if (username && password && !guarded.headers.Authorization) {
      guarded.headers.Authorization = basicAuthHeader(username, password)
    }
    const deviceId = useDeviceStore.getState().selectedDeviceId
    if (deviceId && !guarded.headers['X-Device-Id']) {
      guarded.headers['X-Device-Id'] = encodeURIComponent(deviceId)
    }
    return guarded
  },
  (error: unknown) => {
    throw error
  },
  { synchronous: true },
)

function assertResponseConnection(config: GuardedConfig) {
  if (config.gowaConnectionId !== useConnection.getState().connectionId) {
    throw new TransportGuardError(
      'STALE_CONNECTION',
      'Connection changed before the response arrived',
    )
  }
}

http.interceptors.response.use(
  (response: AxiosResponse) => {
    assertResponseConnection(response.config)
    return response
  },
  async (error: unknown) => {
    if (error instanceof TransportGuardError) return Promise.reject(error)
    // File downloads ask for a Blob, so gowa's JSON error envelope arrives as one too.
    if (error instanceof AxiosError && error.response?.data instanceof Blob) {
      try {
        error.response.data = JSON.parse(await error.response.data.text())
      } catch {
        // Not JSON (e.g. Basic Auth's plain "Unauthorized"); the status still applies.
      }
    }
    // A connection can change while a Blob error body is being read.
    if (error instanceof AxiosError && error.response) {
      assertResponseConnection(error.response.config)
    }
    const apiError = toApiError(error)
    // gowa also answers 401 AUTHENTICATION_ERROR when the selected device is not
    // connected or logged in; that says nothing about the dashboard's credentials.
    // A rejected Device API key belongs to one action, not the dashboard login.
    const usedBearer =
      error instanceof AxiosError &&
      String(error.config?.headers.Authorization).startsWith('Bearer ')
    if (apiError.status === 401 && apiError.code !== 'AUTHENTICATION_ERROR' && !usedBearer) {
      useConnection.getState().markUnauthorized()
    }
    // The device got an API key elsewhere. Refresh the registry so its pages say so.
    if (apiError.status === 403 && apiError.code === 'ACCESS_DENIED') {
      // Repeated refusals must not keep restarting a slow refresh.
      void queryClient.invalidateQueries({ queryKey: ['devices'] }, { cancelRefetch: false })
    }
    return Promise.reject(apiError)
  },
)

/** Unwrap the gowa envelope {code, message, results}. */
export async function results<T>(request: Promise<AxiosResponse<ResponseData<T>>>): Promise<T> {
  const response = await request
  return response.data.results as T
}

export async function envelope<T>(
  request: Promise<AxiosResponse<ResponseData<T>>>,
): Promise<ResponseData<T>> {
  const response = await request
  return response.data
}
