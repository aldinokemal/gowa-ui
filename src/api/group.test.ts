import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  exportParticipantsCsv,
  getGroupInfo,
  listMyGroups,
  listParticipantRequests,
  listParticipants,
} from '@/api/group'
import { http } from '@/lib/http'
import { nextListOffset } from '@/lib/list-page'

const device = 'office/b'
const group = '123@g.us'
const firstMember = { jid: '42@lid', phone_number: '62812', is_admin: true, is_super_admin: false }
const request = { jid: '99@lid', requested_at: '2026-01-01T00:00:00Z', phone_number: '62813' }
const paging = { limit: 25, offset: 25, total: 26 }

function reply(body: unknown) {
  return vi.spyOn(http, 'get').mockResolvedValue({ data: { results: body } })
}

afterEach(() => vi.restoreAllMocks())

describe('group lists on v9 and v10', () => {
  it('maps a complete v9 group roster to a summary and finishes after one page', async () => {
    reply({
      data: [{ JID: group, Name: 'Office', GroupCreated: '2026', Participants: [firstMember] }],
    })
    const page = await listMyGroups(device, 0)
    expect(page.data).toEqual([
      { jid: group, name: 'Office', created_at: '2026', participant_count: 1 },
    ])
    expect(nextListOffset(page)).toBeUndefined()
  })

  it('sends server search and the requested offset on the same device and retains the v10 page', async () => {
    const row = { jid: group, name: 'Office', created_at: '2026', participant_count: 17 }
    const get = reply({ data: [row], pagination: paging })
    expect(await listMyGroups(device, 25, 'Office')).toEqual({ data: [row], pagination: paging })
    expect(get).toHaveBeenCalledWith('/user/my/groups', {
      params: { search: 'Office', limit: 25, offset: 25 },
      headers: { 'X-Device-Id': 'office%2Fb' },
    })
  })

  it('accepts both participant payloads and the v9 empty roster', async () => {
    const get = reply({ participants: [firstMember], group_id: group, name: 'Office' })
    expect(await listParticipants(group, device, 0)).toEqual({ data: [firstMember] })
    get.mockResolvedValueOnce({ data: { results: { participants: null, group_id: group } } })
    expect((await listParticipants(group, device, 0)).data).toEqual([])
    get.mockResolvedValueOnce({
      data: { results: { data: [firstMember], pagination: paging, group_id: group } },
    })
    expect(await listParticipants(group, device, 25)).toEqual({
      data: [firstMember],
      pagination: paging,
    })
    expect(get).toHaveBeenLastCalledWith('/group/participants', {
      params: { group_id: group, limit: 25, offset: 25 },
      headers: { 'X-Device-Id': 'office%2Fb' },
    })
  })

  it('reads v9 join requests as an array and v10 requests as a page', async () => {
    const get = reply([request])
    expect(await listParticipantRequests(group, device, 0)).toEqual({ data: [request] })
    get.mockResolvedValueOnce({ data: { results: { data: [request], pagination: paging } } })
    expect(await listParticipantRequests(group, device, 25)).toEqual({
      data: [request],
      pagination: paging,
    })
    expect(get).toHaveBeenLastCalledWith('/group/participant-requests', {
      params: { group_id: group, limit: 25, offset: 25 },
      headers: { 'X-Device-Id': 'office%2Fb' },
    })
  })

  it('keeps detail fields and exports the whole group independently of paging', async () => {
    const get = reply({ JID: group, Topic: 'Current topic', IsLocked: true, IsAnnounce: true })
    expect(await getGroupInfo(group, device)).toMatchObject({
      jid: group,
      topic: 'Current topic',
      is_locked: true,
      is_announce: true,
    })
    const csv = new Blob(['participants'])
    get.mockResolvedValueOnce({ data: csv })
    expect(await exportParticipantsCsv(group)).toBe(csv)
    expect(get).toHaveBeenLastCalledWith('/group/participants/export', {
      params: { group_id: group },
      responseType: 'blob',
    })
  })
})

describe('group info across server versions', () => {
  afterEach(() => vi.restoreAllMocks())

  it('passes a version 10 summary through unchanged', async () => {
    const v10 = {
      jid: group,
      name: 'Team',
      created_at: '2026-01-01T00:00:00Z',
      participant_count: 26,
      admin_count: 2,
      is_locked: true,
    }
    reply(v10)
    expect(await getGroupInfo(group, device)).toEqual(v10)
  })

  it('maps a version 9 whatsmeow struct to the same fields', async () => {
    reply({
      JID: group,
      Name: 'Team',
      OwnerJID: '62811@s.whatsapp.net',
      GroupCreated: '2026-01-01T00:00:00Z',
      IsLocked: true,
      Suspended: true,
      Participants: [
        { JID: '62811@s.whatsapp.net', PhoneNumber: '62811', IsAdmin: false, IsSuperAdmin: true },
        { JID: '62812@s.whatsapp.net', PhoneNumber: '62812', IsAdmin: true, IsSuperAdmin: false },
        { JID: '62813@s.whatsapp.net', PhoneNumber: '62813', IsAdmin: false, IsSuperAdmin: false },
      ],
    })
    const info = await getGroupInfo(group, device)
    expect(info).toMatchObject({
      jid: group,
      name: 'Team',
      owner_jid: '62811@s.whatsapp.net',
      created_at: '2026-01-01T00:00:00Z',
      participant_count: 3,
      admin_count: 2,
      is_locked: true,
      is_suspended: true,
    })
    expect(info).not.toHaveProperty('Participants')
  })

  it('leaves the admin count unknown when a version 9 group has no member list', async () => {
    reply({ JID: group, Name: 'Team', GroupCreated: '2026-01-01T00:00:00Z', ParticipantCount: 40 })
    const info = await getGroupInfo(group, device)
    expect(info.participant_count).toBe(40)
    expect(info.admin_count).toBeUndefined()
  })
})
