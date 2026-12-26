import type { AppInfo } from '@/api/types'
import { sessionHeaders, type PairingSession } from '@/api/devices'
import { toApiError } from '@/lib/api-error'
import { assertActiveConnection } from '@/lib/connection-guard'
import { http, results } from '@/lib/http'
import { rerootServerUrl } from '@/lib/url'

export async function appInfo(): Promise<AppInfo> {
  return results(http.get('/app/info'))
}

export async function fetchStoredFile(
  file: string,
  basePath: string,
  signal: AbortSignal,
  session?: PairingSession,
) {
  // Only pass a relative path to the authenticated client, even for absolute qr_link values.
  const path = rerootServerUrl('', file, basePath)
  if (!path.startsWith('/statics/')) throw new Error('Invalid stored file path')
  if (session) {
    assertActiveConnection(session.connectionId)
    if (!path.startsWith('/statics/qrcode/')) throw new Error('Invalid pairing QR path')
  }
  const response = await http.get<Blob>(path, {
    responseType: 'blob',
    signal,
    headers: session && sessionHeaders(session.deviceId, session.apiKey),
  })
  return response.data
}

export interface AppMetrics {
  version: string
  session_store: 'sqlite' | 'postgres'
  devices: { total: number; logged_in: number; connected: number }
  system: {
    started_at: string
    uptime_seconds: number
    go_version: string
    /** Null fields are unknown on this platform (or unlimited, for the container limit). */
    cpu_seconds: number | null
    memory: {
      heap_alloc_bytes: number
      runtime_sys_bytes: number
      process_rss_bytes: number | null
      container_bytes: number | null
      container_limit_bytes: number | null
      goroutines: number
      gc_cycles: number
    }
    folders: Record<string, { bytes: number; files: number }>
    filesystem: { total_bytes: number | null; free_bytes: number | null }
  }
}

export async function appMetrics(): Promise<AppMetrics> {
  return results(http.get('/app/metrics'))
}

export async function passkeyConfirm(deviceId: string): Promise<void> {
  try {
    // The header keeps v9's device middleware from rejecting the probe before its 404.
    await http.post(`/devices/${encodeURIComponent(deviceId)}/passkey/confirm`, undefined, {
      headers: { 'X-Device-Id': encodeURIComponent(deviceId) },
    })
  } catch (error) {
    // v9 servers have only the header-scoped route.
    if (toApiError(error).status !== 404) throw error
    await http.post('/app/passkey/confirm', undefined, {
      headers: { 'X-Device-Id': encodeURIComponent(deviceId) },
    })
  }
}
