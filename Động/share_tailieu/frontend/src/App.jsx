import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  api,
  formatTime,
  guestUser,
  lastPreview,
  loadActiveRoom,
  loadUser,
  readMsgCache,
  saveActiveRoom,
  saveToken,
  saveUser,
  uploadFile,
  writeMsgCache,
} from './api'
import { CallOverlay, MeetingLayer, callMeetingId, guestPeerId, newCallId, roomMeetingId } from './meet'
import { FORUM_SUBJECTS, ForumView } from './ForumView'
import {
  ChatMediaDrawer,
  MediaPreviewModal,
  MessageAttachment,
  MessageContextMenu,
  MessageDetailModal,
  SavedMessagesModal,
  ShareMessageModal,
  copyImageToClipboard,
  downloadAttachment,
  getDownloadUrl,
  inferPickedFileMeta,
  isDownloadableAttachment,
  isImageAttachment,
  isVideoAttachment,
  stabilizePickedFile,
} from './chatExtras'
import {
  AddFriendModal,
  AuthModal,
  BankAccountsManageModal,
  BankLogo,
  BankQuickSend,
  ComposerMorePop,
  ContactCardPop,
  CreateGroupModal,
  CreatePostModal,
  EmojiPickerPop,
  FormatTextPop,
  insertAtCursor,
  JoinGroupModal,
  ProfileModal,
  QuickReplyPop,
  ScreenshotCapture,
  ScreenshotMenuPop,
  ToastHost,
  useToasts,
  wrapTextareaSelection,
} from './modals'

const TABS = [
  { id: 'chat', icon: 'fa-comment-dots', label: 'Tin nhắn' },
  { id: 'contacts', icon: 'fa-address-book', label: 'Danh bạ' },
  { id: 'forum', icon: 'fa-newspaper', label: 'Diễn đàn' },
  { id: 'me', icon: 'fa-user', label: 'Tôi' },
]

