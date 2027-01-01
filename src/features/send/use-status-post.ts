import { useState } from 'react'
import { useAppInfo } from '@/hooks/use-app-info'
import { isStatus, JID_TYPES } from '@/lib/jid'
import { useRecipientJid, useRecipientStore } from '@/stores/recipient'

/**
 * The choices for a Status post: to the account's own Status, or to a group on
 * servers that support it. Each choice turns off once it no longer applies, so
 * returning to a recipient starts from off instead of reusing a choice made
 * before the switch was hidden.
 */
export function useStatusPost() {
  const ownStatus = useRecipientStore((state) => isStatus(state.recipient.type))
  const isGroup = useRecipientJid().endsWith(JID_TYPES.group)
  const canPostToGroup = useAppInfo().data?.group_status === true && isGroup
  const [asGroupStatus, setAsGroupStatus] = useState(false)
  const [allowReshare, setAllowReshare] = useState(false)
  const statusPost = ownStatus || (canPostToGroup && asGroupStatus)
  if (asGroupStatus && !canPostToGroup) {
    setAsGroupStatus(false)
    // Leaving for the account's own Status is a new audience, not the same post.
    setAllowReshare(false)
  }
  if (allowReshare && !statusPost) setAllowReshare(false)
  return {
    statusPost,
    canPostToGroup,
    asGroupStatus: canPostToGroup && asGroupStatus,
    setAsGroupStatus,
    allowReshare: statusPost && allowReshare,
    setAllowReshare,
  }
}
