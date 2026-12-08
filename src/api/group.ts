import type { Pagination, ResponseData } from '@/api/types'
import { listPage, type ListPage } from '@/lib/list-page'
import { envelope, http, results } from '@/lib/http'

export interface MyGroupParticipant {
  JID: string
  PhoneNumber: string
  LID?: string
  DisplayName?: string
  IsAdmin: boolean
  IsSuperAdmin: boolean
}

export interface MyGroup {
  jid: string
  name: string
  participant_count: number
  created_at: string
}

/** /group/info and the v9 joined-group list use whatsmeow field names. */
export interface GroupInfo {
  JID: string
  OwnerJID: string
  Name: string
  Topic?: string
  GroupCreated: string
  ParticipantCount: number
  Participants: MyGroupParticipant[]
  IsLocked?: boolean
  IsAnnounce?: boolean
  IsEphemeral?: boolean

  OwnerPN?: string
  NameSetAt?: string
  TopicSetAt?: string
  TopicDeleted?: boolean
  DisappearingTimer?: number
  IsIncognito?: boolean
  IsParent?: boolean
  LinkedParentJID?: string
  IsDefaultSubGroup?: boolean
  IsJoinApprovalRequired?: boolean
  AddressingMode?: string
  CreatorCountryCode?: string
  MemberAddMode?: string
  Suspended?: boolean
}

export interface GroupIdResult {
  group_id: string
}

export interface GroupParticipant {
  jid: string
  phone_number: string
  lid?: string
  display_name?: string
  is_admin: boolean
  is_super_admin: boolean
}

export interface GroupParticipantsResult {
  group_id: string
  name: string
  participants: GroupParticipant[] | null
}

export interface ParticipantRequestEntry {
  jid: string
  phone_number: string
  display_name?: string
  requested_at: string
}

export interface ParticipantStatus {
  participant: string
  status: string
  message: string
}

export interface GroupInfoFromLink {
  group_id: string
  name: string
  topic: string
  created_at: string
  participant_count: number
  is_locked: boolean
  is_announce: boolean
  is_ephemeral: boolean
  description: string
}

export interface GroupInviteLink {
  invite_link: string
  group_id: string
}

export interface SetGroupPhotoResult {
  picture_id: string
  message: string
}

export interface ParticipantsPayload {
  group_id: string
  participants: string[]
}

export async function listMyGroups(
  deviceId: string,
  offset: number,
  search = '',
): Promise<ListPage<MyGroup>> {
  const response = await results<{ data: (MyGroup | GroupInfo)[] | null; pagination?: Pagination }>(
    http.get('/user/my/groups', {
      params: { offset, ...(search && { search }) },
      headers: { 'X-Device-Id': encodeURIComponent(deviceId) },
    }),
  )
  const page = listPage(response.data, response.pagination)
  const groups = page.data.map((group) =>
    'jid' in group
      ? group
      : {
          jid: group.JID,
          name: group.Name,
          participant_count: group.Participants?.length || group.ParticipantCount || 0,
          created_at: group.GroupCreated,
        },
  )
  return { ...page, data: groups }
}

export function createGroup(payload: {
  title: string
  participants: string[]
}): Promise<GroupIdResult> {
  return results(http.post('/group', payload))
}

export function joinGroupWithLink(payload: { link: string }): Promise<GroupIdResult> {
  return results(http.post('/group/join-with-link', payload))
}

export async function leaveGroup(payload: { group_id: string }): Promise<void> {
  await http.post('/group/leave', payload)
}

export function getGroupInfo(groupId: string, deviceId: string): Promise<GroupInfo> {
  return results(
    http.get('/group/info', {
      params: { group_id: groupId },
      headers: { 'X-Device-Id': encodeURIComponent(deviceId) },
    }),
  )
}

export function getGroupInfoFromLink(payload: { link: string }): Promise<GroupInfoFromLink> {
  return results(http.get('/group/info-from-link', { params: payload }))
}

export async function listParticipants(
  groupId: string,
  deviceId: string,
  offset: number,
): Promise<ListPage<GroupParticipant>> {
  const response = await results<GroupParticipantsResult | ListPage<GroupParticipant>>(
    http.get('/group/participants', {
      params: { group_id: groupId, offset },
      headers: { 'X-Device-Id': encodeURIComponent(deviceId) },
    }),
  )
  return 'participants' in response
    ? listPage(response.participants)
    : listPage(response.data, response.pagination)
}

export async function exportParticipantsCsv(group_id: string): Promise<Blob> {
  const response = await http.get<Blob>('/group/participants/export', {
    params: { group_id },
    responseType: 'blob',
  })
  return response.data
}

export function addParticipants(payload: ParticipantsPayload): Promise<ParticipantStatus[]> {
  return results(http.post('/group/participants', payload))
}

export function removeParticipants(payload: ParticipantsPayload): Promise<ParticipantStatus[]> {
  return results(http.post('/group/participants/remove', payload))
}

export function promoteParticipants(payload: ParticipantsPayload): Promise<ParticipantStatus[]> {
  return results(http.post('/group/participants/promote', payload))
}

export function demoteParticipants(payload: ParticipantsPayload): Promise<ParticipantStatus[]> {
  return results(http.post('/group/participants/demote', payload))
}

export async function listParticipantRequests(
  groupId: string,
  deviceId: string,
  offset: number,
): Promise<ListPage<ParticipantRequestEntry>> {
  const response = await results<
    ParticipantRequestEntry[] | null | ListPage<ParticipantRequestEntry>
  >(
    http.get('/group/participant-requests', {
      params: { group_id: groupId, offset },
      headers: { 'X-Device-Id': encodeURIComponent(deviceId) },
    }),
  )
  return response === null || Array.isArray(response)
    ? listPage(response)
    : listPage(response.data, response.pagination)
}

export function approveParticipantRequests(
  payload: ParticipantsPayload,
): Promise<ParticipantStatus[]> {
  return results(http.post('/group/participant-requests/approve', payload))
}

export function rejectParticipantRequests(
  payload: ParticipantsPayload,
): Promise<ParticipantStatus[]> {
  return results(http.post('/group/participant-requests/reject', payload))
}

export function setGroupPhoto(payload: {
  group_id: string
  photo?: File
}): Promise<SetGroupPhotoResult> {
  const data = new FormData()
  data.append('group_id', payload.group_id)
  if (payload.photo) data.append('photo', payload.photo)
  return results(http.post('/group/photo', data))
}

export function setGroupName(payload: {
  group_id: string
  name: string
}): Promise<ResponseData<unknown>> {
  return envelope(http.post('/group/name', payload))
}

export function setGroupTopic(payload: {
  group_id: string
  topic: string
}): Promise<ResponseData<unknown>> {
  return envelope(http.post('/group/topic', payload))
}

export function setGroupLocked(payload: {
  group_id: string
  locked: boolean
}): Promise<ResponseData<unknown>> {
  return envelope(http.post('/group/locked', payload))
}

export function setGroupAnnounce(payload: {
  group_id: string
  announce: boolean
}): Promise<ResponseData<unknown>> {
  return envelope(http.post('/group/announce', payload))
}

export function getGroupInviteLink(payload: {
  group_id: string
  reset?: boolean
}): Promise<GroupInviteLink> {
  const params: Record<string, string | boolean> = { group_id: payload.group_id }
  if (payload.reset) params.reset = true
  return results(http.get('/group/invite-link', { params }))
}
