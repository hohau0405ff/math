import { useEffect, useRef, useState } from 'react'

const DEFAULT_ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
]

export function newCallId() {
  const a = new Uint8Array(12)
  crypto.getRandomValues(a)
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function roomMeetingId(roomId) {
  return `EduShare-${String(roomId || 'room').replace(/[^a-zA-Z0-9]/g, '').slice(0, 48)}`
}

export function callMeetingId(callId) {
  return `EduShareCall-${callId}`
}

export function guestPeerId() {
  let id = sessionStorage.getItem('edushare_guest_peer')
  if (!id) {
    id = `guest_${newCallId().slice(0, 10)}`
    sessionStorage.setItem('edushare_guest_peer', id)
  }
  return id
}

function startTone(kind) {
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (!Ctx) return () => {}
  let ctx
  try {
    ctx = new Ctx()
  } catch {
    return () => {}
  }
  const beep = (freqs, dur) => {
    const t = ctx.currentTime
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.03)
    gain.gain.setValueAtTime(0.12, t + dur - 0.05)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    gain.connect(ctx.destination)
    freqs.forEach((f) => {
      const o = ctx.createOscillator()
      o.frequency.value = f
      o.connect(gain)
      o.start(t)
      o.stop(t + dur)
    })
  }
  const play =
    kind === 'incoming'
      ? () => {
          beep([880, 1320], 0.35)
          setTimeout(() => beep([880, 1320], 0.35), 450)
          navigator.vibrate?.([300, 150, 300])
        }
      : () => beep([440, 480], 1.6)
  play()
  const timer = setInterval(play, kind === 'incoming' ? 2000 : 4000)
  return () => {
    clearInterval(timer)
    navigator.vibrate?.(0)
    ctx.close().catch(() => {})
  }
}

export function CallOverlay({ call, onAccept, onDecline, onCancel }) {
  const status = call?.status
  useEffect(() => {
    if (status !== 'incoming' && status !== 'outgoing') return undefined
    return startTone(status)
  }, [status])

  if (!call) return null
  const isVideo = call.media !== 'audio'
  const kindLabel = isVideo ? 'Gọi video 1-1' : 'Gọi thoại 1-1'
  let subtitle = ''
  if (status === 'incoming') subtitle = `${kindLabel} đến…`
  else if (status === 'outgoing') subtitle = `Đang đổ chuông · ${kindLabel}`
  else subtitle = call.reason || 'Cuộc gọi đã kết thúc'

  return (
    <div className={`call-overlay ${status}`}>
      <div className="call-card" role="dialog" aria-live="assertive">
        <div className="call-mode-badge">
          <i className={`fa-solid ${isVideo ? 'fa-video' : 'fa-phone'}`} />
          Cuộc gọi riêng
        </div>
        <div className="call-ava-wrap">
          <span className="call-pulse" />
          <img
            className="call-ava"
            src={call.peerAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${call.peerEmail || 'u'}`}
            alt=""
          />
        </div>
        <h3>{call.peerName || call.peerEmail}</h3>
        <p>{subtitle}</p>
        <div className="call-actions">
          {status === 'incoming' ? (
            <>
              <button type="button" className="call-btn decline" onClick={onDecline} aria-label="Từ chối">
                <i className="fa-solid fa-phone-slash" />
                <span>Từ chối</span>
              </button>
              <button type="button" className="call-btn accept" onClick={onAccept} aria-label="Trả lời">
                <i className={`fa-solid ${isVideo ? 'fa-video' : 'fa-phone'}`} />
                <span>Trả lời</span>
              </button>
            </>
          ) : null}
          {status === 'outgoing' ? (
            <button type="button" className="call-btn decline" onClick={onCancel} aria-label="Hủy cuộc gọi">
              <i className="fa-solid fa-phone-slash" />
              <span>Hủy</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function streamVideoSig(stream) {
  if (!stream) return ''
  return stream
    .getVideoTracks()
    .map((t) => `${t.id}:${t.readyState}:${t.enabled}`)
    .join('|')
}

function VideoView({ stream, muted, mirror, className }) {
  const ref = useRef(null)
  const sig = streamVideoSig(stream)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const play = () => {
      if (!el.paused) return
      const p = el.play?.()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    }
    // Gán lại srcObject cùng reference sẽ nạp lại phần tử (bắn lại loadedmetadata) → chỉ gán khi stream đổi
    if (el.srcObject !== stream) el.srcObject = stream || null
    el.muted = muted !== false
    el.defaultMuted = muted !== false
    el.playsInline = true
    el.setAttribute('playsinline', 'true')
    el.setAttribute('webkit-playsinline', 'true')
    play()
    // Một nhịp sau khi track sẵn sàng (DroidCam / USB cam chậm)
    const retry = window.setTimeout(play, 250)
    const onMeta = () => play()
    el.addEventListener('loadedmetadata', onMeta)
    // Track được thêm vào stream đang phát: Chrome cần nạp lại một lần mới vẽ track mới
    const onAdd = () => {
      el.srcObject = null
      el.srcObject = stream || null
      play()
    }
    const onRemove = () => play()
    stream?.addEventListener?.('addtrack', onAdd)
    stream?.addEventListener?.('removetrack', onRemove)
    stream?.getVideoTracks?.().forEach((t) => {
      t.addEventListener('unmute', play)
      t.addEventListener('ended', onRemove)
    })
    return () => {
      window.clearTimeout(retry)
      el.removeEventListener('loadedmetadata', onMeta)
      stream?.removeEventListener?.('addtrack', onAdd)
      stream?.removeEventListener?.('removetrack', onRemove)
      stream?.getVideoTracks?.().forEach((t) => {
        t.removeEventListener('unmute', play)
        t.removeEventListener('ended', onRemove)
      })
    }
  }, [stream, muted, sig])
  return (
    <video
      ref={ref}
      className={className}
      autoPlay
      playsInline
      muted={muted !== false}
      style={mirror ? { transform: 'scaleX(-1)' } : undefined}
    />
  )
}

/** Phát tiếng remote riêng — video luôn muted để tránh autoplay chặn / echo.
 *  Không dùng p.muted của signaling để mute thẻ <audio> (phía người nói đã tắt audioTrack.enabled = false). */
function RemoteAudio({ stream }) {
  const ref = useRef(null)
  const sig = stream
    ? stream
        .getAudioTracks()
        .map((t) => `${t.id}:${t.readyState}:${t.enabled}`)
        .join('|')
    : ''
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const apply = () => {
      if (el.srcObject !== stream) el.srcObject = stream || null
      el.muted = false
      el.defaultMuted = false
      el.volume = 1
      stream?.getAudioTracks?.().forEach((t) => {
        t.enabled = true
      })
      const p = el.play?.()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    }
    apply()
    const retry = window.setTimeout(apply, 300)
    el.addEventListener('loadedmetadata', apply)
    stream?.addEventListener?.('addtrack', apply)
    stream?.addEventListener?.('removetrack', apply)
    stream?.getAudioTracks?.().forEach((t) => {
      t.addEventListener('unmute', apply)
    })
    return () => {
      window.clearTimeout(retry)
      el.removeEventListener('loadedmetadata', apply)
      stream?.removeEventListener?.('addtrack', apply)
      stream?.removeEventListener?.('removetrack', apply)
      stream?.getAudioTracks?.().forEach((t) => {
        t.removeEventListener('unmute', apply)
      })
    }
  }, [stream, sig])
  return <audio ref={ref} autoPlay playsInline className="meet-remote-audio" />
}

function AvatarFallback({ name, avatar }) {
  return (
    <div className="meet-tile-fallback">
      <img src={avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${name || 'u'}`} alt="" />
    </div>
  )
}

const MEET_EMOJIS = ['👍', '👏', '❤️', '😂', '🎉', '😮']
// F5 + getUserMedia + join lại thường mất 15–30s; chờ đủ lâu trước khi coi là kết thúc
const CALL_PEER_GRACE_MS = 45000

function formatMeetClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function pickRecorderMime(withAudio = true) {
  const types = withAudio
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  if (typeof MediaRecorder === 'undefined') return ''
  return types.find((t) => MediaRecorder.isTypeSupported(t)) || ''
}

function downloadRecordingBlob(blob, meetingId) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `EduShare-hop-${(meetingId || 'room').replace(/[^\w.-]+/g, '_').slice(0, 40)}-${stamp}.webm`
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    URL.revokeObjectURL(a.href)
    a.remove()
  }, 1500)
}

