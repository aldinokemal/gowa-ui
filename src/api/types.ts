export interface ResponseData<T> {
  code: string
  message: string
  results?: T
}

export interface Pagination {
  limit: number
  offset: number
  total: number
}

export interface ApiError {
  status: number
  code: string
  message: string
}

export type DeviceState = 'disconnected' | 'connecting' | 'connected' | 'logged_in'

export interface RegistryDevice {
  id: string
  phone_number?: string
  display_name?: string
  state: DeviceState
  jid?: string
  /** Opaque Blast sender identity. Absent for unpaired devices and older servers. */
  sender_ref?: string
  /** Scopes of the active Device API key. Absent without a key and on older servers. */
  api_key_scopes?: string[]
  created_at: string
}

export interface AppInfo {
  version: string
  os: string
  base_path: string
  /** Older servers serve stored files publicly. */
  statics_require_auth?: boolean
  max_file_size: number
  max_video_size: number
  max_image_size: number
  chatwoot_enabled: boolean
  /**
   * Device Chatwoot configs can use auto_create in place of inbox_id: false without a public
   * CHATWOOT_WEBHOOK_URL, absent on older servers. Unrelated to the CHATWOOT_AUTO_CREATE setting.
   */
  chatwoot_device_auto_create?: boolean
  /** Absent on servers that predate the scheduler, so the UI hides it there. */
  scheduled_sends?: boolean
  blast_sends?: boolean
  profile_about?: boolean
  remove_avatar?: boolean
  newsletter_management?: boolean
  group_membership_settings?: boolean
  poll_vote?: boolean
  chat_mute?: boolean
  delete_chat?: boolean
  labels?: boolean
  status_styling?: boolean
  video_note?: boolean
  group_status?: boolean
  custom_link_preview?: boolean
  /** v10: devices accept their own proxy. v9 silently drops proxy_url. */
  device_proxy?: boolean
  /** Administrators can issue Device API keys: true needs Basic Auth and protected statics. */
  device_api_keys?: boolean
  /** v10: device webhooks accept custom headers and several comma-separated URLs. */
  webhook_headers?: boolean
  /** Pairing accepts the phone number in JSON, keeping it out of URLs. */
  login_code_body?: boolean
  voip?: {
    enabled: boolean
    available: boolean
    state:
      | 'disabled'
      | 'checking'
      | 'downloading'
      | 'available'
      | 'unavailable'
      | 'incompatible'
      | 'failed'
    version?: string
  }
  /** Manual 1:1 calling with browser audio. */
  voice_calls?: boolean
  /** Experimental 1:1 video with browser audio and H.264. */
  video_calls?: boolean
  /** Optional playback and recording controls on a voice call. */
  call_media?: boolean
}

export interface LoginQr {
  device_id: string
  qr_link: string
  qr_duration: number
}

export interface PairCode {
  device_id: string
  pair_code: string
}

export interface DeviceStatus {
  device_id: string
  jid?: string
  /** False can also mean the account has no Business metadata or is logged out. */
  is_business?: boolean
  is_connected: boolean
  is_logged_in: boolean
}