function useIsMobile(bp = 768) {
  const [mobile, setMobile] = useState(() => window.innerWidth <= bp)
  useEffect(() => {
    const onResize = () => setMobile(window.innerWidth <= bp)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [bp])
  return mobile
}

function isGuest(u) {
  return !u || u.role === 'guest' || !u.email
}

const MEET_SESSION_KEY = 'edushare_active_meet'
const MEET_SESSION_TTL_MS = 10 * 60 * 1000

function readMeetSession() {
  try {
    const raw = sessionStorage.getItem(MEET_SESSION_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    if (!saved?.id || Date.now() - (saved.savedAt || 0) > MEET_SESSION_TTL_MS) {
      sessionStorage.removeItem(MEET_SESSION_KEY)
      return null
    }
    return saved
  } catch {
    return null
  }
}

function writeMeetSession(m) {
  try {
    if (!m?.id) {
      sessionStorage.removeItem(MEET_SESSION_KEY)
      return
    }
    sessionStorage.setItem(MEET_SESSION_KEY, JSON.stringify({ ...m, savedAt: Date.now() }))
  } catch {
    /* ignore */
  }
}

function clearMeetSession() {
  try {
    sessionStorage.removeItem(MEET_SESSION_KEY)
  } catch {
    /* ignore */
  }
}

const RING_TIMEOUT_MS = 45000
const ROOM_MEETING_REPOST_MS = 30 * 60 * 1000

function peerEmailOf(room, meEmail) {
  if (!room) return ''
  if (room.other_user_email) return room.other_user_email.toLowerCase()
  const me = (meEmail || '').toLowerCase()
  const fromMembers = (room.members || []).map((m) => (m.email || '').toLowerCase()).find((e) => e && e !== me)
  if (fromMembers) return fromMembers
  const pair = String(room.id || '').replace(/^dm_/, '').split('__')
  return (pair.find((e) => e && e.toLowerCase() !== me) || '').toLowerCase()
}

function renderBubbleText(raw) {
  const text = String(raw || '')
  if (!text) return null
  const parts = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g
  let last = 0
  let m
  let key = 0
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const token = m[0]
    if (token.startsWith('**')) parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>)
    else if (token.startsWith('*')) parts.push(<em key={key++}>{token.slice(1, -1)}</em>)
    else parts.push(<code key={key++}>{token.slice(1, -1)}</code>)
    last = m.index + token.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts.map((p, i) => (typeof p === 'string' ? <span key={`t${i}`}>{p}</span> : p))
}

function MessageList({
  messages,
  meEmail,
  multiSelectMode,
  selectedMsgIds,
  onToggleSelect,
  onContextMenu,
  onJoinMeeting,
  onCopy,
  onOpenContact,
  onPreview,
  onDownload,
  onShare,
  onJumpToMsg,
}) {
  const endRef = useRef(null)
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  return (
    <div className="messages">
      {messages.map((m) => {
        const mine = (m.sender_email || '').toLowerCase() === (meEmail || '').toLowerCase()
        const att = m.attachment
        const isRecalled = Boolean(m.is_recalled || m.text === 'Tin nhắn đã được thu hồi')
        const isSelected = Boolean(multiSelectMode && selectedMsgIds?.includes(m.id))
        const canMenu = m.status !== 'sending' && m.status !== 'failed'

        const reactionCounts = {}
        if (!isRecalled && Array.isArray(m.reactions)) {
          m.reactions.forEach((r) => {
            if (r?.emoji) reactionCounts[r.emoji] = (reactionCounts[r.emoji] || 0) + 1
          })
        }
        const reactionEntries = Object.entries(reactionCounts)

        return (
          <div
            id={`msg-row-${m.id}`}
            className={`msg-row ${mine ? 'out' : 'in'} ${isSelected ? 'selected-row' : ''}`}
            key={m.id}
            onContextMenu={(e) => {
              if (!canMenu) return
              e.preventDefault()
              onContextMenu?.(e.clientX, e.clientY, m)
            }}
            onClick={() => {
              if (multiSelectMode && canMenu) onToggleSelect?.(m.id)
            }}
          >
            {multiSelectMode ? (
              <input
                type="checkbox"
                className="msg-select-cb"
                checked={isSelected}
                onChange={() => onToggleSelect?.(m.id)}
                onClick={(e) => e.stopPropagation()}
              />
            ) : null}
            {!mine ? (
              <img className="msg-ava" src={m.sender_avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.sender_email || 'u'}`} alt="" />
            ) : null}
            <div className="msg-col">
              {!mine ? <div className="msg-name">{m.sender_name}</div> : null}
              {isRecalled ? (
                <div className="bubble msg-recalled">
                  <i className="fa-solid fa-rotate-left" /> Tin nhắn đã được thu hồi
                </div>
              ) : (
                <>
                  {m.text || m.reply_to ? (
                    <div className="bubble">
                      {m.reply_to ? (
                        <button
                          type="button"
                          className="msg-reply-quote"
                          onClick={(e) => {
                            e.stopPropagation()
                            if (m.reply_to?.id) onJumpToMsg?.(m.reply_to.id)
                          }}
                        >
                          <strong>{m.reply_to.sender_name || 'Thành viên'}</strong>
                          <span>
                            {m.reply_to.text ||
                              (m.reply_to.attachment
                                ? `[${isImageAttachment(m.reply_to.attachment) ? 'Hình ảnh' : isVideoAttachment(m.reply_to.attachment) ? 'Video' : 'Tệp'}] ${m.reply_to.attachment.title || ''}`
                                : 'Tin nhắn')}
                          </span>
                        </button>
                      ) : null}
                      {m.text ? renderBubbleText(m.text) : null}
                    </div>
                  ) : null}
                  {att?.type === 'online_meeting' ? (
                    <div className="meet-card">
                      <div className="meet-banner">
                        <i className="fa-solid fa-people-group" />
                        <div>
                          <strong>{att.title || 'Họp nhóm'}</strong>
                          <span>{att.host_name || 'Thành viên'} đã mở phòng họp nhóm · vào tự do</span>
                        </div>
                      </div>
                      <div className="meet-actions">
                        <button type="button" onClick={() => onJoinMeeting(att)}>
                          Vào họp nhóm
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {att?.type === 'bank_account' ? (
                    <div className="bank-card">
                      <div className="bank-card-top">
                        <BankLogo code={att.bank_code} size={42} />
                        <div>
                          <strong>{att.bank_name || 'Ngân hàng'}</strong>
                          <span>Chuyển khoản nhanh</span>
                        </div>
                      </div>
                      <div className="bank-card-num">{att.account_number}</div>
                      <div className="bank-card-holder">{att.account_holder}</div>
                      <div className="bank-card-actions">
                        <button
                          type="button"
                          onClick={() => {
                            const text = `${att.account_number}`
                            navigator.clipboard?.writeText(text).then(
                              () => onCopy?.('Đã sao chép số tài khoản'),
                              () => onCopy?.('Không sao chép được', 'error'),
                            )
                          }}
                        >
                          <i className="fa-regular fa-copy" /> Sao chép STK
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {att?.type === 'contact_card' ? (
                    <div className="contact-card-msg">
                      <img src={att.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${att.email || 'u'}`} alt="" />
                      <div className="contact-card-meta">
                        <strong>{att.name || 'Thành viên'}</strong>
                        <span>{att.role_title || 'Thành viên EduShare'}</span>
                        <em>{att.email}</em>
                      </div>
                      <div className="contact-card-actions">
                        {(att.email || '').toLowerCase() !== (meEmail || '').toLowerCase() ? (
                          <button type="button" onClick={() => onOpenContact?.(att)}>
                            Nhắn tin
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => {
                            navigator.clipboard?.writeText(att.email || '').then(
                              () => onCopy?.('Đã sao chép email'),
                              () => onCopy?.('Không sao chép được', 'error'),
                            )
                          }}
                        >
                          Sao chép email
                        </button>
                      </div>
                    </div>
                  ) : null}
                  <MessageAttachment
                    msg={m}
                    att={att}
                    onPreview={onPreview}
                    onDownload={onDownload}
                    onShare={onShare}
                  />
                  {m.is_pinned || m.is_starred ? (
                    <div className="msg-flags">
                      {m.is_pinned ? (
                        <span className="msg-flag-pill pinned">
                          <i className="fa-solid fa-thumbtack" /> Đã ghim
                        </span>
                      ) : null}
                      {m.is_starred ? (
                        <span className="msg-flag-pill starred">
                          <i className="fa-solid fa-star" /> Đã đánh dấu
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  {reactionEntries.length ? (
                    <div className="msg-reactions">
                      {reactionEntries.map(([em, cnt]) => (
                        <span key={em} className="msg-reaction-pill">
                          {em} {cnt > 1 ? cnt : ''}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </>
              )}
              <div className="msg-time-row">
                <div className="msg-time">
                  {m.status === 'sending' ? (
                    m._rawFile ? (
                      <span className="msg-uploading">
                        <i className="fa-solid fa-spinner fa-spin" /> Đang tải lên {m.uploadProgress ?? 0}%
                      </span>
                    ) : (
                      <span>
                        <i className="fa-solid fa-spinner fa-spin" /> Đang gửi…
                      </span>
                    )
                  ) : m.status === 'failed' ? (
                    <span className="msg-failed">Gửi thất bại</span>
                  ) : (
                    formatTime(m.created_at)
                  )}
                </div>
                {canMenu ? (
                  <button
                    type="button"
                    className="msg-more-btn"
                    title="Tùy chọn tin nhắn"
                    onClick={(e) => {
                      e.stopPropagation()
                      const rect = e.currentTarget.getBoundingClientRect()
                      onContextMenu?.(rect.left, rect.bottom + 4, m)
                    }}
                  >
                    <i className="fa-solid fa-ellipsis" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        )
      })}
      <div ref={endRef} />
    </div>
  )
}

export default function App() {
  const isMobile = useIsMobile()
  const { toasts, push: toast, dismiss: dismissToast } = useToasts()
  const [user, setUser] = useState(loadUser)
  const [tab, setTab] = useState('chat')
  const [rooms, setRooms] = useState([])
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [activeRoomId, setActiveRoomId] = useState(loadActiveRoom)
  const [mobileChatOpen, setMobileChatOpen] = useState(false)
  const [messages, setMessages] = useState(() => readMsgCache(loadUser().email, loadActiveRoom()))
  const [posts, setPosts] = useState([])
  const [users, setUsers] = useState([])
  const [friendsData, setFriendsData] = useState({ friends: [], pending_received: [], pending_sent: [] })
  const [text, setText] = useState('')
  const [authOpen, setAuthOpen] = useState(false)
  const [addFriendOpen, setAddFriendOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [bankQuickOpen, setBankQuickOpen] = useState(false)
  const [bankManageOpen, setBankManageOpen] = useState(false)
  const [bankAccounts, setBankAccounts] = useState([])
  const [screenshotOpen, setScreenshotOpen] = useState(false)
  const [screenshotSeed, setScreenshotSeed] = useState(null)
  const [toolPop, setToolPop] = useState(null) // emoji|image|contact|shot|format|quick|bank|more
  const bankBtnRef = useRef(null)
  const imageRef = useRef(null)
  const cropImageRef = useRef(null)
  const textRef = useRef(null)

  const closeToolPops = () => setToolPop(null)

  const applyTextEdit = (result) => {
    if (!result) return
    setText(result.next)
    requestAnimationFrame(() => {
      const el = textRef.current
      if (!el) return
      el.focus()
      const a = result.selectStart ?? result.cursor
      const b = result.selectEnd ?? result.cursor
      el.setSelectionRange(a, b)
    })
  }
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [joinGroupOpen, setJoinGroupOpen] = useState(false)
  const [createPostOpen, setCreatePostOpen] = useState(false)
  const [meeting, setMeetingState] = useState(null)
  const [call, setCallState] = useState(null)
  const [iceServers, setIceServers] = useState(null)
  const [sending, setSending] = useState(false)
  const [ctxMenu, setCtxMenu] = useState(null)
  const [replyTo, setReplyTo] = useState(null)
  const [previewAtt, setPreviewAtt] = useState(null)
  const [detailMsg, setDetailMsg] = useState(null)
  const [shareMsgs, setShareMsgs] = useState(null)
  const [savedOpen, setSavedOpen] = useState(null) // 'starred' | 'pinned' | null
  const [multiSelect, setMultiSelect] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const [forumSubject, setForumSubject] = useState('all')
  const [forumSearch, setForumSearch] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const sendingTextRef = useRef(false)
  const deepPostHandled = useRef(false)
  const fileRef = useRef(null)
  const wsRef = useRef(null)
  const meetingRef = useRef(null)
  const callRef = useRef(null)
  const ringTimerRef = useRef(null)
  const activeRoomRef = useRef(activeRoomId)
  const wsHandlerRef = useRef(() => {})
  const meetListenerRef = useRef(null)
  const deepMeetHandled = useRef(false)

  const myPeerId = () => (isGuest(user) ? guestPeerId() : (user.email || '').toLowerCase())

  const setMeeting = (m) => {
    meetingRef.current = m
    setMeetingState(m)
    if (m) writeMeetSession(m)
    else clearMeetSession()
  }
  const setCall = (c) => {
    callRef.current = c
    setCallState(c)
    if (!c || (c.status !== 'outgoing' && c.status !== 'incoming')) {
      clearTimeout(ringTimerRef.current)
      ringTimerRef.current = null
    }
  }

  const requireAuth = () => {
    if (isGuest(user)) {
      setAuthOpen(true)
      toast('Vui lòng đăng nhập để tiếp tục', 'info')
      return false
    }
    return true
  }

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) || null,
    [rooms, activeRoomId],
  )

  const filteredRooms = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rooms.filter((r) => {
      if (filter === 'groups' && r.type === 'direct') return false
      if (filter === 'friends' && r.type !== 'direct') return false
      if (!q) return true
      return (r.name || '').toLowerCase().includes(q) || (r.subject || '').toLowerCase().includes(q)
    })
  }, [rooms, filter, query])

  const loadRooms = useCallback(async () => {
    try {
      const data = await api(`/api/rooms?user_email=${encodeURIComponent(user.email || '')}`)
      setRooms(Array.isArray(data) ? data : [])
    } catch (e) {
      console.warn(e)
    }
  }, [user.email])

  const loadFriends = useCallback(async () => {
    if (isGuest(user)) {
      setFriendsData({ friends: [], pending_received: [], pending_sent: [] })
      return
    }
    try {
      const data = await api(`/api/friends?user_email=${encodeURIComponent(user.email)}`)
      setFriendsData({
        friends: data.friends || [],
        pending_received: data.pending_received || [],
        pending_sent: data.pending_sent || [],
      })
    } catch (e) {
      console.warn(e)
    }
  }, [user])

  const loadMessages = useCallback(
    async (roomId) => {
      if (!roomId) return
      const cached = readMsgCache(user.email, roomId)
      if (cached.length) setMessages(cached)
      try {
        const data = await api(`/api/rooms/${roomId}/messages?user_email=${encodeURIComponent(user.email || '')}`)
        const list = Array.isArray(data) ? data : []
        setMessages(list)
        writeMsgCache(user.email, roomId, list)
      } catch (e) {
        console.warn(e)
      }
    },
    [user.email],
  )

  const selectRoom = (id) => {
    setActiveRoomId(id)
    saveActiveRoom(id)
    setMobileChatOpen(true)
    setTab('chat')
    setReplyTo(null)
    setCtxMenu(null)
    setMultiSelect(false)
    setSelectedIds([])
    loadMessages(id)
  }

  const openDirectWith = async (targetEmail) => {
    if (!requireAuth()) return
    const existing = rooms.find(
      (r) => r.type === 'direct' && (r.other_user_email || '').toLowerCase() === targetEmail.toLowerCase(),
    )
    if (existing) {
      selectRoom(existing.id)
      return
    }
    const friend = friendsData.friends.find((f) => (f.email || '').toLowerCase() === targetEmail.toLowerCase())
    if (friend?.direct_room_id) {
      selectRoom(friend.direct_room_id)
      return
    }
    try {
      const res = await api('/api/direct-chat/open', 'POST', {
        user_email: user.email,
        target_email: targetEmail,
      })
      await loadRooms()
      if (res.room_id) selectRoom(res.room_id)
      else toast('Chưa có phòng chat. Hãy kết bạn trước.', 'info')
    } catch (ex) {
      toast(ex.message || 'Chưa thể mở chat. Hãy kết bạn trước.', 'info')
      setAddFriendOpen(true)
    }
  }

  const respondFriend = async (requesterEmail, action) => {
    if (!requireAuth()) return
    try {
      const res = await api('/api/friends/respond', 'POST', {
        user_email: user.email,
        requester_email: requesterEmail,
        action,
      })
      toast(res.message || (action === 'accept' ? 'Đã chấp nhận' : 'Đã từ chối'), 'success')
      await loadFriends()
      await loadRooms()
      if (action === 'accept' && res.room_id) selectRoom(res.room_id)
    } catch (ex) {
      toast(ex.message || 'Thao tác thất bại', 'error')
    }
  }

  useEffect(() => {
    loadRooms()
  }, [loadRooms])

  useEffect(() => {
    if (tab === 'chat' && activeRoomId) loadMessages(activeRoomId)
    if (tab === 'forum') {
      api('/api/posts')
        .then((d) => setPosts(Array.isArray(d) ? d : d.posts || []))
        .catch(() => {})
    }
    if (tab === 'contacts') {
      api('/api/users')
        .then((d) => setUsers(Array.isArray(d) ? d : []))
        .catch(() => {})
      loadFriends()
    }
  }, [tab, activeRoomId, loadMessages, loadFriends])

  // Lấy lại mỗi khi vào họp: thông tin TURN là tạm thời (hết hạn sau vài giờ)
  const meetingActive = !!meeting
  useEffect(() => {
    api('/api/meet/config')
      .then((cfg) => {
        if (Array.isArray(cfg?.iceServers) && cfg.iceServers.length) setIceServers(cfg.iceServers)
      })
      .catch(() => {})
  }, [meetingActive])

  function sendWs(payload) {
    const ws = wsRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify(payload))
    return true
  }

  useEffect(() => {
    activeRoomRef.current = activeRoomId
    if (activeRoomId) sendWs({ type: 'join_room', room_id: activeRoomId, user_email: (user.email || '').toLowerCase() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoomId])

  // WebSocket realtime: một kết nối bền theo tài khoản, tự nối lại; đổi phòng chỉ gửi join_room.
  // Tín hiệu gọi 1-1 đi qua kết nối này nên không được đóng/mở lại khi chuyển phòng.
  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const email = encodeURIComponent((user.email || '').toLowerCase())
    let ws = null
    let closed = false
    let attempt = 0
    let retryTimer = null
    const connect = () => {
      const room = encodeURIComponent(activeRoomRef.current || 'room_community')
      ws = new WebSocket(`${proto}://${location.host}/ws?user_email=${email}&room_id=${room}`)
      wsRef.current = ws
      ws.onopen = () => {
        attempt = 0
        meetListenerRef.current?.({ type: '_ws_open' })
      }
      ws.onmessage = (ev) => {
        try {
          wsHandlerRef.current(JSON.parse(ev.data))
        } catch {
          /* ignore */
        }
      }
      ws.onclose = () => {
        if (closed) return
        retryTimer = setTimeout(connect, Math.min(10000, 800 * 2 ** attempt++))
      }
    }
    connect()
    const ping = setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }))
    }, 25000)
    return () => {
      closed = true
      clearTimeout(retryTimer)
      clearInterval(ping)
      try {
        ws?.close()
      } catch {
        /* ignore */
      }
      if (wsRef.current === ws) wsRef.current = null
    }
  }, [user.email])

  function finishCall(c, reason) {
    const ended = { ...c, status: 'ended', reason }
    setCall(ended)
    setTimeout(() => {
      if (callRef.current?.id === c.id && callRef.current.status === 'ended') setCall(null)
    }, 2600)
  }

  async function postCallLog(c, textLog) {
    try {
      await api(`/api/rooms/${c.roomId}/messages`, 'POST', {
        sender_email: user.email,
        sender_name: user.name,
        sender_avatar: user.avatar,
        text: textLog,
      })
      if (activeRoomRef.current === c.roomId) loadMessages(c.roomId)
      loadRooms()
    } catch {
      /* ignore */
    }
  }

  function joinCall(c) {
    setCall(null)
    setMeeting(
      buildMeetingPayload({
        id: callMeetingId(c.id),
        title: `${c.media === 'audio' ? 'Gọi thoại 1-1' : 'Gọi video 1-1'} · ${c.peerName || c.peerEmail}`,
        media: c.media,
        callId: c.id,
        peerEmail: c.peerEmail,
        peerName: c.peerName,
        peerAvatar: c.peerAvatar,
        roomId: c.roomId,
      }),
    )
  }

  function onCallSignal(data) {
    const c = callRef.current
    const sameCall = c && c.id === data.call_id
    const missedText = data.media === 'audio' || c?.media === 'audio' ? 'Cuộc gọi thoại nhỡ' : 'Cuộc gọi video nhỡ'
    switch (data.type) {
      case 'call_invite': {
        if (data.self_echo) return
        if (c || meetingRef.current) {
          sendWs({ type: 'call_busy', call_id: data.call_id, to: data.from, room_id: data.room_id, media: data.media })
          return
        }
        const room = rooms.find((r) => r.id === data.room_id)
        setCall({
          id: data.call_id,
          roomId: data.room_id,
          peerEmail: data.from,
          peerName: data.from_name || room?.name || data.from,
          peerAvatar: data.from_avatar || room?.avatar || '',
          media: data.media,
          direction: 'in',
          status: 'incoming',
        })
        clearTimeout(ringTimerRef.current)
        ringTimerRef.current = setTimeout(() => {
          const cur = callRef.current
          if (cur?.id === data.call_id && cur.status === 'incoming') finishCall(cur, 'Cuộc gọi nhỡ')
        }, RING_TIMEOUT_MS + 5000)
        return
      }
      case 'call_accept':
        if (!sameCall) return
        if (data.self_echo && c.status === 'incoming') finishCall(c, 'Đã trả lời trên thiết bị khác')
        else if (c.status === 'outgoing') joinCall(c)
        return
      case 'call_decline':
        if (!sameCall) return
        if (data.self_echo && c.status === 'incoming') setCall(null)
        else if (c.status === 'outgoing') {
          finishCall(c, 'Người nhận đã từ chối')
          postCallLog(c, missedText)
        }
        return
      case 'call_busy':
        if (sameCall && c.status === 'outgoing') {
          finishCall(c, 'Người nhận đang bận')
          postCallLog(c, missedText)
        }
        return
      case 'call_unavailable':
        if (sameCall && c.status === 'outgoing') {
          finishCall(c, 'Người nhận đang ngoại tuyến')
          postCallLog(c, missedText)
        }
        return
      case 'call_cancel':
        if (sameCall && c.status === 'incoming') finishCall(c, data.self_echo ? 'Đã hủy' : 'Cuộc gọi nhỡ')
        return
      case 'call_end':
        if (meetingRef.current?.callId === data.call_id) {
          const m = meetingRef.current
          clearMeetSession()
          setMeeting(null)
          finishCall({ id: data.call_id, peerEmail: m.peerEmail, peerName: m.peerName, peerAvatar: m.peerAvatar, media: m.media }, 'Cuộc gọi đã kết thúc')
        } else if (sameCall) setCall(null)
        return
      case 'call_error':
        if (sameCall) finishCall(c, data.message || 'Không thể gọi')
        return
      default:
    }
  }

  wsHandlerRef.current = (data) => {
    if (data.type === 'new_message' && data.message) {
      const msg = data.message
      if (msg.room_id === activeRoomRef.current) {
        const msgSender = (msg.sender_email || '').trim().toLowerCase()
        const me = (user.email || '').trim().toLowerCase()
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) {
            return prev.map((m) =>
              m.id === msg.id
                ? {
                    ...msg,
                    attachment:
                      msg.attachment && m.attachment?.local_preview_url
                        ? { ...msg.attachment, local_preview_url: m.attachment.local_preview_url }
                        : msg.attachment ?? m.attachment,
                    status: 'sent',
                  }
                : m,
            )
          }
          // Đối soát tin nhắn optimistic đang gửi của chính mình để tránh hiển thị 2 lần
          const matchIdx =
            me && msgSender === me
              ? prev.findIndex((m) => {
                  if (!String(m.id || '').startsWith('temp_') || m.status !== 'sending') return false
                  if ((m.text || '') !== (msg.text || '')) return false
                  if (!msg.attachment && !m.attachment) return true
                  if (!msg.attachment || !m.attachment) return false
                  return (
                    (m.attachment.doc_id && m.attachment.doc_id === msg.attachment.doc_id) ||
                    (m.attachment.title && m.attachment.title === msg.attachment.title)
                  )
                })
              : -1
          if (matchIdx !== -1) {
            const next = [...prev]
            const existing = next[matchIdx]
            const mergedAtt = msg.attachment
              ? {
                  ...msg.attachment,
                  ...(existing.attachment?.local_preview_url
                    ? { local_preview_url: existing.attachment.local_preview_url }
                    : {}),
                }
              : existing.attachment || null
            next[matchIdx] = { ...msg, attachment: mergedAtt, status: 'sent' }
            return next
          }
          return [...prev, msg]
        })
      }
      loadRooms()
      return
    }
    if (data.type === 'message_recalled' && data.message_id) {
      if (data.room_id === activeRoomRef.current) {
        setMessages((prev) => {
          const next = prev.map((m) =>
            m.id === data.message_id
              ? {
                  ...m,
                  is_recalled: true,
                  text: 'Tin nhắn đã được thu hồi',
                  attachment: null,
                  is_pinned: false,
                  is_starred: false,
                  reactions: [],
                }
              : m,
          )
          writeMsgCache(user.email, data.room_id, next)
          return next
        })
      }
      loadRooms()
      return
    }
    if (data.type === 'pin_updated' && data.room_id === activeRoomRef.current) {
      setMessages((prev) =>
        prev.map((m) => {
          if (data.message_id && m.id === data.message_id) {
            return {
              ...m,
              is_pinned: data.action === 'pin',
              pinned_by: data.pinned_by || '',
              pinned_by_name: data.pinned_by_name || '',
            }
          }
          if (!data.message_id && data.action === 'unpin') {
            return { ...m, is_pinned: false }
          }
          return m
        }),
      )
      loadRooms()
      return
    }
    if (data.type === 'reaction_updated' && data.message_id && data.room_id === activeRoomRef.current) {
      setMessages((prev) =>
        prev.map((m) => (m.id === data.message_id ? { ...m, reactions: data.reactions || [] } : m)),
      )
      return
    }
    if (data.type === 'new_post' && data.post?.id) {
      setPosts((prev) => (prev.some((p) => p.id === data.post.id) ? prev : [data.post, ...prev]))
      return
    }
    if (data.type === 'post_updated' && data.post?.id) {
      setPosts((prev) => prev.map((p) => (p.id === data.post.id ? { ...p, ...data.post } : p)))
      return
    }
    if (data.type === 'post_deleted' && data.post_id) {
      setPosts((prev) => prev.filter((p) => p.id !== data.post_id))
      return
    }
    if (data.type === 'user_profile_updated' && data.user) {
      if ((data.user.email || '').toLowerCase() === (user.email || '').toLowerCase()) {
        setUser((u) => ({ ...u, ...data.user }))
        saveUser({ ...user, ...data.user })
      }
      return
    }
    if (typeof data.type === 'string' && data.type.startsWith('call_')) {
      onCallSignal(data)
      return
    }
    if (
      typeof data.type === 'string' &&
      (data.type.startsWith('meet_') || data.type.startsWith('rtc_'))
    ) {
      meetListenerRef.current?.(data)
    }
  }

  async function sendMessage(extraAttachment = null, overrideText = null) {
    if (!requireAuth()) return
    const isPlainTextSend = !extraAttachment && overrideText == null
    if (isPlainTextSend && sendingTextRef.current) return
    const bodyText = (overrideText != null ? overrideText : text).trim()
    if (!bodyText && !extraAttachment) return

    const targetRoomId = activeRoomId
    if (!targetRoomId) return

    if (isPlainTextSend) sendingTextRef.current = true
    setSending(true)
    if (overrideText == null) setText('')

    const currentReply = replyTo
      ? {
          id: replyTo.id,
          sender_email: replyTo.sender_email,
          sender_name: replyTo.sender_name,
          text: replyTo.text || '',
          attachment: replyTo.attachment
            ? {
                doc_id: replyTo.attachment.doc_id,
                title: replyTo.attachment.title,
                file_type: replyTo.attachment.file_type,
                mime_type: replyTo.attachment.mime_type,
              }
            : null,
        }
      : null
    if (replyTo) setReplyTo(null)

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const onUploadSettled = extraAttachment?._onUploadSettled
    const optimistic = {
      id: tempId,
      room_id: targetRoomId,
      sender_email: user.email,
      sender_name: user.name,
      sender_avatar: user.avatar,
      text: bodyText,
      attachment: extraAttachment,
      reply_to: currentReply,
      created_at: new Date().toISOString(),
      status: 'sending',
      uploadProgress: 0,
    }
    setMessages((prev) => [...prev, optimistic])
    try {
      let attachment = extraAttachment
      if (attachment?._rawFile) {
        const up = await uploadFile(
          attachment._rawFile,
          {
            title: attachment.title,
            file_type: attachment.file_type,
            mime_type: attachment.mime_type,
            room_id: targetRoomId,
            uploader_email: user.email,
            uploader_name: user.name,
          },
          (pct) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempId ? { ...m, uploadProgress: pct } : m)),
            )
          },
        )
        attachment = {
          doc_id: up.doc_id,
          title: up.title,
          file_type: up.file_type,
          file_size: up.file_size,
          mime_type: up.mime_type,
          drive_url: up.drive_url,
          drive_download_url: up.drive_download_url,
          ...(extraAttachment?.local_preview_url ? { local_preview_url: extraAttachment.local_preview_url } : {}),
        }
      }
      let payloadAttachment = attachment
      if (payloadAttachment) {
        payloadAttachment = { ...payloadAttachment }
        delete payloadAttachment._rawFile
        delete payloadAttachment._onUploadSettled
        delete payloadAttachment.local_preview_url
      }
      const res = await api(`/api/rooms/${targetRoomId}/messages`, 'POST', {
        sender_email: user.email,
        sender_name: user.name,
        sender_avatar: user.avatar,
        text: bodyText,
        attachment: payloadAttachment,
        reply_to: currentReply,
      })
      const baseAtt = res.attachment || attachment || null
      const finalAtt = baseAtt
        ? {
            ...baseAtt,
            ...(attachment?.local_preview_url ? { local_preview_url: attachment.local_preview_url } : {}),
          }
        : null
      const realId = res.id || res.message_id || tempId

      setMessages((prev) => {
        const hasReal = prev.some((m) => m.id === realId)
        const next = hasReal
          ? prev
              .filter((m) => m.id !== tempId)
              .map((m) =>
                m.id === realId
                  ? {
                      ...m,
                      attachment: finalAtt ?? m.attachment,
                      created_at: res.created_at || m.created_at,
                      status: 'sent',
                    }
                  : m,
              )
          : prev.map((m) =>
              m.id === tempId
                ? {
                    ...m,
                    id: realId,
                    attachment: finalAtt,
                    created_at: res.created_at || m.created_at,
                    status: 'sent',
                  }
                : m,
            )
        writeMsgCache(user.email, targetRoomId, next)
        return next
      })
      loadRooms()
    } catch (e) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, status: 'failed' } : m)))
      toast(e.message || 'Gửi thất bại', 'error')
    } finally {
      if (typeof onUploadSettled === 'function') {
        try {
          onUploadSettled()
        } catch {
          /* ignore */
        }
      }
      if (isPlainTextSend) sendingTextRef.current = false
      setSending(false)
    }
  }

  function buildMeetingPayload({ id, title, media = 'video', callId, peerEmail, peerName, peerAvatar, roomId }) {
    return {
      id,
      title,
      name: isGuest(user) ? 'Khách' : user.name,
      avatar: user.avatar || '',
      media,
      callId,
      peerEmail,
      peerName,
      peerAvatar,
      roomId: roomId || activeRoomId,
      peerId: myPeerId(),
    }
  }

  // Nhóm / diễn đàn: phòng họp cố định theo phòng chat, ai muốn vào thì vào (không đổ chuông).
  function openRoomMeeting() {
    if (!activeRoom || meetingRef.current || callRef.current) return
    const meetingId = roomMeetingId(activeRoom.id)
    const title = `Họp nhóm · ${activeRoom.name}`
    const joinUrl = `${location.origin}/?meet=${encodeURIComponent(meetingId)}&room=${encodeURIComponent(activeRoom.id)}`
    if (!isGuest(user)) {
      const lastCard = [...messages].reverse().find((m) => m.attachment?.type === 'online_meeting' && m.attachment.meeting_id === meetingId)
      const lastAt = lastCard ? Date.parse(lastCard.created_at) : NaN
      if (!lastCard || Number.isNaN(lastAt) || Date.now() - lastAt > ROOM_MEETING_REPOST_MS) {
        sendMessage(
          {
            type: 'online_meeting',
            meeting_id: meetingId,
            media: 'video',
            title: 'Họp nhóm',
            host_name: user.name,
            host_email: user.email,
            started_at: new Date().toISOString(),
            join_url: joinUrl,
          },
          'Đang họp nhóm — ai muốn vào thì bấm "Tham gia ngay" (không đổ chuông)',
        )
      }
    }
    setMeeting(buildMeetingPayload({ id: meetingId, title, media: 'video', roomId: activeRoom.id }))
  }

  // Cá nhân: gọi thoại / video 1-1, đổ chuông qua WebSocket.
  function startCall(media) {
    if (!requireAuth()) return
    if (!activeRoom || activeRoom.type !== 'direct' || callRef.current || meetingRef.current) return
    const peerEmail = peerEmailOf(activeRoom, user.email)
    if (!peerEmail) return
    const c = {
      id: newCallId(),
      roomId: activeRoom.id,
      peerEmail,
      peerName: activeRoom.name,
      peerAvatar: activeRoom.avatar,
      media,
      direction: 'out',
      status: 'outgoing',
    }
    const ok = sendWs({
      type: 'call_invite',
      call_id: c.id,
      to: peerEmail,
      room_id: c.roomId,
      media,
      from_name: user.name,
      from_avatar: user.avatar,
    })
    if (!ok) {
      finishCall(c, 'Mất kết nối máy chủ, thử lại sau giây lát')
      return
    }
    setCall(c)
    ringTimerRef.current = setTimeout(() => {
      const cur = callRef.current
      if (cur?.id !== c.id || cur.status !== 'outgoing') return
      sendWs({ type: 'call_cancel', call_id: c.id, to: peerEmail, room_id: c.roomId, media })
      finishCall(cur, 'Không có người trả lời')
      postCallLog(cur, media === 'audio' ? 'Cuộc gọi thoại nhỡ' : 'Cuộc gọi video nhỡ')
    }, RING_TIMEOUT_MS)
  }

  function acceptCall() {
    const c = callRef.current
    if (!c || c.status !== 'incoming') return
    sendWs({ type: 'call_accept', call_id: c.id, to: c.peerEmail, room_id: c.roomId, media: c.media })
    joinCall(c)
  }

  function declineCall() {
    const c = callRef.current
    if (!c || c.status !== 'incoming') return
    sendWs({ type: 'call_decline', call_id: c.id, to: c.peerEmail, room_id: c.roomId, media: c.media })
    setCall(null)
  }

  function cancelCall() {
    const c = callRef.current
    if (!c || c.status !== 'outgoing') return
    sendWs({ type: 'call_cancel', call_id: c.id, to: c.peerEmail, room_id: c.roomId, media: c.media })
    setCall(null)
  }

  // peerGone: đối phương F5/mất mạng — chỉ đóng UI local, KHÔNG gửi call_end (để họ vào lại được)
  function leaveMeeting(opts = {}) {
    const peerGone = !!opts?.peerGone
    const m = meetingRef.current
    if (m?.id) sendWs({ type: 'meet_leave', meeting_id: m.id, peer_id: m.peerId || myPeerId() })
    if (m?.callId && !peerGone) {
      sendWs({ type: 'call_end', call_id: m.callId, to: m.peerEmail, room_id: m.roomId, media: m.media })
    }
    clearMeetSession()
    setMeeting(null)
    if (peerGone && m?.callId) {
      finishCall(
        { id: m.callId, peerEmail: m.peerEmail, peerName: m.peerName, peerAvatar: m.peerAvatar, media: m.media },
        'Đối phương đã mất kết nối',
      )
    }
  }

  // F5 / mở lại tab: khôi phục cuộc gọi hoặc họp nhóm đang dở để meet_join lại
  useEffect(() => {
    if (meetingRef.current || callRef.current) return
    const saved = readMeetSession()
    if (!saved?.id) return
    // Deep-link ?meet= ưu tiên hơn session
    if (new URLSearchParams(location.search).get('meet')) return
    setMeeting(saved)
    if (saved.roomId) {
      setActiveRoomId(saved.roomId)
      saveActiveRoom(saved.roomId)
      setMobileChatOpen(true)
      setTab('chat')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.email])

  // Vào họp qua link chung của web chính: /?meet=EduShare-xxx&room=room_id
  useEffect(() => {
    if (deepMeetHandled.current || meetingRef.current) return
    const params = new URLSearchParams(location.search)
    const meetId = params.get('meet')
    if (!meetId) return
    deepMeetHandled.current = true
    const room = params.get('room') || ''
    if (room) {
      setActiveRoomId(room)
      saveActiveRoom(room)
      setMobileChatOpen(true)
      setTab('chat')
      loadMessages(room)
    }
    setMeeting(
      buildMeetingPayload({
        id: meetId,
        title: 'Họp nhóm',
        media: 'video',
        roomId: room || activeRoomId,
      }),
    )
    window.history.replaceState({}, '', location.pathname)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.email])

  // Mở thẳng bài viết diễn đàn qua deep link (?postId=... hoặc /posts/<id>)
  useEffect(() => {
    if (deepPostHandled.current) return
    const params = new URLSearchParams(location.search)
    let postId = params.get('postId') || params.get('post_id') || params.get('p')
    if (!postId) {
      const m = location.pathname.match(/^\/(?:posts|feed)\/([a-zA-Z0-9_-]+)/)
      if (m) postId = m[1]
    }
    if (!postId) return
    deepPostHandled.current = true
    setTab('forum')
    setForumSubject('all')
    setForumSearch('')
    api(`/api/posts/${encodeURIComponent(postId)}`)
      .then((post) => {
        if (post?.id) {
          setPosts((prev) => [post, ...prev.filter((p) => p.id !== post.id)])
          setTimeout(() => {
            const el = document.getElementById(`post-card-${post.id}`)
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' })
              el.classList.add('msg-highlight')
              setTimeout(() => el.classList.remove('msg-highlight'), 2200)
            }
          }, 180)
        }
      })
      .catch(() => toast('Không tìm thấy bài viết hoặc bài viết đã bị xóa', 'error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function onPickFile(e) {
    const inputEl = e.target
    const picked = inputEl.files?.[0]
    if (!picked) return
    const clearInputSafely = () => {
      try {
        inputEl.value = ''
      } catch {
        /* ignore */
      }
    }
    try {
      const stableFile = await stabilizePickedFile(picked)
      const meta = inferPickedFileMeta(stableFile)
      const preview = meta.isImage || meta.isVideo ? URL.createObjectURL(stableFile) : null
      sendMessage({
        title: meta.title,
        file_type: meta.file_type,
        mime_type: meta.mime_type,
        file_size: meta.file_size,
        ...(preview ? { local_preview_url: preview } : {}),
        _rawFile: stableFile,
        _onUploadSettled: clearInputSafely,
      })
    } catch (err) {
      clearInputSafely()
      toast(err?.message || 'Không đọc được tệp từ thiết bị.', 'error')
    }
  }

  const jumpToMessage = (msgId) => {
    const row = document.getElementById(`msg-row-${msgId}`)
    if (!row) {
      toast('Không tìm thấy tin nhắn gốc trong lịch sử hiện tại', 'info')
      return
    }
    row.scrollIntoView({ behavior: 'smooth', block: 'center' })
    row.classList.remove('msg-highlight')
    void row.offsetWidth
    row.classList.add('msg-highlight')
    setTimeout(() => row.classList.remove('msg-highlight'), 1800)
  }

  const toggleSelectMsg = (msgId) => {
    setSelectedIds((prev) =>
      prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId],
    )
  }

  const togglePinMessage = async (msg) => {
    if (!msg || !requireAuth()) return
    const action = msg.is_pinned ? 'unpin' : 'pin'
    try {
      const res = await api(`/api/rooms/${encodeURIComponent(activeRoomId)}/pin-message`, 'POST', {
        action,
        message_id: msg.id,
        user_email: user.email,
      })
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                is_pinned: Boolean(res.is_pinned),
                pinned_by: res.pinned_by || m.pinned_by,
                pinned_by_name: res.pinned_by_name || m.pinned_by_name,
                pinned_at: res.pinned_at || m.pinned_at,
              }
            : m,
        )
        writeMsgCache(user.email, activeRoomId, next)
        return next
      })
      setDetailMsg((cur) =>
        cur?.id === msg.id ? { ...cur, is_pinned: Boolean(res.is_pinned) } : cur,
      )
      toast(res.message || (action === 'pin' ? 'Đã ghim tin nhắn' : 'Đã bỏ ghim tin nhắn'), 'success')
    } catch (err) {
      toast(err.message || 'Lỗi khi thao tác ghim tin nhắn', 'error')
    }
  }

  const toggleStarMessage = async (msg) => {
    if (!msg || !requireAuth()) return
    try {
      const res = await api(`/api/messages/${encodeURIComponent(msg.id)}/star`, 'POST', {
        user_email: user.email,
        action: 'toggle',
      })
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === msg.id ? { ...m, is_starred: Boolean(res.is_starred) } : m,
        )
        writeMsgCache(user.email, activeRoomId, next)
        return next
      })
      setDetailMsg((cur) =>
        cur?.id === msg.id ? { ...cur, is_starred: Boolean(res.is_starred) } : cur,
      )
      toast(res.message || (res.is_starred ? 'Đã đánh dấu tin nhắn' : 'Đã bỏ đánh dấu tin nhắn'), 'success')
    } catch (err) {
      toast(err.message || 'Lỗi khi đánh dấu tin nhắn', 'error')
    }
  }

  const recallMessage = async (msg) => {
    if (!msg || !requireAuth()) return
    if (!window.confirm('Bạn có chắc chắn muốn thu hồi tin nhắn này với mọi người không?')) return
    try {
      const res = await api(
        `/api/messages/${encodeURIComponent(msg.id)}?user_email=${encodeURIComponent(user.email)}`,
        'DELETE',
      )
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                is_recalled: true,
                text: 'Tin nhắn đã được thu hồi',
                attachment: null,
                is_pinned: false,
                is_starred: false,
                reactions: [],
              }
            : m,
        )
        writeMsgCache(user.email, activeRoomId, next)
        return next
      })
      toast(res.message || 'Đã thu hồi tin nhắn', 'success')
      loadRooms()
    } catch (err) {
      toast(err.message || 'Lỗi khi thu hồi tin nhắn', 'error')
    }
  }

  const deleteMessageForMe = async (msg) => {
    if (!msg || !requireAuth()) return
    try {
      await api(
        `/api/messages/${encodeURIComponent(msg.id)}/delete-for-me?user_email=${encodeURIComponent(user.email)}`,
        'DELETE',
      )
      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== msg.id)
        writeMsgCache(user.email, activeRoomId, next)
        return next
      })
      toast('Đã xóa tin nhắn ở phía bạn', 'success')
    } catch (err) {
      toast(err.message || 'Lỗi khi xóa tin nhắn', 'error')
    }
  }

  const reactToMessage = async (msg, emoji) => {
    setCtxMenu(null)
    if (!msg || !requireAuth()) return
    try {
      const res = await api(`/api/messages/${encodeURIComponent(msg.id)}/reactions`, 'POST', {
        user_email: user.email,
        emoji,
      })
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, reactions: res.reactions || [] } : m)),
      )
    } catch (err) {
      toast(err.message || 'Không thể thả biểu cảm', 'error')
    }
  }

  const handleContextAction = async (action, msg) => {
    setCtxMenu(null)
    if (!msg) return
    switch (action) {
      case 'reply':
        if (!requireAuth()) return
        setReplyTo(msg)
        requestAnimationFrame(() => textRef.current?.focus())
        break
      case 'share':
        if (!requireAuth()) return
        setShareMsgs([msg])
        break
      case 'copy_image':
        await copyImageToClipboard(msg.attachment, toast)
        break
      case 'copy_text':
        navigator.clipboard?.writeText(msg.text || '').then(
          () => toast('Đã sao chép tin nhắn', 'success'),
          () => toast('Không sao chép được', 'error'),
        )
        break
      case 'copy_link': {
        const url = getDownloadUrl(msg.attachment)
        const full = url.startsWith('http') ? url : `${location.origin}${url}`
        navigator.clipboard?.writeText(full || msg.attachment?.title || '').then(
          () => toast('Đã sao chép liên kết tệp', 'success'),
          () => toast('Không sao chép được', 'error'),
        )
        break
      }
      case 'download':
        await downloadAttachment(msg.attachment, toast)
        break
      case 'pin':
        await togglePinMessage(msg)
        break
      case 'star':
        await toggleStarMessage(msg)
        break
      case 'select_multiple':
        setMultiSelect(true)
        setSelectedIds([msg.id])
        break
      case 'detail':
        setDetailMsg(msg)
        break
      case 'view_starred':
        setSavedOpen('starred')
        break
      case 'copy_id':
        navigator.clipboard?.writeText(String(msg.id || '')).then(
          () => toast('Đã sao chép ID tin nhắn', 'success'),
          () => toast('Không sao chép được', 'error'),
        )
        break
      case 'recall':
        await recallMessage(msg)
        break
      case 'delete_for_me':
        await deleteMessageForMe(msg)
        break
      default:
    }
  }

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.is_pinned && !m.is_recalled && m.text !== 'Tin nhắn đã được thu hồi'),
    [messages],
  )
  const latestPinned = pinnedMessages[pinnedMessages.length - 1] || null

  const previewMediaItems = useMemo(() => {
    const source = tab === 'forum' ? posts : messages
    return (source || [])
      .filter((item) => !item.is_recalled && item.text !== 'Tin nhắn đã được thu hồi')
      .map((item) => item.attachment)
      .filter((att) => att && (isImageAttachment(att) || isVideoAttachment(att)))
  }, [tab, messages, posts])

  function logout() {
    saveUser(guestUser)
    saveToken('')
    setUser(guestUser)
    setMessages([])
  }

  const shellClass = [
    'app-shell',
    isMobile && mobileChatOpen && tab === 'chat' ? 'mobile-chat' : '',
    isMobile && tab !== 'chat' ? 'mobile-page' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={shellClass}>
      <aside className="nav-rail">
        <div className="nav-stack">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`nav-btn ${tab === t.id ? 'active' : ''}`}
              title={t.label}
              onClick={() => {
                setTab(t.id)
                if (t.id === 'chat') setMobileChatOpen(false)
              }}
            >
              <i className={`fa-solid ${t.icon}`} />
            </button>
          ))}
        </div>
        <div className="nav-stack">
          <img
            className="nav-avatar"
            src={user.avatar}
            alt="avatar"
            title={user.name}
            onClick={() => (isGuest(user) ? setAuthOpen(true) : setTab('me'))}
          />
          <button
            type="button"
            className="nav-btn"
            title={isGuest(user) ? 'Đăng nhập' : 'Đăng xuất'}
            onClick={() => (isGuest(user) ? setAuthOpen(true) : logout())}
          >
            <i className={`fa-solid ${isGuest(user) ? 'fa-right-to-bracket' : 'fa-arrow-right-from-bracket'}`} />
          </button>
        </div>
      </aside>

      <aside className="side-panel">
        <div className="side-head">
          <div className="side-title-row">
            <h1>{tab === 'contacts' ? 'Danh bạ' : tab === 'forum' ? 'Diễn đàn' : tab === 'me' ? 'Tôi' : 'Tin nhắn'}</h1>
            <div className="icon-row">
              {tab === 'chat' ? (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Thêm bạn"
                    onClick={() => (requireAuth() ? setAddFriendOpen(true) : null)}
                  >
                    <i className="fa-solid fa-user-plus" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Tạo nhóm"
                    onClick={() => (requireAuth() ? setCreateGroupOpen(true) : null)}
                  >
                    <i className="fa-solid fa-users" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Tham gia nhóm bằng mã"
                    onClick={() => (requireAuth() ? setJoinGroupOpen(true) : null)}
                  >
                    <i className="fa-solid fa-key" />
                  </button>
                </>
              ) : null}
              {tab === 'contacts' ? (
                <button
                  type="button"
                  className="icon-btn"
                  title="Thêm bạn"
                  onClick={() => (requireAuth() ? setAddFriendOpen(true) : null)}
                >
                  <i className="fa-solid fa-user-plus" />
                </button>
              ) : null}
              {tab === 'forum' ? (
                <button
                  type="button"
                  className="icon-btn"
                  title="Viết bài"
                  onClick={() => (requireAuth() ? setCreatePostOpen(true) : null)}
                >
                  <i className="fa-solid fa-pen" />
                </button>
              ) : null}
              {tab === 'me' ? (
                <button
                  type="button"
                  className="icon-btn"
                  title="Sửa hồ sơ"
                  onClick={() => (requireAuth() ? setProfileOpen(true) : null)}
                >
                  <i className="fa-solid fa-pen-to-square" />
                </button>
              ) : null}
            </div>
          </div>
          {tab === 'chat' ? (
            <div className="search-box">
              <i className="fa-solid fa-magnifying-glass" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm kiếm" />
            </div>
          ) : null}
        </div>

        {tab === 'chat' ? (
          <>
            <div className="filter-tabs">
              {[
                ['all', 'Tất cả'],
                ['groups', 'Nhóm'],
                ['friends', 'Bạn bè'],
              ].map(([id, label]) => (
                <button key={id} type="button" className={`chip ${filter === id ? 'active' : ''}`} onClick={() => setFilter(id)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="room-list">
              {filteredRooms.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  className={`room-item ${room.id === activeRoomId ? 'active' : ''}`}
                  onClick={() => selectRoom(room.id)}
                >
                  <div className="room-avatar">
                    {room.type === 'direct' && room.avatar ? <img src={room.avatar} alt="" /> : <i className={`fa-solid ${room.type === 'community' ? 'fa-users' : 'fa-book-open'}`} />}
                  </div>
                  <div className="room-meta">
                    <div className="room-top">
                      <div className="room-name">{room.name}</div>
                      <div className="room-time">
                        {formatTime(typeof room.last_message === 'object' ? room.last_message?.created_at : room.last_time)}
                      </div>
                    </div>
                    <div className="room-bottom">
                      <div className="room-preview">{lastPreview(room)}</div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : tab === 'contacts' && !isMobile ? (
          <div className="side-list">
            {friendsData.pending_received.length ? (
              <div className="side-section">
                <div className="side-section-title">Lời mời kết bạn</div>
                {friendsData.pending_received.map((f) => (
                  <div className="side-person" key={`p-${f.email}`}>
                    <img src={f.avatar} alt="" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong>{f.name}</strong>
                      <div className="muted">{f.email}</div>
                    </div>
                    <button type="button" className="btn-mini accept" title="Chấp nhận" onClick={() => respondFriend(f.email, 'accept')}>
                      <i className="fa-solid fa-check" />
                    </button>
                    <button type="button" className="btn-mini reject" title="Từ chối" onClick={() => respondFriend(f.email, 'reject')}>
                      <i className="fa-solid fa-xmark" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="side-section">
              <div className="side-section-title">Bạn bè ({friendsData.friends.length})</div>
              {friendsData.friends.length === 0 ? <div className="muted pad">Chưa có bạn bè.</div> : null}
              {friendsData.friends.map((f) => (
                <button type="button" className="side-person clickable" key={f.email} onClick={() => openDirectWith(f.email)}>
                  <img src={f.avatar} alt="" />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{f.name}</strong>
                    <div className="muted">{f.role_title || f.sub_info || f.email}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : tab === 'forum' && !isMobile ? (
          <div className="side-list">
            <div className="side-section">
              <div className="side-section-title">Chủ đề diễn đàn</div>
              <button
                type="button"
                className={`forum-side-item ${forumSubject === 'all' ? 'active' : ''}`}
                onClick={() => setForumSubject('all')}
              >
                <span><i className="fa-solid fa-layer-group" /> Tất cả bài viết</span>
                <em>{posts.length}</em>
              </button>
              {!isGuest(user) ? (
                <button
                  type="button"
                  className={`forum-side-item ${forumSubject === '__mine__' ? 'active' : ''}`}
                  onClick={() => setForumSubject('__mine__')}
                >
                  <span><i className="fa-solid fa-user-pen" /> Bài viết của tôi</span>
                  <em>
                    {posts.filter((p) => {
                      const me = (user.email || '').trim().toLowerCase()
                      return (p.author_email || '').trim().toLowerCase() === me || (user.id && (p.author_id || p.authorId) === user.id)
                    }).length}
                  </em>
                </button>
              ) : null}
              {FORUM_SUBJECTS.map((subj) => {
                const count = posts.filter((p) => (p.subject || 'Chuyên đề chung') === subj).length
                return (
                  <button
                    key={subj}
                    type="button"
                    className={`forum-side-item ${forumSubject === subj ? 'active' : ''}`}
                    onClick={() => setForumSubject(subj)}
                  >
                    <span><i className="fa-solid fa-hashtag" /> {subj}</span>
                    <em>{count}</em>
                  </button>
                )
              })}
            </div>
            <div className="side-section" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => selectRoom('room_community')}
              >
                <i className="fa-solid fa-comments" /> Vào Chat Diễn Đàn
              </button>
            </div>
          </div>
        ) : (
          <div className="panel-empty" style={{ display: isMobile ? 'grid' : 'none' }}>
            <div>
              <div className="hero-mark">
                <i className="fa-solid fa-graduation-cap" />
              </div>
              <h2>EduShare</h2>
              <p>Chọn mục bên dưới để tiếp tục trên điện thoại.</p>
            </div>
          </div>
        )}
      </aside>

      <main className="main-panel">
        {tab === 'chat' ? (
          activeRoom ? (
            <>
              <header className="chat-head">
                <div className="chat-head-left">
                  <button type="button" className="back-btn" onClick={() => setMobileChatOpen(false)}>
                    <i className="fa-solid fa-arrow-left" />
                  </button>
                  <div className="room-avatar" style={{ width: 40, height: 40, fontSize: 14 }}>
                    {activeRoom.type === 'direct' && activeRoom.avatar ? (
                      <img src={activeRoom.avatar} alt="" />
                    ) : (
                      <i className="fa-solid fa-users" />
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h2>{activeRoom.name}</h2>
                    <p className="sub">
                      {activeRoom.type === 'direct'
                        ? 'Trò chuyện cá nhân'
                        : `${activeRoom.members_count || activeRoom.members?.length || 0} thành viên`}
                    </p>
                  </div>
                </div>
                <div className="chat-tools">
                  {activeRoom.type === 'direct' ? (
                    <>
                      <button type="button" className="tool" title="Gọi thoại 1-1 (đổ chuông)" onClick={() => startCall('audio')}>
                        <i className="fa-solid fa-phone" />
                      </button>
                      <button type="button" className="tool" title="Gọi video 1-1 (đổ chuông, chia sẻ màn hình)" onClick={() => startCall('video')}>
                        <i className="fa-solid fa-video" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="tool tool-meet"
                      title="Vào phòng họp nhóm — mọi thành viên có thể tham gia, không đổ chuông"
                      onClick={openRoomMeeting}
                    >
                      <i className="fa-solid fa-people-group" />
                      <span>Họp nhóm</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`tool ${drawerOpen ? 'active' : ''}`}
                    title="Ảnh / Video, File & Link đã chia sẻ"
                    onClick={() => setDrawerOpen((v) => !v)}
                  >
                    <i className="fa-solid fa-table-columns" />
                  </button>
                </div>
              </header>

              <div className="chat-body-split">
                <div className="chat-stream-col">

              {latestPinned ? (
                <div className="pinned-banner" onClick={() => jumpToMessage(latestPinned.id)}>
                  <i className="fa-solid fa-thumbtack" />
                  <div className="pinned-banner-body">
                    <strong>Tin nhắn đã ghim {pinnedMessages.length > 1 ? `(${pinnedMessages.length})` : ''}</strong>
                    <span>
                      {latestPinned.text ||
                        (latestPinned.attachment
                          ? `[${isImageAttachment(latestPinned.attachment) ? 'Hình ảnh' : isVideoAttachment(latestPinned.attachment) ? 'Video' : 'Tệp'}] ${latestPinned.attachment.title || ''}`
                          : '')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-att-mini"
                    onClick={(e) => {
                      e.stopPropagation()
                      setSavedOpen('pinned')
                    }}
                  >
                    Xem tất cả
                  </button>
                </div>
              ) : null}

              <MessageList
                messages={messages}
                meEmail={user.email}
                multiSelectMode={multiSelect}
                selectedMsgIds={selectedIds}
                onToggleSelect={toggleSelectMsg}
                onContextMenu={(x, y, msg) => setCtxMenu({ x, y, msg })}
                onCopy={(msg, kind) => toast(msg, kind || 'success')}
                onPreview={(att) => setPreviewAtt(att)}
                onDownload={(att) => downloadAttachment(att, toast)}
                onShare={(msg) => {
                  if (requireAuth()) setShareMsgs([msg])
                }}
                onJumpToMsg={jumpToMessage}
                onOpenContact={(card) => {
                  if (card?.email) openDirectWith(card.email)
                }}
                onJoinMeeting={(att) => {
                  if (meetingRef.current || callRef.current) return
                  setMeeting(
                    buildMeetingPayload({
                      id: att.meeting_id,
                      title: `${att.title || 'Họp nhóm'} · ${activeRoom.name}`,
                      media: att.media || 'video',
                      roomId: activeRoom.id,
                    }),
                  )
                }}
              />

              {multiSelect ? (
                <div className="multiselect-bar">
                  <span>
                    Đã chọn <strong>{selectedIds.length}</strong> tin nhắn
                  </span>
                  <div className="multiselect-actions">
                    <button
                      type="button"
                      className="btn-att-mini primary"
                      disabled={!selectedIds.length}
                      onClick={() => {
                        if (!requireAuth()) return
                        const chosen = messages.filter((m) => selectedIds.includes(m.id))
                        if (chosen.length) setShareMsgs(chosen)
                      }}
                    >
                      <i className="fa-solid fa-share" /> Chia sẻ
                    </button>
                    {messages.some((m) => selectedIds.includes(m.id) && isDownloadableAttachment(m.attachment)) ? (
                      <button
                        type="button"
                        className="btn-att-mini"
                        onClick={async () => {
                          const list = messages.filter(
                            (m) => selectedIds.includes(m.id) && isDownloadableAttachment(m.attachment),
                          )
                          for (const m of list) {
                            await downloadAttachment(m.attachment, toast)
                          }
                        }}
                      >
                        <i className="fa-solid fa-download" /> Tải về
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn-att-mini danger"
                      disabled={!selectedIds.length}
                      onClick={async () => {
                        if (!requireAuth()) return
                        const list = messages.filter((m) => selectedIds.includes(m.id))
                        for (const m of list) {
                          await deleteMessageForMe(m)
                        }
                        setMultiSelect(false)
                        setSelectedIds([])
                      }}
                    >
                      <i className="fa-regular fa-trash-can" /> Xóa
                    </button>
                    <button
                      type="button"
                      className="btn-att-mini"
                      onClick={() => {
                        setMultiSelect(false)
                        setSelectedIds([])
                      }}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              ) : null}

              {replyTo ? (
                <div className="reply-preview-bar">
                  <div className="reply-preview-body">
                    <strong>Trả lời {replyTo.sender_name || 'thành viên'}</strong>
                    <span>
                      {replyTo.text ||
                        (replyTo.attachment
                          ? `[${isImageAttachment(replyTo.attachment) ? 'Hình ảnh' : isVideoAttachment(replyTo.attachment) ? 'Video' : 'Tệp'}] ${replyTo.attachment.title || ''}`
                          : '')}
                    </span>
                  </div>
                  <button type="button" className="icon-btn" onClick={() => setReplyTo(null)} title="Hủy trả lời">
                    <i className="fa-solid fa-xmark" />
                  </button>
                </div>
              ) : null}

              <div className="composer">
                {isGuest(user) ? (
                  <div className="locked">
                    <span>Đăng nhập để nhắn tin và họp nhóm.</span>
                    <button type="button" className="btn-primary" style={{ width: 'auto', padding: '0 14px' }} onClick={() => setAuthOpen(true)}>
                      Đăng nhập
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="composer-tools">
                      <button
                        type="button"
                        className={`icon-btn ${toolPop === 'emoji' ? 'active' : ''}`}
                        title="Emoji"
                        onClick={() => setToolPop((p) => (p === 'emoji' ? null : 'emoji'))}
                      >
                        <i className="fa-regular fa-face-smile" />
                      </button>
                      <button type="button" className="icon-btn" title="Gửi ảnh / video" onClick={() => imageRef.current?.click()}>
                        <i className="fa-regular fa-image" />
                      </button>
                      <button type="button" className="icon-btn" title="Đính kèm tệp" onClick={() => fileRef.current?.click()}>
                        <i className="fa-solid fa-paperclip" />
                      </button>
                      <button
                        type="button"
                        className={`icon-btn ${toolPop === 'contact' ? 'active' : ''}`}
                        title="Gửi danh thiếp"
                        onClick={() => setToolPop((p) => (p === 'contact' ? null : 'contact'))}
                      >
                        <i className="fa-regular fa-address-card" />
                      </button>
                      <button
                        type="button"
                        className={`icon-btn has-caret ${toolPop === 'shot' || screenshotOpen ? 'active' : ''}`}
                        title="Chụp / cắt ảnh"
                        onClick={() => setToolPop((p) => (p === 'shot' ? null : 'shot'))}
                      >
                        <i className="fa-solid fa-scissors" />
                      </button>
                      <button
                        type="button"
                        className={`icon-btn ${toolPop === 'format' ? 'active' : ''}`}
                        title="Định dạng chữ"
                        onClick={() => setToolPop((p) => (p === 'format' ? null : 'format'))}
                      >
                        <i className="fa-solid fa-font" />
                      </button>
                      <button
                        type="button"
                        className={`icon-btn ${toolPop === 'quick' ? 'active' : ''}`}
                        title="Tin nhắn nhanh"
                        onClick={() => setToolPop((p) => (p === 'quick' ? null : 'quick'))}
                      >
                        <i className="fa-solid fa-bolt" />
                      </button>
                      <button
                        ref={bankBtnRef}
                        type="button"
                        className={`icon-btn ${toolPop === 'bank' || bankQuickOpen ? 'active' : ''}`}
                        title="Gửi nhanh số tài khoản"
                        onClick={async () => {
                          if (toolPop === 'bank') {
                            setToolPop(null)
                            setBankQuickOpen(false)
                            return
                          }
                          try {
                            const res = await api('/api/bank-accounts')
                            setBankAccounts(res.accounts || [])
                          } catch (ex) {
                            toast(ex.message || 'Không tải được STK', 'error')
                            return
                          }
                          setBankQuickOpen(true)
                          setToolPop('bank')
                        }}
                      >
                        <i className="fa-solid fa-credit-card" />
                      </button>
                      <button
                        type="button"
                        className={`icon-btn ${toolPop === 'more' ? 'active' : ''}`}
                        title="Thêm"
                        onClick={() => setToolPop((p) => (p === 'more' ? null : 'more'))}
                      >
                        <i className="fa-solid fa-ellipsis" />
                      </button>

                      <EmojiPickerPop
                        open={toolPop === 'emoji'}
                        onClose={closeToolPops}
                        onPick={(emoji) => {
                          applyTextEdit(insertAtCursor(textRef.current, emoji))
                          closeToolPops()
                        }}
                      />
                      <ContactCardPop
                        open={toolPop === 'contact'}
                        onClose={closeToolPops}
                        user={user}
                        friends={friendsData.friends || []}
                        onSend={(card) => {
                          closeToolPops()
                          sendMessage(card, '')
                        }}
                      />
                      <ScreenshotMenuPop
                        open={toolPop === 'shot'}
                        onClose={closeToolPops}
                        onCapture={() => {
                          closeToolPops()
                          if (!navigator.mediaDevices?.getDisplayMedia) {
                            toast('Trình duyệt / thiết bị này không hỗ trợ chụp màn hình', 'error')
                            return
                          }
                          setScreenshotSeed(null)
                          setScreenshotOpen(true)
                        }}
                        onPickImage={() => {
                          closeToolPops()
                          cropImageRef.current?.click()
                        }}
                      />
                      <FormatTextPop
                        open={toolPop === 'format'}
                        onClose={closeToolPops}
                        onFormat={(it) => {
                          applyTextEdit(wrapTextareaSelection(textRef.current, it.before, it.after))
                          closeToolPops()
                        }}
                      />
                      <QuickReplyPop
                        open={toolPop === 'quick'}
                        onClose={closeToolPops}
                        userEmail={user.email}
                        toast={toast}
                        onPick={(msg) => {
                          closeToolPops()
                          sendMessage(null, msg)
                        }}
                      />
                      <BankQuickSend
                        open={toolPop === 'bank' && bankQuickOpen}
                        accounts={bankAccounts}
                        onClose={() => {
                          setBankQuickOpen(false)
                          closeToolPops()
                        }}
                        onManage={() => {
                          setBankQuickOpen(false)
                          closeToolPops()
                          setBankManageOpen(true)
                        }}
                        onPick={(acc) => {
                          setBankQuickOpen(false)
                          closeToolPops()
                          sendMessage(
                            {
                              type: 'bank_account',
                              bank_code: acc.bank_code,
                              bank_name: acc.bank_name,
                              account_number: acc.account_number,
                              account_holder: acc.account_holder,
                            },
                            '',
                          )
                        }}
                      />
                      <ComposerMorePop
                        open={toolPop === 'more'}
                        onClose={closeToolPops}
                        items={[
                          {
                            id: 'meet',
                            icon: 'fa-people-group',
                            label: activeRoom.type === 'direct' ? 'Mở họp với người này' : 'Họp nhóm',
                            onClick: () => {
                              closeToolPops()
                              if (activeRoom.type === 'direct') startCall('video')
                              else openRoomMeeting()
                            },
                          },
                          {
                            id: 'geochalk',
                            icon: 'fa-compass-drafting',
                            label: 'Mở GeoChalk',
                            onClick: () => {
                              closeToolPops()
                              window.open('https://math.vn-ai.cloud/geochalk/geochalk.html', '_blank', 'noopener')
                            },
                          },
                        ]}
                      />

                      <input ref={fileRef} className="hidden-file" type="file" onChange={onPickFile} />
                      <input
                        ref={imageRef}
                        className="hidden-file"
                        type="file"
                        accept="image/*,video/*"
                        onChange={onPickFile}
                      />
                      <input
                        ref={cropImageRef}
                        className="hidden-file"
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ''
                          if (!file) return
                          const reader = new FileReader()
                          reader.onload = () => {
                            const dataUrl = String(reader.result || '')
                            const img = new Image()
                            img.onload = () => {
                              setScreenshotSeed({ dataUrl, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height })
                              setScreenshotOpen(true)
                            }
                            img.onerror = () => toast('Không đọc được ảnh', 'error')
                            img.src = dataUrl
                          }
                          reader.onerror = () => toast('Không đọc được ảnh', 'error')
                          reader.readAsDataURL(file)
                        }}
                      />
                    </div>
                    <div className="composer-row">
                      <textarea
                        ref={textRef}
                        rows={1}
                        placeholder="Nhập tin nhắn…"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey && !e.repeat) {
                            e.preventDefault()
                            sendMessage()
                          }
                        }}
                      />
                      <button type="button" className="send-btn" disabled={sending || !text.trim()} onClick={() => sendMessage()} aria-label="Gửi">
                        <i className="fa-solid fa-paper-plane" />
                      </button>
                    </div>
                  </>
                )}
              </div>
                </div>
                <ChatMediaDrawer
                  open={drawerOpen}
                  room={activeRoom}
                  messages={messages}
                  onClose={() => setDrawerOpen(false)}
                  onPreview={(att) => setPreviewAtt(att)}
                  onDownload={(att) => downloadAttachment(att, toast)}
                  onOpenSaved={(t) => setSavedOpen(t)}
                />
              </div>
            </>
          ) : (
            <div className="panel-empty">
              <div>
                <div className="hero-mark">
                  <i className="fa-solid fa-comments" />
                </div>
                <h2>Chọn một hội thoại</h2>
                <p>EduShare giúp lớp học trao đổi tài liệu, nhắn tin và họp trực tuyến trên mọi thiết bị.</p>
              </div>
            </div>
          )
        ) : null}

        {tab === 'forum' ? (
          <ForumView
            posts={posts}
            setPosts={setPosts}
            subject={forumSubject}
            setSubject={setForumSubject}
            search={forumSearch}
            setSearch={setForumSearch}
            user={user}
            isGuestUser={isGuest(user)}
            rooms={rooms}
            requireAuth={requireAuth}
            onOpenAuth={() => setAuthOpen(true)}
            onOpenModalCompose={() => setCreatePostOpen(true)}
            onOpenForumChat={() => selectRoom('room_community')}
            onPreviewAttachment={(att) => setPreviewAtt(att)}
            onDownloadAttachment={(att) => downloadAttachment(att, toast)}
            onRefreshRooms={loadRooms}
            toast={toast}
          />
        ) : null}

        {tab === 'contacts' ? (
          <div className="page">
            <div className="page-head page-head-row">
              <div>
                <h2>Danh bạ học tập</h2>
                <p>Bạn bè, lời mời và thành viên EduShare</p>
              </div>
              <button type="button" className="btn-primary" style={{ width: 'auto', padding: '0 16px' }} onClick={() => (requireAuth() ? setAddFriendOpen(true) : null)}>
                <i className="fa-solid fa-user-plus" /> Thêm bạn
              </button>
            </div>
            {friendsData.pending_received.length ? (
              <div className="contacts-block">
                <h3>Lời mời kết bạn</h3>
                <div className="contacts-grid">
                  {friendsData.pending_received.map((f) => (
                    <div className="contact-card" key={`pend-${f.email}`}>
                      <img src={f.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${f.email}`} alt="" />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ display: 'block' }}>{f.name}</strong>
                        <span style={{ fontSize: 12, color: 'var(--mute)' }}>{f.email}</span>
                        <div className="contact-actions">
                          <button type="button" className="btn-mini accept" onClick={() => respondFriend(f.email, 'accept')}>Chấp nhận</button>
                          <button type="button" className="btn-mini reject" onClick={() => respondFriend(f.email, 'reject')}>Từ chối</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="contacts-block">
              <h3>Bạn bè ({friendsData.friends.length})</h3>
              <div className="contacts-grid">
                {friendsData.friends.length === 0 ? <div className="muted pad">Chưa có bạn bè. Bấm Thêm bạn để kết nối.</div> : null}
                {friendsData.friends.map((f) => (
                  <div className="contact-card" key={`fr-${f.email}`}>
                    <img src={f.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${f.email}`} alt="" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ display: 'block' }}>{f.name}</strong>
                      <span style={{ fontSize: 12, color: 'var(--mute)' }}>{f.role_title || f.sub_info || f.email}</span>
                      <div className="contact-actions">
                        <button type="button" className="btn-mini accept" onClick={() => openDirectWith(f.email)}>Nhắn tin</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="contacts-block">
              <h3>Thành viên hệ thống</h3>
              <div className="contacts-grid">
                {users
                  .filter((u) => (u.email || '').toLowerCase() !== (user.email || '').toLowerCase())
                  .map((u) => {
                    const email = (u.email || '').toLowerCase()
                    const isFriend = friendsData.friends.some((f) => (f.email || '').toLowerCase() === email)
                    return (
                      <div className="contact-card" key={u.id || u.email}>
                        <img src={u.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${u.email}`} alt="" />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <strong style={{ display: 'block' }}>{u.name}</strong>
                          <span style={{ fontSize: 12, color: 'var(--mute)' }}>{u.roleTitle || u.subInfo || u.email}</span>
                          <div className="contact-actions">
                            {isFriend ? (
                              <button type="button" className="btn-mini accept" onClick={() => openDirectWith(u.email)}>Nhắn tin</button>
                            ) : (
                              <button
                                type="button"
                                className="btn-mini accept"
                                onClick={async () => {
                                  if (!requireAuth()) return
                                  try {
                                    const res = await api('/api/friends/request', 'POST', {
                                      requester_email: user.email,
                                      receiver_email: u.email,
                                    })
                                    toast(res.message || 'Đã gửi lời mời', 'success')
                                    loadFriends()
                                    if (res.room_id) {
                                      await loadRooms()
                                      selectRoom(res.room_id)
                                    }
                                  } catch (ex) {
                                    toast(ex.message || 'Gửi lời mời thất bại', 'error')
                                  }
                                }}
                              >
                                Kết bạn
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'me' ? (
          <div className="page">
            <div className="page-head">
              <h2>Cá nhân</h2>
            </div>
            <div className="me-card">
              <img src={user.avatar} alt="" />
              <div>
                <strong style={{ fontSize: 18 }}>{user.name}</strong>
                <div style={{ opacity: 0.9, fontSize: 13 }}>{isGuest(user) ? 'Chưa đăng nhập' : user.email}</div>
                {!isGuest(user) && (user.subInfo || user.sub_info) ? (
                  <div style={{ opacity: 0.8, fontSize: 12, marginTop: 4 }}>{user.subInfo || user.sub_info}</div>
                ) : null}
              </div>
            </div>
            <div className="me-menu">
              <button type="button" className="me-item" onClick={() => (isGuest(user) ? setAuthOpen(true) : setProfileOpen(true))}>
                <span className="me-ico"><i className="fa-solid fa-id-card" /></span>
                Hồ sơ của bạn
              </button>
              <button
                type="button"
                className="me-item"
                onClick={() => (isGuest(user) ? setAuthOpen(true) : setAddFriendOpen(true))}
              >
                <span className="me-ico" style={{ background: '#22c55e' }}><i className="fa-solid fa-user-plus" /></span>
                Thêm bạn
              </button>
              <button
                type="button"
                className="me-item"
                onClick={() => (isGuest(user) ? setAuthOpen(true) : setCreateGroupOpen(true))}
              >
                <span className="me-ico" style={{ background: '#0ea5e9' }}><i className="fa-solid fa-users" /></span>
                Tạo nhóm học tập
              </button>
              <button
                type="button"
                className="me-item"
                onClick={() => (isGuest(user) ? setAuthOpen(true) : setJoinGroupOpen(true))}
              >
                <span className="me-ico" style={{ background: '#8b5cf6' }}><i className="fa-solid fa-key" /></span>
                Tham gia nhóm bằng mã
              </button>
              <button type="button" className="me-item" onClick={() => (isGuest(user) ? setAuthOpen(true) : logout())}>
                <span className="me-ico" style={{ background: isGuest(user) ? 'var(--sky)' : 'var(--rose)' }}>
                  <i className={`fa-solid ${isGuest(user) ? 'fa-right-to-bracket' : 'fa-arrow-right-from-bracket'}`} />
                </span>
                {isGuest(user) ? 'Đăng nhập' : 'Đăng xuất'}
              </button>
            </div>
          </div>
        ) : null}
      </main>

      <nav className="bottom-nav">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`nav-btn ${tab === t.id ? 'active' : ''}`}
            onClick={() => {
              setTab(t.id)
              setMobileChatOpen(false)
            }}
          >
            <i className={`fa-solid ${t.icon}`} />
            <span className="nav-label">{t.label}</span>
          </button>
        ))}
      </nav>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={(res) => {
          saveToken(res.access_token)
          saveUser(res.user)
          setUser(res.user)
          loadRooms()
          toast(`Xin chào ${res.user?.name || ''}!`, 'success')
        }}
      />
      <AddFriendModal
        open={addFriendOpen}
        onClose={() => setAddFriendOpen(false)}
        user={user}
        toast={toast}
        onDone={() => {
          loadFriends()
          loadRooms()
        }}
      />
      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        user={user}
        toast={toast}
        onSaved={(next) => {
          setUser(next)
          saveUser(next)
          loadRooms()
        }}
      />
      <BankAccountsManageModal
        open={bankManageOpen}
        onClose={() => setBankManageOpen(false)}
        toast={toast}
        onChanged={(list) => setBankAccounts(list)}
      />
      <ScreenshotCapture
        open={screenshotOpen}
        seedImage={screenshotSeed}
        onClose={() => {
          setScreenshotOpen(false)
          setScreenshotSeed(null)
        }}
        toast={toast}
        onCapture={(file) => {
          const preview = URL.createObjectURL(file)
          sendMessage({
            title: file.name,
            file_type: 'image',
            mime_type: 'image/png',
            file_size: `${Math.max(1, Math.round(file.size / 1024))} KB`,
            local_preview_url: preview,
            _rawFile: file,
          })
        }}
      />
      <CreateGroupModal
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        user={user}
        toast={toast}
        onCreated={(res) => {
          loadRooms().then(() => {
            if (res.room_id) selectRoom(res.room_id)
          })
        }}
      />
      <JoinGroupModal
        open={joinGroupOpen}
        onClose={() => setJoinGroupOpen(false)}
        user={user}
        toast={toast}
        onJoined={(res) => {
          loadRooms().then(() => {
            if (res.room_id) selectRoom(res.room_id)
          })
        }}
      />
      <CreatePostModal
        open={createPostOpen}
        onClose={() => setCreatePostOpen(false)}
        user={user}
        toast={toast}
        onCreated={(post) => {
          if (post?.id) setPosts((prev) => [post, ...prev.filter((p) => p.id !== post.id)])
          else {
            api('/api/posts')
              .then((d) => setPosts(Array.isArray(d) ? d : d.posts || []))
              .catch(() => {})
          }
        }}
      />
      <MeetingLayer
        meeting={meeting}
        iceServers={iceServers}
        sendWs={sendWs}
        meetListenerRef={meetListenerRef}
        shareBase={location.origin}
        onClose={leaveMeeting}
      />
      <CallOverlay call={call} onAccept={acceptCall} onDecline={declineCall} onCancel={cancelCall} />
      <MessageContextMenu
        state={ctxMenu}
        meEmail={user.email}
        isGuestUser={isGuest(user)}
        onClose={() => setCtxMenu(null)}
        onAction={handleContextAction}
        onReact={reactToMessage}
      />
      <MediaPreviewModal
        att={previewAtt}
        mediaItems={previewMediaItems}
        onSelectAtt={(att) => setPreviewAtt(att)}
        onClose={() => setPreviewAtt(null)}
        onDownload={(att) => downloadAttachment(att, toast)}
        toast={toast}
      />
      <MessageDetailModal
        msg={detailMsg}
        roomName={activeRoom?.name}
        onClose={() => setDetailMsg(null)}
        onTogglePin={togglePinMessage}
        onToggleStar={toggleStarMessage}
      />
      <ShareMessageModal
        open={Boolean(shareMsgs?.length)}
        msgs={shareMsgs}
        rooms={rooms}
        user={user}
        onClose={() => setShareMsgs(null)}
        toast={toast}
        onDone={() => {
          setMultiSelect(false)
          setSelectedIds([])
          loadRooms()
        }}
      />
      <SavedMessagesModal
        open={Boolean(savedOpen)}
        initialTab={savedOpen || 'starred'}
        messages={messages}
        roomName={activeRoom?.name}
        onClose={() => setSavedOpen(null)}
        onJump={jumpToMessage}
        onDetail={(m) => setDetailMsg(m)}
        onTogglePin={togglePinMessage}
        onToggleStar={toggleStarMessage}
      />
      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