function PersonTile({ stream, name, muted, camOff, self, avatar, sharing, compact, handRaised, pinned, onPin, conn }) {
  const videoTracks = stream?.getVideoTracks?.() || []
  // Hiện khi còn track video (kể cả đang mute tạm của browser) — trừ khi user tắt cam
  const showVideo = !!(stream && !camOff && videoTracks.some((t) => t.readyState !== 'ended' && t.enabled))
  return (
    <div
      className={`meet-tile ${self ? 'self' : ''} ${compact ? 'compact' : ''} ${sharing ? 'is-sharing' : ''} ${pinned ? 'is-pinned' : ''} ${handRaised ? 'hand-up' : ''} ${showVideo ? 'has-video' : 'no-video'}`}
      onDoubleClick={() => onPin?.()}
      title={onPin ? 'Nhấp đúp để ghim / bỏ ghim' : undefined}
    >
      {showVideo ? (
        <VideoView key={streamVideoSig(stream) || 'v'} stream={stream} muted mirror={!!self && !sharing} />
      ) : (
        <AvatarFallback name={name} avatar={avatar} />
      )}
      {!self && conn && conn !== 'connected' ? (
        <div className={`meet-conn-badge ${conn}`}>
          <i className={`fa-solid ${conn === 'failed' ? 'fa-triangle-exclamation' : 'fa-spinner fa-spin'}`} />
          {conn === 'failed' ? 'Không kết nối được' : 'Đang kết nối…'}
        </div>
      ) : null}
      {handRaised ? <span className="meet-hand-badge" title="Đang giơ tay">✋</span> : null}
      {pinned ? (
        <span className="meet-pin-badge">
          <i className="fa-solid fa-thumbtack" />
        </span>
      ) : null}
      <div className="meet-tile-chrome">
        <span className="meet-tile-name">
          {self ? 'Bạn' : name || 'Thành viên'}
          {sharing ? <em> · Đang trình chiếu</em> : null}
        </span>
        {muted ? (
          <span className="meet-mic-badge" title="Micro tắt">
            <i className="fa-solid fa-microphone-slash" />
          </span>
        ) : null}
      </div>
    </div>
  )
}

function MeetCtrl({ className = '', title, label, onClick, children }) {
  return (
    <button type="button" className={`meet-ctrl ${className}`} onClick={onClick} title={title || label}>
      <span className="meet-ctrl-ico">{children}</span>
      {label ? <span className="meet-ctrl-label">{label}</span> : null}
    </button>
  )
}

/**
 * Hội họp WebRTC — chia sẻ màn hình kiểu Google Meet:
 * - Giữ camera, thêm track màn hình riêng + renegotiate để mọi người nhận được
 * - Stage lớn hiện nội dung trình chiếu; filmstrip camera bên dưới / bên cạnh
 */
