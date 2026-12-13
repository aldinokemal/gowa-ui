export type WsEventCode =
  | 'LOGIN_SUCCESS'
  | 'CALL_INCOMING'
  | 'LIST_DEVICES'
  | 'DEVICE_REMOVED'
  | 'DEVICE_LOGGED_OUT'
  | 'DEVICE_STREAM_REPLACED'
  | 'DEVICE_TEMPORARY_BAN'
  | 'DEVICE_REACHOUT_TIMELOCK'
  | 'PASSKEY_REQUEST'
  | 'PASSKEY_CONFIRMATION'
  | 'PASSKEY_ERROR'
  | 'DEVICE_WEBHOOK_UPDATED'
  | 'DEVICE_WEBHOOK_CONFIG_UPDATED'

export interface WsEvent {
  code: WsEventCode
  message: string
  result: unknown
}

type Handler = (event: WsEvent) => void

const handlers = new Set<Handler>()

export function onWsEvent(handler: Handler): () => void {
  handlers.add(handler)
  return () => handlers.delete(handler)
}

export function emitWsEvent(event: WsEvent): void {
  for (const handler of handlers) handler(event)
}
