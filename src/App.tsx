import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Navigate, Route, Routes } from 'react-router-dom'
import { toast } from 'sonner'
import { AppShell } from '@/components/layout/app-shell'
import { LockedDeviceRoute } from '@/hooks/use-device-guard'
import { forgetRemovedDevice, useDevices, useSelectedDeviceLocked } from '@/hooks/use-devices'
import { onWsEvent } from '@/lib/events'
import { wsClient } from '@/lib/ws'
import { useConnection } from '@/stores/connection'
import { useDeviceStore } from '@/stores/device'
import AccountPage from '@/pages/account'
import ChatsPage from '@/pages/chats'
import ConnectPage from '@/pages/connect'
import DashboardPage from '@/pages/dashboard'
import GroupsPage from '@/pages/groups'
import MessagingPage from '@/pages/messaging'
import MiscPage from '@/pages/misc'
import SettingsPage from '@/pages/settings'
import BlastPage from '@/pages/blast'
import ScheduledPage from '@/pages/scheduled'

function useBootstrap() {
  const queryClient = useQueryClient()

  useEffect(() => {
    void useConnection.getState().boot()
  }, [])

  useEffect(() => {
    wsClient.sync()
    const unsubscribeConnection = useConnection.subscribe(() => wsClient.sync())
    const unsubscribeDevice = useDeviceStore.subscribe(() => wsClient.sync())
    return () => {
      unsubscribeConnection()
      unsubscribeDevice()
      wsClient.stop()
    }
  }, [])

  const locked = !!useSelectedDeviceLocked()
  // The lock stops the socket, so nothing else reports a key revoked elsewhere.
  useDevices(locked && 15_000)
  useEffect(() => {
    wsClient.setLocked(locked)
  }, [locked])

  useEffect(
    () =>
      onWsEvent((event) => {
        switch (event.code) {
          case 'LOGIN_SUCCESS':
          case 'LIST_DEVICES':
          case 'DEVICE_LOGGED_OUT':
            void queryClient.invalidateQueries({ queryKey: ['devices'] })
            break
          case 'DEVICE_STREAM_REPLACED':
          case 'DEVICE_TEMPORARY_BAN':
          case 'DEVICE_REACHOUT_TIMELOCK': {
            void queryClient.invalidateQueries({ queryKey: ['devices'] })
            const deviceId = (event.result as { device_id?: string } | null)?.device_id
            toast.warning(deviceId ? `${deviceId}: ${event.message}` : event.message)
            break
          }
          case 'DEVICE_REMOVED': {
            const removed = (event.result as { device_id?: string } | null)?.device_id
            forgetRemovedDevice(queryClient, removed)
            break
          }
          default:
            break
        }
      }),
    [queryClient],
  )
}

function App() {
  useBootstrap()

  return (
    <Routes>
      <Route path="/connect" element={<ConnectPage />} />
      <Route element={<AppShell />}>
        <Route path="/" element={<DashboardPage />} />
        <Route element={<LockedDeviceRoute />}>
          <Route path="/messaging" element={<MessagingPage />} />
          <Route path="/scheduled" element={<ScheduledPage />} />
          <Route path="/blast" element={<BlastPage />} />
          <Route path="/groups" element={<GroupsPage />} />
          <Route path="/chats" element={<ChatsPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/misc" element={<MiscPage />} />
        </Route>
        <Route path="/send" element={<Navigate to="/messaging" replace />} />
        <Route path="/messages" element={<Navigate to="/messaging" replace />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
