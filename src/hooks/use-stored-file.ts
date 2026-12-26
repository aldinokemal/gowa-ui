import { useEffect, useState } from 'react'
import { fetchStoredFile } from '@/api/app'
import type { PairingSession } from '@/api/devices'
import { useAppInfo } from '@/hooks/use-app-info'
import { toApiError } from '@/lib/api-error'
import { rerootServerUrl } from '@/lib/url'
import { useConnection } from '@/stores/connection'

// Browser media elements cannot attach the dashboard's Authorization header.
// Keep direct links for public files and fetch protected files from our API only.
export function useStoredFile(
  file?: string,
  session?: PairingSession,
): { src?: string; error?: string } {
  const baseUrl = useConnection((state) => state.baseUrl)
  const connectionId = useConnection((state) => state.connectionId)
  const { data: info, isPending } = useAppInfo()
  const protectedFile = (session || info?.statics_require_auth) && file
  const [result, setResult] = useState<{
    file: string
    connectionId: string
    src?: string
    error?: string
  }>()

  useEffect(() => {
    if (!protectedFile || !connectionId) return
    const controller = new AbortController()
    const source = { file: protectedFile, connectionId }
    let url: string
    fetchStoredFile(protectedFile, info?.base_path ?? '', controller.signal, session).then(
      (data) => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(data)
        setResult({ ...source, src: url })
      },
      (err) => {
        if (!controller.signal.aborted) setResult({ ...source, error: toApiError(err).message })
      },
    )
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [protectedFile, info?.base_path, connectionId, session])

  if (!file || !baseUrl || isPending) return {}
  if (!protectedFile) return { src: rerootServerUrl(baseUrl, file, info?.base_path) }
  return result?.file === protectedFile && result.connectionId === connectionId ? result : {}
}