export function MeetingLayer({ meeting, iceServers, sendWs, meetListenerRef, onClose, shareBase }) {
  const [err, setErr] = useState('')
  const [ready, setReady] = useState(false)
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(meeting?.media !== 'audio')
  const [sharing, setSharing] = useState(false)
  const [handRaised, setHandRaised] = useState(false)
  const [peers, setPeers] = useState({})
  const [tick, setTick] = useState(0)
  const [panel, setPanel] = useState(null) // chat | people | null
  const [chatMsgs, setChatMsgs] = useState([])
  const [chatText, setChatText] = useState('')
  const [reactions, setReactions] = useState([])
  const [reactOpen, setReactOpen] = useState(false)
  const [pinnedId, setPinnedId] = useState(null)
  const [elapsed, setElapsed] = useState(0)
  const [linkCopied, setLinkCopied] = useState(false)
  const [recording, setRecording] = useState(false)
  const [recElapsed, setRecElapsed] = useState(0)
  const [recNotice, setRecNotice] = useState('')
  const chatEndRef = useRef(null)
  const startedAtRef = useRef(Date.now())

  const localStreamRef = useRef(null)
  const screenStreamRef = useRef(null)
  const recorderRef = useRef(null)
  const recChunksRef = useRef([])
  const recScreenStreamRef = useRef(null)
  const recSyncTimerRef = useRef(null)
  const recAudioCtxRef = useRef(null)
  const recAudioDestRef = useRef(null)
  const recAudioConnectedRef = useRef(new Set()) // trackId đã nối vào audioDest
  const recStartedAtRef = useRef(0)
  const recordingRef = useRef(false)
  const screenSendersRef = useRef(new Map()) // peerId -> RTCRtpSender
  const pcsRef = useRef(new Map())
  const audioStreamsRef = useRef(new Map()) // peerId -> MediaStream (chỉ audio)
  const cameraStreamsRef = useRef(new Map()) // peerId -> MediaStream (chỉ camera video)
  const screenStreamsRef = useRef(new Map()) // peerId -> MediaStream (chỉ screen video)
  const peerMetaRef = useRef(new Map())
  const expectedScreenTrackRef = useRef(new Map()) // peerId -> trackId
  const expectedScreenStreamRef = useRef(new Map()) // peerId -> streamId
  const pendingIceRef = useRef(new Map()) // peerId -> RTCIceCandidateInit[]
  const pendingOfferRef = useRef(new Set()) // peerId cần gửi lại offer khi stable
  const signalChainRef = useRef(new Map()) // peerId -> Promise
  const makingOfferRef = useRef(new Map())
  const ignoreOfferRef = useRef(new Map())
  const selfIdRef = useRef('')
  const meetingIdRef = useRef('')
  const meetingRef = useRef(meeting)
  const sendWsRef = useRef(sendWs)
  const onCloseRef = useRef(onClose)
  const iceRef = useRef(iceServers || DEFAULT_ICE)
  const readyToJoinRef = useRef(false)
  const joinedRef = useRef(false)
  const micOnRef = useRef(true)
  const camOnRef = useRef(meeting?.media !== 'audio')
  const sharingRef = useRef(false)
  const shareSurfaceRef = useRef('') // monitor | window | browser
  const handRaisedRef = useRef(false)
  const callEndTimerRef = useRef(null)
  const recStartingRef = useRef(false)
  const connStateRef = useRef(new Map()) // peerId -> connecting | connected | failed
  const reconnectTimersRef = useRef(new Map()) // peerId -> timeout

  meetingRef.current = meeting
  sendWsRef.current = sendWs
  onCloseRef.current = onClose
  iceRef.current = iceServers?.length ? iceServers : DEFAULT_ICE

  const bump = () => setTick((n) => n + 1)

  const syncPeersUi = () => {
    const next = {}
    peerMetaRef.current.forEach((meta, id) => {
      next[id] = {
        ...meta,
        stream: cameraStreamsRef.current.get(id) || null,
        audioStream: audioStreamsRef.current.get(id) || null,
        screenStream: screenStreamsRef.current.get(id) || null,
        conn: connStateRef.current.get(id) || 'connecting',
      }
    })
    setPeers(next)
  }

  const hasTurn = () =>
    (iceRef.current || []).some((s) => [].concat(s.urls || []).some((u) => /^turns?:/i.test(String(u))))

  const setConnState = (peerId, state) => {
    if (connStateRef.current.get(peerId) === state) return
    connStateRef.current.set(peerId, state)
    if (state === 'failed') {
      const name = peerMetaRef.current.get(peerId)?.name || peerId
      setErr(
        hasTurn()
          ? `Không kết nối được âm thanh/hình ảnh với ${name}. Đang thử lại…`
          : `Không kết nối được âm thanh/hình ảnh với ${name}: hai mạng chặn kết nối trực tiếp, máy chủ chưa cấu hình TURN relay.`,
      )
    } else if (state === 'connected') {
      setErr((cur) => (cur.startsWith('Không kết nối được âm thanh') ? '' : cur))
    }
    syncPeersUi()
  }

  const restartPeerIce = (peerId) => {
    const pc = pcsRef.current.get(peerId)
    if (!pc || pc.signalingState === 'closed') return
    try {
      pc.restartIce?.()
    } catch {
      /* ignore */
    }
    // Chỉ một bên chủ động gửi offer để tránh va chạm; bên polite vẫn restartIce() để đánh dấu cần ICE mới
    if (!politeToward(peerId)) enqueuePeerSignal(peerId, () => sendOfferTo(peerId, true))
  }

  const cleanupPc = (peerId) => {
    const pc = pcsRef.current.get(peerId)
    if (pc) {
      try {
        pc.ontrack = null
        pc.onicecandidate = null
        pc.onsignalingstatechange = null
        pc.onconnectionstatechange = null
        pc.close()
      } catch {
        /* ignore */
      }
      pcsRef.current.delete(peerId)
    }
    audioStreamsRef.current.delete(peerId)
    cameraStreamsRef.current.delete(peerId)
    screenStreamsRef.current.delete(peerId)
    screenSendersRef.current.delete(peerId)
    expectedScreenTrackRef.current.delete(peerId)
    expectedScreenStreamRef.current.delete(peerId)
    pendingIceRef.current.delete(peerId)
    pendingOfferRef.current.delete(peerId)
    signalChainRef.current.delete(peerId)
    makingOfferRef.current.delete(peerId)
    ignoreOfferRef.current.delete(peerId)
    connStateRef.current.delete(peerId)
    clearTimeout(reconnectTimersRef.current.get(peerId))
    reconnectTimersRef.current.delete(peerId)
  }

  const flushPendingIce = async (peerId, pc) => {
    const q = pendingIceRef.current.get(peerId)
    if (!q?.length || !pc.remoteDescription) return
    pendingIceRef.current.set(peerId, [])
    for (const cand of q) {
      try {
        await pc.addIceCandidate(cand)
      } catch (e) {
        if (!ignoreOfferRef.current.get(peerId)) console.warn('ice-flush', e)
      }
    }
  }

  const attachTrackToMap = (mapRef, peerId, track, kindHint) => {
    const map = mapRef.current
    let stream = map.get(peerId)
    if (!stream) {
      stream = new MediaStream()
      map.set(peerId, stream)
    }
    // Gỡ track cũ đã ended để giữ stream sạch
    stream.getTracks().forEach((old) => {
      if (old.readyState === 'ended' && old.id !== track.id) {
        try {
          stream.removeTrack(old)
        } catch {
          /* ignore */
        }
      }
    })
    if (!stream.getTracks().some((x) => x.id === track.id)) {
      try {
        stream.addTrack(track)
      } catch {
        /* ignore */
      }
    }
    track.onunmute = () => syncPeersUi()
    track.onmute = () => syncPeersUi()
    track.onended = () => {
      try {
        stream.removeTrack(track)
      } catch {
        /* ignore */
      }
      if (!stream.getTracks().length) map.delete(peerId)
      const meta = peerMetaRef.current.get(peerId)
      if (meta && kindHint === 'screen') {
        peerMetaRef.current.set(peerId, { ...meta, sharing: false })
        expectedScreenTrackRef.current.delete(peerId)
        expectedScreenStreamRef.current.delete(peerId)
      }
      syncPeersUi()
    }
  }

  const ensurePc = (peerId) => {
    if (pcsRef.current.has(peerId)) return pcsRef.current.get(peerId)
    const pc = new RTCPeerConnection({ iceServers: iceRef.current })
    pcsRef.current.set(peerId, pc)

    const local = localStreamRef.current
    local?.getTracks().forEach((t) => {
      if (t.readyState !== 'ended') pc.addTrack(t, local)
    })

    // Nếu đang share sẵn, gắn luôn track màn hình (giữ stream.id = screen.id để bên nhận khớp msid)
    const screen = screenStreamRef.current
    if (screen) {
      const st = screen.getVideoTracks()[0]
      if (st && st.readyState !== 'ended') {
        const sender = pc.addTrack(st, screen)
        screenSendersRef.current.set(peerId, sender)
        try {
          const params = sender.getParameters()
          if (!params.encodings?.length) params.encodings = [{}]
          params.encodings.forEach((enc) => {
            enc.scaleResolutionDownBy = 1
            enc.maxBitrate = 3_500_000
          })
          sender.setParameters(params)
        } catch {
          /* ignore */
        }
      }
    }

    pc.onicecandidate = (ev) => {
      if (!ev.candidate) return
      sendWsRef.current?.({
        type: 'rtc_ice',
        meeting_id: meetingIdRef.current,
        to: peerId,
        from: selfIdRef.current,
        candidate: ev.candidate.toJSON(),
      })
    }

    pc.onsignalingstatechange = () => {
      if (pc.signalingState === 'stable' && pendingOfferRef.current.has(peerId)) {
        pendingOfferRef.current.delete(peerId)
        sendOfferTo(peerId)
      }
    }

    pc.onconnectionstatechange = () => {
      if (pcsRef.current.get(peerId) !== pc) return
      const st = pc.connectionState
      clearTimeout(reconnectTimersRef.current.get(peerId))
      if (st === 'connected') {
        setConnState(peerId, 'connected')
      } else if (st === 'failed') {
        setConnState(peerId, 'failed')
        restartPeerIce(peerId)
      } else if (st === 'disconnected') {
        // Rớt mạng tạm thời thường tự hồi trong vài giây; quá lâu thì chủ động làm mới ICE
        setConnState(peerId, 'connecting')
        reconnectTimersRef.current.set(
          peerId,
          setTimeout(() => {
            if (pcsRef.current.get(peerId) === pc && pc.connectionState === 'disconnected') restartPeerIce(peerId)
          }, 5000),
        )
      } else if (st === 'connecting' || st === 'new') {
        if (connStateRef.current.get(peerId) !== 'failed') setConnState(peerId, 'connecting')
      }
    }

    pc.ontrack = (ev) => {
      const track = ev.track
      if (!track) return
      const inboundStreamId = ev.streams?.[0]?.id || ''

      if (track.kind === 'audio') {
        try {
          track.enabled = true
        } catch {
          /* ignore */
        }
        attachTrackToMap(audioStreamsRef, peerId, track, 'audio')
        syncPeersUi()
        bump()
        return
      }

      const settings = typeof track.getSettings === 'function' ? track.getSettings() : {}
      const expectedTrackId = expectedScreenTrackRef.current.get(peerId)
      const expectedStreamId = expectedScreenStreamRef.current.get(peerId)
      const surface = settings.displaySurface
      const isScreen =
        (expectedStreamId && inboundStreamId === expectedStreamId) ||
        (expectedTrackId && track.id === expectedTrackId) ||
        track.contentHint === 'detail' ||
        track.contentHint === 'text' ||
        surface === 'monitor' ||
        surface === 'window' ||
        surface === 'browser'

      if (isScreen) {
        const cam = cameraStreamsRef.current.get(peerId)
        if (cam?.getTracks().some((t) => t.id === track.id)) {
          try {
            cam.removeTrack(track)
          } catch {
            /* ignore */
          }
        }
        attachTrackToMap(screenStreamsRef, peerId, track, 'screen')
        const meta = peerMetaRef.current.get(peerId) || { name: peerId }
        peerMetaRef.current.set(peerId, { ...meta, sharing: true })
      } else {
        // Nếu peer đang báo sharing=true và đã có 1 camera live khác, mà chưa khớp ID (hiếm ở trình duyệt cũ) → phân loại screen
        const meta = peerMetaRef.current.get(peerId)
        const existingCamTracks = (cameraStreamsRef.current.get(peerId)?.getVideoTracks() || []).filter(
          (t) => t.id !== track.id && t.readyState !== 'ended',
        )
        if (meta?.sharing && existingCamTracks.length > 0 && !screenStreamsRef.current.get(peerId)?.getVideoTracks().length) {
          attachTrackToMap(screenStreamsRef, peerId, track, 'screen')
        } else {
          const screen = screenStreamsRef.current.get(peerId)
          if (screen?.getTracks().some((t) => t.id === track.id)) {
            try {
              screen.removeTrack(track)
            } catch {
              /* ignore */
            }
          }
          attachTrackToMap(cameraStreamsRef, peerId, track, 'camera')
        }
      }
      syncPeersUi()
      bump()
    }

    return pc
  }

  const sendOfferTo = async (peerId, iceRestart = false) => {
    const pc = ensurePc(peerId)
    if (makingOfferRef.current.get(peerId) || pc.signalingState !== 'stable') {
      pendingOfferRef.current.add(peerId)
      return
    }
    try {
      makingOfferRef.current.set(peerId, true)
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
        iceRestart,
      })
      if (pc.signalingState !== 'stable') {
        pendingOfferRef.current.add(peerId)
        return
      }
      await pc.setLocalDescription(offer)
      sendWsRef.current?.({
        type: 'rtc_offer',
        meeting_id: meetingIdRef.current,
        to: peerId,
        from: selfIdRef.current,
        sdp: pc.localDescription,
      })
    } catch (e) {
      console.warn('offer', e)
    } finally {
      makingOfferRef.current.set(peerId, false)
    }
  }

  const renegotiateAll = async () => {
    for (const peerId of Array.from(pcsRef.current.keys())) {
      await sendOfferTo(peerId)
    }
  }

  const politeToward = (peerId) => selfIdRef.current.localeCompare(peerId) < 0

  const connectToPeer = (peer) => {
    const peerId = peer.peer_id
    if (!peerId || peerId === selfIdRef.current) return
    peerMetaRef.current.set(peerId, {
      name: peer.name,
      avatar: peer.avatar,
      muted: !!peer.muted,
      cam_off: !!peer.cam_off,
      sharing: !!peer.sharing,
      hand_raised: !!peer.hand_raised,
      recording: !!peer.recording,
    })
    if (peer.screen_track_id) expectedScreenTrackRef.current.set(peerId, peer.screen_track_id)
    if (peer.screen_stream_id) expectedScreenStreamRef.current.set(peerId, peer.screen_stream_id)
    ensurePc(peerId)
    syncPeersUi()
  }

  const enqueuePeerSignal = (peerId, task) => {
    const prev = signalChainRef.current.get(peerId) || Promise.resolve()
    const next = prev
      .then(task)
      .catch((e) => console.warn('rtc-signal', e))
    signalChainRef.current.set(peerId, next)
  }

  const sendJoin = () => {
    const m = meetingRef.current
    if (!m?.id || !readyToJoinRef.current) return false
    const ok = sendWsRef.current?.({
      type: 'meet_join',
      meeting_id: m.id,
      peer_id: m.peerId,
      name: m.name || 'Thành viên',
      avatar: m.avatar || '',
      media: m.media || 'video',
      chat_room_id: m.roomId || '',
      muted: !micOnRef.current,
      cam_off: !camOnRef.current,
    })
    if (ok) {
      joinedRef.current = true
    } else {
      setErr('Đang kết nối máy chủ… sẽ tự vào phòng khi sẵn sàng.')
    }
    return !!ok
  }

  const broadcastState = (patch) => {
    sendWsRef.current?.({
      type: 'meet_state',
      meeting_id: meetingIdRef.current,
      from: selfIdRef.current,
      to: '*',
      ...patch,
    })
  }

  const pushReaction = (emoji, name) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const left = 18 + Math.random() * 64
    setReactions((list) => [...list.slice(-12), { id, emoji, name, left }])
    setTimeout(() => {
      setReactions((list) => list.filter((r) => r.id !== id))
    }, 2600)
  }

  // Đăng ký listener WS trực tiếp — nhận 100% gói tin FIFO, không bị React batching làm mất ICE/offer
  const handleMeetSignal = (data) => {
    const m = meetingRef.current
    if (!data || !m?.id) return

    if (data.type === '_ws_open') {
      if (readyToJoinRef.current) {
        // Reconnect hoặc WS vừa sẵn sàng: dọn PC cũ (nếu có) và join lại sạch sẽ
        for (const pid of Array.from(pcsRef.current.keys())) cleanupPc(pid)
        peerMetaRef.current.clear()
        syncPeersUi()
        sendJoin()
      }
      return
    }

    if (data.meeting_id && data.meeting_id !== m.id) return

    if (data.type === 'meet_joined') {
      clearTimeout(callEndTimerRef.current)
      setErr('')
      for (const p of data.peers || []) {
        connectToPeer(p)
        enqueuePeerSignal(p.peer_id, () => sendOfferTo(p.peer_id))
      }
      // Đồng bộ trạng thái hiện tại (nếu đang share / giơ tay / ghi hình sau khi reconnect)
      if (sharingRef.current || handRaisedRef.current || recordingRef.current) {
        const st = screenStreamRef.current?.getVideoTracks()?.[0]
        broadcastState({
          muted: !micOnRef.current,
          cam_off: !camOnRef.current,
          sharing: sharingRef.current,
          hand_raised: handRaisedRef.current,
          recording: recordingRef.current,
          ...(st ? { screen_track_id: st.id, screen_stream_id: screenStreamRef.current?.id || '' } : {}),
        })
      }
      syncPeersUi()
      return
    }

    if (data.type === 'meet_peer_joined' && data.peer) {
      clearTimeout(callEndTimerRef.current)
      setErr((cur) => (cur.startsWith('Đối phương mất kết nối') ? '' : cur))
      connectToPeer(data.peer)
      setChatMsgs((msgs) => [
        ...msgs,
        {
          id: `sys_${Date.now()}_${data.peer.peer_id}`,
          system: true,
          text: `${data.peer.name || 'Thành viên'} đã vào phòng`,
          time: Date.now(),
        },
      ])
      return
    }

    if (data.type === 'meet_peer_left' && data.peer_id) {
      const leftName = peerMetaRef.current.get(data.peer_id)?.name || data.peer_id
      cleanupPc(data.peer_id)
      peerMetaRef.current.delete(data.peer_id)
      setPinnedId((cur) => (cur === data.peer_id ? null : cur))
      syncPeersUi()
      setChatMsgs((msgs) => [
        ...msgs,
        { id: `sys_${Date.now()}_${data.peer_id}`, system: true, text: `${leftName} đã rời phòng`, time: Date.now() },
      ])
      // Gọi 1-1: đối phương F5/mất mạng → chờ join lại; hết hạn mới đóng UI (không gửi call_end).
      if (meetingRef.current?.callId && peerMetaRef.current.size === 0) {
        clearTimeout(callEndTimerRef.current)
        setErr('Đối phương mất kết nối — đang chờ vào lại…')
        callEndTimerRef.current = setTimeout(() => {
          if (peerMetaRef.current.size === 0 && meetingRef.current?.callId) {
            onCloseRef.current?.({ peerGone: true })
          }
        }, CALL_PEER_GRACE_MS)
      }
      return
    }

    if (data.type === 'meet_kicked') {
      setErr(data.reason || 'Đã bị đẩy khỏi phòng họp')
      onCloseRef.current?.()
      return
    }

    if (data.type === 'meet_error') {
      setErr(data.message || 'Lỗi phòng họp')
      return
    }

    if (data.type === 'meet_chat') {
      setChatMsgs((msgs) => [
        ...msgs,
        {
          id: `${data.time}_${data.from}_${msgs.length}`,
          from: data.from,
          name: data.name,
          avatar: data.avatar,
          text: data.text,
          self: data.from === selfIdRef.current,
          time: data.time,
        },
      ])
      return
    }

    if (data.type === 'meet_reaction' && data.emoji) {
      pushReaction(data.emoji, data.from === selfIdRef.current ? 'Bạn' : data.name || 'Thành viên')
      return
    }

    if (data.type === 'meet_state' && data.from) {
      const meta = peerMetaRef.current.get(data.from) || { name: data.from }
      const wasRecording = !!meta.recording
      const nextMeta = {
        ...meta,
        muted: data.muted ?? meta.muted,
        cam_off: data.cam_off ?? meta.cam_off,
        sharing: data.sharing ?? meta.sharing,
        hand_raised: data.hand_raised ?? meta.hand_raised,
        recording: data.recording ?? meta.recording,
      }
      peerMetaRef.current.set(data.from, nextMeta)

      if (data.recording === true && !wasRecording) {
        setRecNotice(`${nextMeta.name || data.from} đang ghi buổi họp`)
      } else if (data.recording === false && wasRecording) {
        setRecNotice('')
      }

      if (data.screen_track_id) expectedScreenTrackRef.current.set(data.from, data.screen_track_id)
      if (data.screen_stream_id) expectedScreenStreamRef.current.set(data.from, data.screen_stream_id)

      // Nếu track screen từng bị nhận nhầm vào camera trước khi meet_state tới → chuyển ngay sang screen
      if (data.screen_track_id) {
        const cam = cameraStreamsRef.current.get(data.from)
        const wrong = cam?.getVideoTracks().find((t) => t.id === data.screen_track_id)
        if (wrong) {
          try {
            cam.removeTrack(wrong)
          } catch {
            /* ignore */
          }
          attachTrackToMap(screenStreamsRef, data.from, wrong, 'screen')
          peerMetaRef.current.set(data.from, { ...peerMetaRef.current.get(data.from), sharing: true })
        }
      }

      if (data.sharing === false) {
        screenStreamsRef.current.delete(data.from)
        expectedScreenTrackRef.current.delete(data.from)
        expectedScreenStreamRef.current.delete(data.from)
      }
      syncPeersUi()
      return
    }

    const from = data.from
    if (!from || from === selfIdRef.current) return

    if (data.type === 'rtc_offer' && data.sdp) {
      enqueuePeerSignal(from, async () => {
        if (!peerMetaRef.current.has(from)) {
          peerMetaRef.current.set(from, { name: from })
          syncPeersUi()
        }
        const pc = ensurePc(from)
        const offerCollision = makingOfferRef.current.get(from) || pc.signalingState !== 'stable'
        const ignore = !politeToward(from) && offerCollision
        ignoreOfferRef.current.set(from, ignore)
        if (ignore) return
        try {
          if (offerCollision && pc.signalingState === 'have-local-offer') {
            await pc.setLocalDescription({ type: 'rollback' })
          }
          await pc.setRemoteDescription(data.sdp)
          await flushPendingIce(from, pc)
          await pc.setLocalDescription(await pc.createAnswer())
          sendWsRef.current?.({
            type: 'rtc_answer',
            meeting_id: meetingIdRef.current,
            to: from,
            from: selfIdRef.current,
            sdp: pc.localDescription,
          })
          if (pendingOfferRef.current.has(from) && pc.signalingState === 'stable') {
            pendingOfferRef.current.delete(from)
            await sendOfferTo(from)
          }
        } catch (e) {
          console.warn('offer', e)
        }
      })
      return
    }

    if (data.type === 'rtc_answer' && data.sdp) {
      enqueuePeerSignal(from, async () => {
        const pc = pcsRef.current.get(from)
        if (!pc || pc.signalingState !== 'have-local-offer') return
        try {
          await pc.setRemoteDescription(data.sdp)
          await flushPendingIce(from, pc)
          if (pendingOfferRef.current.has(from) && pc.signalingState === 'stable') {
            pendingOfferRef.current.delete(from)
            await sendOfferTo(from)
          }
        } catch (e) {
          console.warn('answer', e)
        }
      })
      return
    }

    if (data.type === 'rtc_ice' && data.candidate) {
      enqueuePeerSignal(from, async () => {
        const pc = pcsRef.current.get(from)
        if (!pc) return
        if (!pc.remoteDescription) {
          const list = pendingIceRef.current.get(from) || []
          list.push(data.candidate)
          pendingIceRef.current.set(from, list)
          return
        }
        try {
          await pc.addIceCandidate(data.candidate)
        } catch (e) {
          if (!ignoreOfferRef.current.get(from)) console.warn('ice', e)
        }
      })
    }
  }

  const handleMeetSignalRef = useRef(handleMeetSignal)
  handleMeetSignalRef.current = handleMeetSignal

  useEffect(() => {
    if (!meetListenerRef) return undefined
    const fn = (msg) => handleMeetSignalRef.current(msg)
    meetListenerRef.current = fn
    return () => {
      if (meetListenerRef.current === fn) meetListenerRef.current = null
    }
  }, [meetListenerRef])

  useEffect(() => {
    if (!meeting?.id) return undefined
    let cancelled = false
    meetingIdRef.current = meeting.id
    selfIdRef.current = meeting.peerId
    readyToJoinRef.current = false
    joinedRef.current = false
    setErr('')
    setReady(false)
    const wantVideo = meeting.media !== 'audio'
    setCamOn(wantVideo)
    camOnRef.current = wantVideo
    setMicOn(true)
    micOnRef.current = true
    setSharing(false)
    sharingRef.current = false
    setHandRaised(false)
    handRaisedRef.current = false
    setPanel(null)
    setChatMsgs([])
    setChatText('')
    setReactions([])
    setPinnedId(null)
    setElapsed(0)
    setRecording(false)
    setRecElapsed(0)
    setRecNotice('')
    recordingRef.current = false
    startedAtRef.current = Date.now()

    ;(async () => {
      const audioConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      }
      let stream = null
      let hasVideo = false
      let hasAudio = false
      let warnMsg = ''

      if (!navigator.mediaDevices?.getUserMedia) {
        warnMsg = 'Trình duyệt cần mở qua https:// hoặc localhost để dùng camera/micro (đang vào chế độ chỉ nghe/xem).'
        stream = new MediaStream()
      } else {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: audioConstraints,
            video: wantVideo ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
          })
          hasAudio = stream.getAudioTracks().length > 0
          hasVideo = stream.getVideoTracks().length > 0
        } catch (firstErr) {
          // Fallback 1: thiếu camera hoặc camera bận → vẫn vào bằng micro
          if (wantVideo) {
            try {
              stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false })
              hasAudio = stream.getAudioTracks().length > 0
              hasVideo = false
              warnMsg = 'Không mở được camera (thiếu thiết bị hoặc đang bận) — đã vào bằng micro.'
            } catch {
              // Fallback 2: chỉ camera hoặc chỉ nghe/xem
              try {
                stream = await navigator.mediaDevices.getUserMedia({
                  audio: false,
                  video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
                })
                hasVideo = stream.getVideoTracks().length > 0
                hasAudio = false
                warnMsg = 'Không mở được micro — đã vào bằng camera.'
              } catch {
                stream = new MediaStream()
                warnMsg =
                  firstErr?.name === 'NotAllowedError'
                    ? 'Trình duyệt đang chặn camera/micro — bạn vẫn có thể nghe và xem phòng họp.'
                    : 'Không tìm thấy camera/micro — đang vào chế độ chỉ nghe/xem.'
              }
            }
          } else {
            stream = new MediaStream()
            warnMsg =
              firstErr?.name === 'NotAllowedError'
                ? 'Trình duyệt đang chặn micro — bạn vẫn có thể nghe cuộc gọi.'
                : 'Không mở được micro — đang vào chế độ chỉ nghe.'
          }
        }
      }

      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop())
        return
      }

      stream.getAudioTracks().forEach((t) => {
        t.enabled = true
      })
      localStreamRef.current = stream
      micOnRef.current = hasAudio
      camOnRef.current = hasVideo
      setMicOn(hasAudio)
      setCamOn(hasVideo)
      if (warnMsg) setErr(warnMsg)
      setReady(true)
      readyToJoinRef.current = true
      bump()
      sendJoin()
    })()

    return () => {
      cancelled = true
      readyToJoinRef.current = false
      clearTimeout(callEndTimerRef.current)
      if (recordingRef.current && recorderRef.current) {
        try {
          recorderRef.current.stop()
        } catch {
          /* ignore */
        }
      }
      if (joinedRef.current) {
        sendWsRef.current?.({ type: 'meet_leave', meeting_id: meeting.id, peer_id: meeting.peerId })
        joinedRef.current = false
      }
      for (const pid of Array.from(pcsRef.current.keys())) cleanupPc(pid)
      peerMetaRef.current.clear()
      localStreamRef.current?.getTracks().forEach((t) => t.stop())
      localStreamRef.current = null
      screenStreamRef.current?.getTracks().forEach((t) => t.stop())
      screenStreamRef.current = null
      recScreenStreamRef.current?.getTracks().forEach((t) => t.stop())
      recScreenStreamRef.current = null
      clearInterval(recSyncTimerRef.current)
      recSyncTimerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting?.id, meeting?.peerId])

  useEffect(() => {
    if (!meeting?.id) return undefined
    const t = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000))
      if (recordingRef.current && recStartedAtRef.current) {
        setRecElapsed(Math.floor((Date.now() - recStartedAtRef.current) / 1000))
      }
    }, 1000)
    return () => clearInterval(t)
  }, [meeting?.id])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView?.({ behavior: 'smooth' })
  }, [chatMsgs, panel])

  const unlockAudio = () => {
    document.querySelectorAll('audio.meet-remote-audio').forEach((el) => {
      el.muted = false
      el.volume = 1
      const p = el.play?.()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    })
    document.querySelectorAll('.meeting-layer video').forEach((el) => {
      const p = el.play?.()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    })
  }

  const toggleMic = async () => {
    unlockAudio()
    let stream = localStreamRef.current
    if (!stream) {
      stream = new MediaStream()
      localStreamRef.current = stream
    }
    if (micOnRef.current) {
      stream.getAudioTracks().forEach((t) => {
        t.enabled = false
      })
      micOnRef.current = false
      setMicOn(false)
      broadcastState({ muted: true })
      return
    }
    let a = stream.getAudioTracks().find((t) => t.readyState !== 'ended')
    if (!a) {
      try {
        const add = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        })
        a = add.getAudioTracks()[0]
        if (!a) return
        stream.addTrack(a)
        for (const [peerId, pc] of pcsRef.current.entries()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'audio')
          if (sender) {
            await sender.replaceTrack(a)
          } else {
            pc.addTrack(a, stream)
            await sendOfferTo(peerId)
          }
        }
      } catch {
        setErr('Không bật được micro — hãy kiểm tra quyền trình duyệt.')
        return
      }
    } else {
      a.enabled = true
    }
    micOnRef.current = true
    setMicOn(true)
    setErr('')
    broadcastState({ muted: false })
  }

  const toggleCam = async () => {
    unlockAudio()
    let stream = localStreamRef.current
    if (!stream) {
      stream = new MediaStream()
      localStreamRef.current = stream
    }
    if (camOnRef.current) {
      stream.getVideoTracks().forEach((t) => {
        t.enabled = false
      })
      camOnRef.current = false
      setCamOn(false)
      broadcastState({ cam_off: true })
      bump()
      return
    }
    let v = stream.getVideoTracks().find((t) => t.readyState !== 'ended')
    if (!v) {
      try {
        const add = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        })
        v = add.getVideoTracks()[0]
        if (!v) return
        stream.addTrack(v)
        for (const [peerId, pc] of pcsRef.current.entries()) {
          const screenSender = screenSendersRef.current.get(peerId)
          const camSender = pc.getSenders().find((s) => s !== screenSender && s.track?.kind === 'video')
          if (camSender) {
            await camSender.replaceTrack(v)
          } else {
            pc.addTrack(v, stream)
            await sendOfferTo(peerId)
          }
        }
      } catch {
        setErr('Không bật được camera — hãy kiểm tra quyền hoặc ứng dụng khác đang dùng cam.')
        return
      }
    } else {
      v.enabled = true
    }
    camOnRef.current = true
    setCamOn(true)
    setErr('')
    broadcastState({ cam_off: false })
    bump()
  }

  const stopScreenShare = async ({ silent } = {}) => {
    const screen = screenStreamRef.current
    for (const [peerId, pc] of pcsRef.current.entries()) {
      const sender = screenSendersRef.current.get(peerId)
      if (sender) {
        try {
          pc.removeTrack(sender)
        } catch {
          /* ignore */
        }
        screenSendersRef.current.delete(peerId)
      }
    }
    screen?.getTracks().forEach((t) => t.stop())
    screenStreamRef.current = null
    shareSurfaceRef.current = ''
    sharingRef.current = false
    setSharing(false)
    setErr((cur) => (cur.startsWith('Đang chia sẻ toàn màn hình') ? '' : cur))
    bump()
    if (!silent) {
      broadcastState({ sharing: false })
      await renegotiateAll()
    }
  }

  const toggleShare = async () => {
    unlockAudio()
    if (sharingRef.current) {
      await stopScreenShare()
      return
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setErr('Thiết bị này không hỗ trợ trình chiếu màn hình (điện thoại / trình duyệt cũ). Hãy dùng máy tính.')
      return
    }
    try {
      // Loại tab họp khỏi danh sách; người dùng vẫn chọn được Toàn màn hình / Cửa sổ / Tab
      const screen = await navigator.mediaDevices.getDisplayMedia({
        video: {
          cursor: 'always',
          frameRate: { ideal: 15, max: 30 },
          width: { ideal: 1920, max: 1920 },
          height: { ideal: 1080, max: 1080 },
        },
        audio: false,
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'include',
        preferCurrentTab: false,
      })
      const track = screen.getVideoTracks()[0]
      if (!track) return
      try {
        track.contentHint = 'detail'
      } catch {
        /* ignore */
      }
      // Ép độ phân giải cao sau khi chọn nguồn (một số máy chỉ cấp 720p nếu không applyConstraints)
      try {
        await track.applyConstraints({
          width: { ideal: 1920, max: 1920 },
          height: { ideal: 1080, max: 1080 },
          frameRate: { ideal: 15, max: 30 },
        })
      } catch {
        /* ignore */
      }
      const surface = (typeof track.getSettings === 'function' && track.getSettings().displaySurface) || ''
      shareSurfaceRef.current = surface
      if (surface === 'monitor') {
        setErr('Đang chia sẻ toàn màn hình (gồm cả cửa sổ họp). Nên chọn Cửa sổ hoặc Tab để người xem thấy nội dung full, không bị gương.')
      }

      screenStreamRef.current = screen
      sharingRef.current = true
      setSharing(true)
      bump()

      for (const [peerId, pc] of pcsRef.current.entries()) {
        const sender = pc.addTrack(track, screen)
        screenSendersRef.current.set(peerId, sender)
        // Không scale xuống — giữ độ phân giải nguồn để bên nhận xem full
        try {
          const params = sender.getParameters()
          if (!params.encodings?.length) params.encodings = [{}]
          params.encodings.forEach((enc) => {
            enc.scaleResolutionDownBy = 1
            enc.maxBitrate = 3_500_000
          })
          await sender.setParameters(params)
        } catch {
          /* ignore */
        }
      }
      broadcastState({ sharing: true, screen_track_id: track.id, screen_stream_id: screen.id })
      await renegotiateAll()

      track.onended = () => {
        if (screenStreamRef.current === screen) stopScreenShare()
      }
    } catch (e) {
      if (e?.name !== 'NotAllowedError') setErr('Không chia sẻ được màn hình trên thiết bị này')
    }
  }

  const cleanupRecorderMedia = () => {
    clearInterval(recSyncTimerRef.current)
    recSyncTimerRef.current = null
    if (recScreenStreamRef.current) {
      recScreenStreamRef.current.getTracks().forEach((t) => {
        try {
          t.onended = null
          t.stop()
        } catch {
          /* ignore */
        }
      })
      recScreenStreamRef.current = null
    }
    recAudioConnectedRef.current.clear()
    recAudioDestRef.current = null
    if (recAudioCtxRef.current) {
      recAudioCtxRef.current.close().catch(() => {})
      recAudioCtxRef.current = null
    }
  }

  const stopRecording = ({ silent } = {}) => {
    const rec = recorderRef.current
    if (!rec) {
      recordingRef.current = false
      setRecording(false)
      cleanupRecorderMedia()
      return
    }
    try {
      if (rec.state !== 'inactive') rec.stop()
    } catch {
      recordingRef.current = false
      setRecording(false)
      cleanupRecorderMedia()
    }
    if (!silent) broadcastState({ recording: false })
  }

  const startRecording = async () => {
    if (recordingRef.current || recStartingRef.current) return
    recStartingRef.current = true
    try {
      await startRecordingInner()
    } finally {
      recStartingRef.current = false
    }
  }

  const startRecordingInner = async () => {
    if (typeof MediaRecorder === 'undefined') {
      setErr('Trình duyệt không hỗ trợ ghi buổi họp')
      return
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setErr('Thiết bị hoặc trình duyệt này không hỗ trợ quay màn hình cuộc họp.')
      return
    }

    let displayStream
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          cursor: 'always',
          frameRate: { ideal: 24, max: 30 },
          width: { ideal: 1920, max: 1920 },
          height: { ideal: 1080, max: 1080 },
        },
        audio: true,
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'include',
      })
    } catch (e) {
      if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') {
        setErr('Không mở được quay màn hình trên thiết bị này')
      }
      return
    }

    const displayVideoTrack = displayStream.getVideoTracks()[0]
    if (!displayVideoTrack) {
      displayStream.getTracks().forEach((t) => t.stop())
      setErr('Không nhận được luồng hình ảnh màn hình để ghi')
      return
    }

    recScreenStreamRef.current = displayStream
    recAudioConnectedRef.current.clear()
    const displayHasAudio = displayStream.getAudioTracks().some((t) => t.readyState === 'live')

    let audioDest = null
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      const audioCtx = new Ctx()
      recAudioCtxRef.current = audioCtx
      audioDest = audioCtx.createMediaStreamDestination()
      recAudioDestRef.current = audioDest
      if (audioCtx.state === 'suspended') await audioCtx.resume()
    } catch (e) {
      console.warn('rec audio', e)
    }

    const syncRecorderAudio = () => {
      const audioCtx = recAudioCtxRef.current
      const dest = recAudioDestRef.current
      if (!audioCtx || !dest) return
      const attachAudio = (stream) => {
        stream?.getAudioTracks().forEach((track) => {
          if (track.readyState !== 'live' || recAudioConnectedRef.current.has(track.id)) return
          try {
            const src = audioCtx.createMediaStreamSource(new MediaStream([track]))
            src.connect(dest)
            recAudioConnectedRef.current.add(track.id)
          } catch {
            /* ignore */
          }
        })
      }
      // Luôn trộn micro của bạn; nếu màn hình không kèm âm thanh tab/hệ thống thì trộn thêm âm thanh người tham gia
      attachAudio(localStreamRef.current)
      if (displayHasAudio) {
        attachAudio(displayStream)
      } else {
        audioStreamsRef.current.forEach((stream) => attachAudio(stream))
      }
    }

    syncRecorderAudio()
    recSyncTimerRef.current = setInterval(syncRecorderAudio, 1000)

    const mixedAudioTracks = audioDest?.stream.getAudioTracks() || []
    const mixed = new MediaStream([displayVideoTrack, ...mixedAudioTracks])
    const mime = pickRecorderMime(mixedAudioTracks.length > 0) || pickRecorderMime(false)

    recChunksRef.current = []
    let recorder
    try {
      const opts = mime ? { mimeType: mime, videoBitsPerSecond: 3_000_000 } : { videoBitsPerSecond: 3_000_000 }
      recorder = new MediaRecorder(mixed, opts)
    } catch (e) {
      cleanupRecorderMedia()
      setErr('Không khởi tạo được bộ ghi màn hình')
      console.warn(e)
      return
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data)
    }
    recorder.onerror = () => {
      setErr('Lỗi khi ghi màn hình buổi họp')
      recordingRef.current = false
      setRecording(false)
      cleanupRecorderMedia()
      broadcastState({ recording: false })
    }
    recorder.onstop = () => {
      const chunks = recChunksRef.current
      const blob = new Blob(chunks, { type: mime || 'video/webm' })
      cleanupRecorderMedia()
      recorderRef.current = null
      recordingRef.current = false
      setRecording(false)
      setRecElapsed(0)
      if (blob.size > 0) {
        downloadRecordingBlob(blob, meetingIdRef.current)
        setRecNotice('Đã tải file ghi màn hình buổi họp (.webm)')
        setTimeout(() => setRecNotice(''), 3500)
      } else {
        setErr('File ghi trống — thử ghi lại vài giây rồi dừng')
      }
    }

    displayVideoTrack.onended = () => {
      if (recordingRef.current) stopRecording()
    }

    recorderRef.current = recorder
    recordingRef.current = true
    recStartedAtRef.current = Date.now()
    setRecElapsed(0)
    setRecording(true)
    setRecNotice('Đang ghi toàn bộ màn hình cuộc họp — dừng để tải file')
    broadcastState({ recording: true })
    try {
      recorder.start(1000)
    } catch (e) {
      recordingRef.current = false
      setRecording(false)
      cleanupRecorderMedia()
      setErr('Không bắt đầu ghi màn hình được')
      console.warn(e)
    }
  }

  const toggleRecording = () => {
    if (recording) stopRecording()
    else startRecording()
  }

  const toggleHand = () => {
    const next = !handRaisedRef.current
    handRaisedRef.current = next
    setHandRaised(next)
    broadcastState({ hand_raised: next })
    if (next) {
      sendWsRef.current?.({
        type: 'meet_reaction',
        meeting_id: meetingIdRef.current,
        emoji: '✋',
      })
    }
  }

  const sendMeetChat = (e) => {
    e?.preventDefault?.()
    const text = chatText.trim()
    if (!text) return
    sendWsRef.current?.({
      type: 'meet_chat',
      meeting_id: meetingIdRef.current,
      text,
    })
    setChatText('')
  }

  const sendReaction = (emoji) => {
    sendWsRef.current?.({
      type: 'meet_reaction',
      meeting_id: meetingIdRef.current,
      emoji,
    })
    setReactOpen(false)
  }

  const copyInvite = async () => {
    const url = `${(shareBase || location.origin).replace(/\/+$/, '')}/?meet=${encodeURIComponent(meeting.id)}&room=${encodeURIComponent(meeting.roomId || '')}`
    try {
      await navigator.clipboard?.writeText(url)
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 1800)
    } catch {
      setErr('Không sao chép được link')
    }
  }

  const togglePin = (id) => {
    setPinnedId((cur) => (cur === id ? null : id))
  }

  if (!meeting) return null
  const isCall = !!meeting.callId
  const modeLabel = isCall ? (meeting.media === 'audio' ? 'Gọi thoại 1-1' : 'Gọi video 1-1') : 'Họp nhóm'
  const shareUrl = `${(shareBase || location.origin).replace(/\/+$/, '')}/?meet=${encodeURIComponent(meeting.id)}&room=${encodeURIComponent(meeting.roomId || '')}`
  const remoteList = Object.entries(peers)

  // Remote đang chiếu → stage FULL với stream màn hình.
  // Mình đang chiếu cửa sổ/tab → hiện preview full (không gương).
  // Mình đang chiếu toàn màn hình → không preview (tránh gương vô tận); stage hiện lưới người khác.
  const remotePresenterEntry = remoteList.find(
    ([, p]) => p.sharing && p.screenStream?.getVideoTracks?.().some((t) => t.readyState !== 'ended'),
  )
  const selfShareIsMonitor = sharing && shareSurfaceRef.current === 'monitor'
  const presentation = remotePresenterEntry
    ? {
        stream: remotePresenterEntry[1].screenStream,
        name: remotePresenterEntry[1].name,
        self: false,
        avatar: remotePresenterEntry[1].avatar,
        kind: 'screen',
      }
    : sharing && !selfShareIsMonitor
      ? {
          stream: screenStreamRef.current,
          name: meeting.name,
          self: true,
          avatar: meeting.avatar,
          kind: 'screen',
        }
      : null

  const filmstrip = [
    {
      id: 'self',
      self: true,
      stream: localStreamRef.current,
      name: meeting.name,
      muted: !micOn,
      camOff: !camOn,
      avatar: meeting.avatar,
      sharing,
      handRaised,
    },
    ...remoteList.map(([id, p]) => ({
      id,
      self: false,
      stream: p.stream,
      name: p.name,
      muted: p.muted,
      camOff: p.cam_off,
      avatar: p.avatar,
      sharing: p.sharing,
      handRaised: !!p.hand_raised,
      conn: p.conn,
    })),
  ]
  // Khi mình chiếu toàn màn hình: stage = lưới người khác (full), không nhét preview gương
  const selfMonitorGrid = selfShareIsMonitor
    ? filmstrip.filter((p) => !p.self)
    : null

  const handsUp = filmstrip.filter((p) => p.handRaised)
  const remoteRecording = remoteList.find(([, p]) => p.recording)
  const pinnedPerson = pinnedId ? filmstrip.find((p) => p.id === pinnedId) : null
  const spotlight =
    presentation ||
    (pinnedPerson
      ? {
          stream: pinnedPerson.stream,
          name: pinnedPerson.self ? meeting.name : pinnedPerson.name,
          self: !!pinnedPerson.self,
          avatar: pinnedPerson.avatar,
          kind: 'pin',
          camOff: pinnedPerson.camOff,
          muted: pinnedPerson.muted,
        }
      : null)

  void tick
  void shareUrl

  return (
    <div
      className={`meeting-layer ${isCall ? 'is-call' : 'is-group'} ${spotlight ? 'has-presentation' : ''} ${panel ? 'panel-open' : ''}`}
      onPointerDown={unlockAudio}
    >
      {/* Audio remote tách hoàn toàn khỏi video stream — luôn phát tiếng, không bị camera/screen ghi đè */}
      {remoteList.map(([id, p]) =>
        p.audioStream ? <RemoteAudio key={`aud-${id}`} stream={p.audioStream} /> : null,
      )}
      <header className="meeting-top">
        <div className="meeting-top-left">
          <div className="meeting-brand">{isCall ? 'EduShare Call' : 'EduShare Meet'}</div>
          <span className={`meet-mode-pill ${isCall ? 'call' : 'group'}`}>{modeLabel}</span>
          <h1 className="meeting-title" title={meeting.title || modeLabel}>
            {meeting.title || modeLabel}
          </h1>
          <div className="meeting-meta">
            <span className="meet-clock">{formatMeetClock(elapsed)}</span>
            <span className="meeting-meta-dot" />
            <span>{isCall ? `${filmstrip.length}/2` : `${filmstrip.length} người`}</span>
            {handsUp.length ? (
              <>
                <span className="meeting-meta-dot" />
                <span className="meet-hand-count">✋ {handsUp.length}</span>
              </>
            ) : null}
            {recording ? (
              <>
                <span className="meeting-meta-dot" />
                <span className="meet-rec-live">REC {formatMeetClock(recElapsed)}</span>
              </>
            ) : null}
            {!recording && remoteRecording ? (
              <>
                <span className="meeting-meta-dot" />
                <span className="meet-rec-live">{remoteRecording[1].name} đang ghi</span>
              </>
            ) : null}
            {spotlight?.kind === 'screen' || selfShareIsMonitor ? (
              <>
                <span className="meeting-meta-dot" />
                <span>
                  {selfShareIsMonitor || spotlight?.self
                    ? 'Bạn đang trình chiếu'
                    : `${spotlight.name} đang trình chiếu`}
                </span>
              </>
            ) : null}
          </div>
        </div>
        <div className="meeting-top-right">
          {!meeting.callId ? (
            <button type="button" className="meet-top-btn" title="Sao chép link" onClick={copyInvite}>
              <i className="fa-solid fa-link" />
            </button>
          ) : null}
          <button
            type="button"
            className={`meet-top-btn ${panel === 'people' ? 'active' : ''}`}
            title="Mọi người"
            onClick={() => setPanel((p) => (p === 'people' ? null : 'people'))}
          >
            <i className="fa-solid fa-users" />
            <span>{filmstrip.length}</span>
          </button>
          <button
            type="button"
            className={`meet-top-btn ${panel === 'chat' ? 'active' : ''}`}
            title="Tin nhắn"
            onClick={() => setPanel((p) => (p === 'chat' ? null : 'chat'))}
          >
            <i className="fa-solid fa-message" />
          </button>
        </div>
      </header>

      {err ? <div className="meeting-error">{err}</div> : null}
      {linkCopied ? <div className="meet-toast">Đã sao chép link mời họp</div> : null}
      {recording ? (
        <div className="meet-rec-banner">
          <span className="meet-rec-dot" />
          Đang ghi buổi họp · {formatMeetClock(recElapsed)}
          <button type="button" onClick={() => stopRecording()}>
            Dừng & tải về
          </button>
        </div>
      ) : null}
      {!recording && recNotice ? <div className="meet-toast">{recNotice}</div> : null}
      {selfShareIsMonitor ? (
        <div className="meet-sharing-banner">
          <i className="fa-solid fa-display" />
          <span>Bạn đang trình chiếu toàn màn hình</span>
          <button type="button" onClick={() => stopScreenShare()}>
            Dừng trình chiếu
          </button>
        </div>
      ) : null}

      <div className="meet-body">
        <div className="meet-main">
          {spotlight ? (
            <div className="meet-present-layout">
              <div className="meet-present-stage">
                {spotlight.stream && !spotlight.camOff ? (
                  <VideoView
                    stream={spotlight.stream}
                    muted
                    mirror={!!spotlight.self && spotlight.kind === 'pin'}
                    className="meet-present-video"
                  />
                ) : (
                  <AvatarFallback name={spotlight.name} avatar={spotlight.avatar} />
                )}
                {spotlight.kind === 'screen' && spotlight.stream ? (
                  <div className="meet-present-caption">
                    <i className="fa-solid fa-display" />
                    {spotlight.self ? 'Bạn đang trình chiếu' : `${spotlight.name} đang trình chiếu`}
                    {spotlight.self ? (
                      <button type="button" className="meet-unpin" onClick={() => stopScreenShare()}>
                        Dừng
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {spotlight.kind === 'pin' ? (
                  <div className="meet-present-caption">
                    <i className="fa-solid fa-thumbtack" />
                    {spotlight.self ? 'Bạn' : spotlight.name}
                    <button type="button" className="meet-unpin" onClick={() => setPinnedId(null)}>
                      Bỏ ghim
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="meet-filmstrip">
                {filmstrip.map((p) => (
                  <PersonTile
                    key={p.id}
                    compact
                    self={p.self}
                    stream={p.stream}
                    name={p.name}
                    muted={p.muted}
                    camOff={p.camOff}
                    avatar={p.avatar}
                    sharing={p.sharing}
                    handRaised={p.handRaised}
                    pinned={pinnedId === p.id}
                    onPin={() => togglePin(p.id)}
                    conn={p.conn}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div
              className={`meet-stage count-${Math.min(Math.max((selfMonitorGrid || filmstrip).length, 1), 6)}`}
            >
              {(selfMonitorGrid || filmstrip).map((p) => (
                <PersonTile
                  key={p.id}
                  self={p.self}
                  stream={p.stream}
                  name={p.name}
                  muted={p.muted}
                  camOff={p.camOff}
                  avatar={p.avatar}
                  sharing={p.sharing}
                  handRaised={p.handRaised}
                  pinned={pinnedId === p.id}
                  onPin={() => togglePin(p.id)}
                  conn={p.conn}
                />
              ))}
            </div>
          )}

          <div className="meet-reaction-layer" aria-hidden>
            {reactions.map((r) => (
              <div key={r.id} className="meet-float-reaction" style={{ left: `${r.left}%` }}>
                <span>{r.emoji}</span>
                <small>{r.name}</small>
              </div>
            ))}
          </div>
        </div>

        {panel === 'chat' ? (
          <aside className="meet-side-panel">
            <div className="meet-side-head">
              <strong>Tin nhắn trong cuộc họp</strong>
              <button type="button" onClick={() => setPanel(null)} aria-label="Đóng">
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="meet-chat-list">
              {chatMsgs.length === 0 ? <p className="meet-side-empty">Chưa có tin nhắn. Hãy gửi lời chào!</p> : null}
              {chatMsgs.map((m) =>
                m.system ? (
                  <div key={m.id} className="meet-chat-sys">
                    {m.text}
                  </div>
                ) : (
                  <div key={m.id} className={`meet-chat-row ${m.self ? 'self' : ''}`}>
                    {!m.self ? <img src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.name || 'u'}`} alt="" /> : null}
                    <div>
                      {!m.self ? <div className="meet-chat-name">{m.name}</div> : null}
                      <div className="meet-chat-bubble">{m.text}</div>
                    </div>
                  </div>
                ),
              )}
              <div ref={chatEndRef} />
            </div>
            <form className="meet-chat-form" onSubmit={sendMeetChat}>
              <input value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder="Gửi tin nhắn tới mọi người" maxLength={500} />
              <button type="submit" disabled={!chatText.trim()} aria-label="Gửi">
                <i className="fa-solid fa-paper-plane" />
              </button>
            </form>
          </aside>
        ) : null}

        {panel === 'people' ? (
          <aside className="meet-side-panel">
            <div className="meet-side-head">
              <strong>{isCall ? 'Cuộc gọi' : 'Họp nhóm'} ({filmstrip.length})</strong>
              <button type="button" onClick={() => setPanel(null)} aria-label="Đóng">
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="meet-people-list">
              {filmstrip.map((p) => (
                <button type="button" key={p.id} className="meet-people-row" onClick={() => togglePin(p.id)}>
                  <img src={p.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.name || 'u'}`} alt="" />
                  <div className="meet-people-meta">
                    <strong>{p.self ? `${p.name || 'Bạn'} (Bạn)` : p.name || 'Thành viên'}</strong>
                    <span>
                      {p.muted ? 'Micro tắt' : 'Micro bật'}
                      {' · '}
                      {p.camOff ? 'Cam tắt' : 'Cam bật'}
                      {p.sharing ? ' · Đang chiếu' : ''}
                      {p.handRaised ? ' · Giơ tay' : ''}
                      {pinnedId === p.id ? ' · Đã ghim' : ''}
                    </span>
                  </div>
                  <div className="meet-people-flags">
                    {p.handRaised ? <span>✋</span> : null}
                    {p.muted ? <i className="fa-solid fa-microphone-slash" /> : null}
                    {pinnedId === p.id ? <i className="fa-solid fa-thumbtack" /> : null}
                  </div>
                </button>
              ))}
            </div>
          </aside>
        ) : null}
      </div>

      <footer className="meet-bottom">
        <div className="meet-toolbar">
          <MeetCtrl className={micOn ? '' : 'off'} label="Micro" onClick={toggleMic}>
            <i className={`fa-solid ${micOn ? 'fa-microphone' : 'fa-microphone-slash'}`} />
          </MeetCtrl>
          <MeetCtrl className={camOn ? '' : 'off'} label="Camera" onClick={toggleCam}>
            <i className={`fa-solid ${camOn ? 'fa-video' : 'fa-video-slash'}`} />
          </MeetCtrl>
          <MeetCtrl className={sharing ? 'active' : ''} label={sharing ? 'Dừng chiếu' : 'Trình bày'} onClick={toggleShare}>
            <i className="fa-solid fa-arrow-up-from-bracket" />
          </MeetCtrl>
          <MeetCtrl className={recording ? 'active rec' : ''} label={recording ? 'Dừng ghi' : 'Ghi lại'} onClick={toggleRecording}>
            <i className={`fa-solid ${recording ? 'fa-stop' : 'fa-compact-disc'}`} />
          </MeetCtrl>
          <MeetCtrl className={handRaised ? 'active hand' : ''} label={handRaised ? 'Hạ tay' : 'Giơ tay'} onClick={toggleHand}>
            <i className="fa-solid fa-hand" />
          </MeetCtrl>
          <div className="meet-react-wrap">
            <MeetCtrl className={reactOpen ? 'active' : ''} label="Cảm xúc" onClick={() => setReactOpen((v) => !v)}>
              <i className="fa-solid fa-face-smile" />
            </MeetCtrl>
            {reactOpen ? (
              <div className="meet-react-menu">
                {MEET_EMOJIS.map((e) => (
                  <button type="button" key={e} onClick={() => sendReaction(e)}>
                    {e}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <MeetCtrl className={panel === 'chat' ? 'active' : ''} label="Chat" onClick={() => setPanel((p) => (p === 'chat' ? null : 'chat'))}>
            <i className="fa-solid fa-message" />
          </MeetCtrl>
          <MeetCtrl className={panel === 'people' ? 'active' : ''} label="Mọi người" onClick={() => setPanel((p) => (p === 'people' ? null : 'people'))}>
            <i className="fa-solid fa-users" />
          </MeetCtrl>
          <MeetCtrl className="hang" label={isCall ? 'Kết thúc' : 'Rời họp'} onClick={onClose}>
            <i className="fa-solid fa-phone-slash" />
          </MeetCtrl>
        </div>
      </footer>
    </div>
  )
}
