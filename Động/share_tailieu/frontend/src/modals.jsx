import { useEffect, useRef, useState } from 'react'
import { api, uploadFile } from './api'

export function ToastHost({ toasts, onDismiss }) {
  if (!toasts?.length) return null
  return (
    <div className="toast-host" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind || 'info'}`} onClick={() => onDismiss(t.id)}>
          {t.message}
        </div>
      ))}
    </div>
  )
}

export function useToasts() {
  const [toasts, setToasts] = useState([])
  const push = (message, kind = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev.slice(-4), { id, message, kind }])
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3200)
  }
  const dismiss = (id) => setToasts((prev) => prev.filter((t) => t.id !== id))
  return { toasts, push, dismiss }
}

function ModalShell({ title, open, onClose, children, wide }) {
  if (!open) return null
  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function AuthModal({ open, onClose, onSuccess }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  if (!open) return null

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setLoading(true)
    try {
      const res = await api('/api/login', 'POST', { email, password })
      onSuccess(res)
      onClose()
    } catch (ex) {
      setErr(ex.message || 'Đăng nhập thất bại')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <h3>Đăng nhập EduShare</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className="modal-body">
          <div className="field">
            <label>Gmail</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="ban@gmail.com" />
          </div>
          <div className="field">
            <label>Mật khẩu</label>
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required placeholder="••••••••" />
          </div>
          {err ? <div className="err">{err}</div> : null}
          <button className="btn-primary" disabled={loading} type="submit">
            {loading ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </div>
      </form>
    </div>
  )
}

export function AddFriendModal({ open, onClose, user, onDone, toast }) {
  const [email, setEmail] = useState('')
  const [found, setFound] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) {
      setEmail('')
      setFound(null)
      setErr('')
    }
  }, [open])

  async function search(e) {
    e.preventDefault()
    setErr('')
    setFound(null)
    setBusy(true)
    try {
      const data = await api(`/api/users/find?email=${encodeURIComponent(email.trim())}&current_user=${encodeURIComponent(user.email)}`)
      setFound(data)
    } catch (ex) {
      setErr(ex.message || 'Không tìm thấy')
    } finally {
      setBusy(false)
    }
  }

  async function sendRequest() {
    if (!found?.email) return
    setBusy(true)
    setErr('')
    try {
      const res = await api('/api/friends/request', 'POST', {
        requester_email: user.email,
        receiver_email: found.email,
      })
      toast?.(res.message || 'Đã gửi lời mời kết bạn', 'success')
      onDone?.(res)
      onClose()
    } catch (ex) {
      setErr(ex.message || 'Gửi lời mời thất bại')
    } finally {
      setBusy(false)
    }
  }

  const status = found?.friendship_status
  const pendingLike = status === 'pending' || status === 'pending_sent' || status === 'pending_received'
  const canRequest = found && status !== 'self' && status !== 'accepted' && !pendingLike && status !== 'blocked' && status !== 'blocked_by_them'

  return (
    <ModalShell title="Thêm bạn học tập" open={open} onClose={onClose}>
      <form onSubmit={search}>
        <div className="field">
          <label>Gmail bạn bè</label>
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="banbe@gmail.com" />
        </div>
        {err ? <div className="err">{err}</div> : null}
        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? 'Đang tìm…' : 'Tìm kiếm'}
        </button>
      </form>
      {found ? (
        <div className="found-card">
          <img src={found.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${found.email}`} alt="" />
          <div style={{ minWidth: 0, flex: 1 }}>
            <strong>{found.name}</strong>
            <div className="muted">{found.email}</div>
            <div className="muted">{found.role_title || found.sub_info || ''}</div>
          </div>
          {status === 'self' ? <span className="chip-static">Bạn</span> : null}
          {status === 'accepted' ? <span className="chip-static">Đã là bạn</span> : null}
          {pendingLike ? <span className="chip-static">Đang chờ</span> : null}
          {canRequest ? (
            <button type="button" className="btn-primary" style={{ width: 'auto', padding: '0 14px' }} disabled={busy} onClick={sendRequest}>
              Kết bạn
            </button>
          ) : null}
        </div>
      ) : null}
    </ModalShell>
  )
}

export function ProfileModal({ open, onClose, user, onSaved, toast }) {
  const [name, setName] = useState(user?.name || '')
  const [subInfo, setSubInfo] = useState(user?.subInfo || user?.sub_info || '')
  const [avatar, setAvatar] = useState(user?.avatar || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const fileRef = useRef(null)

  useEffect(() => {
    if (open) {
      setName(user?.name || '')
      setSubInfo(user?.subInfo || user?.sub_info || '')
      setAvatar(user?.avatar || '')
      setErr('')
    }
  }, [open, user])

  function onPickAvatar(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 4 * 1024 * 1024) {
      setErr('Ảnh đại diện tối đa 4MB')
      return
    }
    const reader = new FileReader()
    reader.onload = () => setAvatar(String(reader.result || ''))
    reader.readAsDataURL(file)
  }

  async function submit(e) {
    e.preventDefault()
    if (!name.trim()) {
      setErr('Vui lòng nhập họ tên')
      return
    }
    setBusy(true)
    setErr('')
    try {
      const res = await api('/api/users/profile', 'PUT', {
        email: user.email,
        name: name.trim(),
        sub_info: subInfo.trim(),
        avatar,
      })
      const next = res.user || { ...user, name: name.trim(), subInfo: subInfo.trim(), sub_info: subInfo.trim(), avatar: res.avatar || avatar }
      onSaved?.(next)
      toast?.('Đã cập nhật hồ sơ', 'success')
      onClose()
    } catch (ex) {
      setErr(ex.message || 'Cập nhật thất bại')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalShell title="Hồ sơ của bạn" open={open} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="profile-ava-row">
          <img src={avatar || user?.avatar} alt="" />
          <div>
            <button type="button" className="btn-ghost" onClick={() => fileRef.current?.click()}>
              Đổi ảnh đại diện
            </button>
            <input ref={fileRef} className="hidden-file" type="file" accept="image/*" onChange={onPickAvatar} />
            <div className="muted" style={{ marginTop: 6 }}>{user?.email}</div>
          </div>
        </div>
        <div className="field">
          <label>Họ và tên</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
        </div>
        <div className="field">
          <label>Lớp / chức vụ</label>
          <input value={subInfo} onChange={(e) => setSubInfo(e.target.value)} maxLength={120} placeholder="VD: 12A1 · Trưởng ban học tập" />
        </div>
        {err ? <div className="err">{err}</div> : null}
        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu hồ sơ'}
        </button>
      </form>
    </ModalShell>
  )
}

function randomGroupCode(len = 16) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

export function CreateGroupModal({ open, onClose, user, onCreated, toast }) {
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('Chuyên đề chung')
  const [code, setCode] = useState(() => randomGroupCode())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (open) {
      setName('')
      setSubject('Chuyên đề chung')
      setCode(randomGroupCode())
      setErr('')
    }
  }, [open])

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const res = await api('/api/rooms', 'POST', {
        name: name.trim(),
        code: code.trim(),
        subject: subject.trim() || 'Chuyên đề chung',
        type: 'study_group',
        owner_email: user.email,
      })
      toast?.(`Đã tạo nhóm. Mã tham gia: ${res.code || code}`, 'success')
      onCreated?.(res)
      onClose()
    } catch (ex) {
      setErr(ex.message || 'Tạo nhóm thất bại')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalShell title="Tạo nhóm học tập" open={open} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label>Tên nhóm</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="VD: Ôn thi Toán 12" />
        </div>
        <div className="field">
          <label>Môn / chủ đề</label>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={80} />
        </div>
        <div className="field">
          <label>Mã tham gia</label>
          <div className="code-row">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required minLength={6} maxLength={24} />
            <button type="button" className="btn-ghost" onClick={() => setCode(randomGroupCode())} title="Sinh mã mới">
              <i className="fa-solid fa-arrows-rotate" />
            </button>
          </div>
        </div>
        {err ? <div className="err">{err}</div> : null}
        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? 'Đang tạo…' : 'Tạo nhóm'}
        </button>
      </form>
    </ModalShell>
  )
}

export function JoinGroupModal({ open, onClose, user, onJoined, toast }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (open) {
      setCode('')
      setErr('')
    }
  }, [open])

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const res = await api('/api/rooms/join', 'POST', {
        code: code.trim(),
        user_email: user.email,
      })
      toast?.(res.message || 'Đã tham gia nhóm', 'success')
      onJoined?.(res)
      onClose()
    } catch (ex) {
      setErr(ex.message || 'Tham gia thất bại')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalShell title="Tham gia nhóm bằng mã" open={open} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label>Mã nhóm</label>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required placeholder="Nhập mã 16 ký tự" />
        </div>
        {err ? <div className="err">{err}</div> : null}
        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? 'Đang tham gia…' : 'Tham gia'}
        </button>
      </form>
    </ModalShell>
  )
}

export const COMPOSER_EMOJIS = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎', '🤔', '😢', '😭', '😡', '👍', '👎', '👏', '🙏',
  '❤️', '🔥', '✨', '🎉', '💯', '✅', '❌', '⭐', '📚', '📝', '💡', '📌', '⏰', '📷', '📎', '💬',
]

export const DEFAULT_QUICK_REPLIES = [
  'Chào bạn 👋',
  'Ok bạn nhé!',
  'Mình đang bận, lát hồi trả lời lại.',
  'Cảm ơn bạn nhiều!',
  'Bạn gửi tài liệu giúp mình với nhé.',
  'Đồng ý.',
  'Để mình kiểm tra rồi báo lại.',
]

function loadQuickReplies(email) {
  try {
    const raw = localStorage.getItem(`edushare_quick_replies_${(email || '').toLowerCase()}`)
    const list = raw ? JSON.parse(raw) : null
    if (Array.isArray(list) && list.length) return list.map(String).slice(0, 30)
  } catch {
    /* ignore */
  }
  return [...DEFAULT_QUICK_REPLIES]
}

function saveQuickReplies(email, list) {
  try {
    localStorage.setItem(`edushare_quick_replies_${(email || '').toLowerCase()}`, JSON.stringify(list.slice(0, 30)))
  } catch {
    /* ignore */
  }
}

/** Chèn / bọc selection trong textarea */
export function wrapTextareaSelection(textarea, before, after = before) {
  if (!textarea) return null
  const start = textarea.selectionStart ?? textarea.value.length
  const end = textarea.selectionEnd ?? start
  const value = textarea.value
  const selected = value.slice(start, end) || 'văn bản'
  const next = value.slice(0, start) + before + selected + after + value.slice(end)
  const cursor = start + before.length + selected.length + after.length
  return { next, cursor, selectStart: start + before.length, selectEnd: start + before.length + selected.length }
}

export function insertAtCursor(textarea, insert) {
  if (!textarea) return null
  const start = textarea.selectionStart ?? textarea.value.length
  const end = textarea.selectionEnd ?? start
  const value = textarea.value
  const next = value.slice(0, start) + insert + value.slice(end)
  const cursor = start + insert.length
  return { next, cursor }
}

export function ComposerPop({ open, onClose, children, className = '' }) {
  if (!open) return null
  return (
    <>
      <div className="cmp-pop-backdrop" onClick={onClose} />
      <div className={`cmp-pop ${className}`} role="dialog">
        {children}
      </div>
    </>
  )
}

export function EmojiPickerPop({ open, onClose, onPick }) {
  return (
    <ComposerPop open={open} onClose={onClose} className="emoji-pop">
      <div className="cmp-pop-head">
        <strong>Emoji</strong>
      </div>
      <div className="emoji-grid">
        {COMPOSER_EMOJIS.map((e) => (
          <button key={e} type="button" className="emoji-cell" onClick={() => onPick(e)}>
            {e}
          </button>
        ))}
      </div>
    </ComposerPop>
  )
}

export function FormatTextPop({ open, onClose, onFormat }) {
  const items = [
    { id: 'bold', label: 'In đậm', icon: 'fa-bold', before: '**', after: '**' },
    { id: 'italic', label: 'In nghiêng', icon: 'fa-italic', before: '*', after: '*' },
    { id: 'code', label: 'Mã', icon: 'fa-code', before: '`', after: '`' },
    { id: 'quote', label: 'Trích dẫn', icon: 'fa-quote-left', before: '> ', after: '' },
  ]
  return (
    <ComposerPop open={open} onClose={onClose} className="format-pop">
      <div className="cmp-pop-head">
        <strong>Định dạng</strong>
      </div>
      <div className="format-list">
        {items.map((it) => (
          <button key={it.id} type="button" className="format-item" onClick={() => onFormat(it)}>
            <i className={`fa-solid ${it.icon}`} />
            {it.label}
          </button>
        ))}
      </div>
    </ComposerPop>
  )
}

export function QuickReplyPop({ open, onClose, userEmail, onPick, toast }) {
  const [list, setList] = useState(() => loadQuickReplies(userEmail))
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    if (open) {
      setList(loadQuickReplies(userEmail))
      setDraft('')
      setEditing(false)
    }
  }, [open, userEmail])

  const add = () => {
    const t = draft.trim()
    if (!t) return
    if (list.includes(t)) {
      toast?.('Tin nhắn này đã có sẵn', 'info')
      return
    }
    const next = [t, ...list].slice(0, 30)
    setList(next)
    saveQuickReplies(userEmail, next)
    setDraft('')
    toast?.('Đã thêm tin nhắn nhanh', 'success')
  }

  const remove = (item) => {
    const next = list.filter((x) => x !== item)
    setList(next)
    saveQuickReplies(userEmail, next)
  }

  return (
    <ComposerPop open={open} onClose={onClose} className="quick-pop">
      <div className="cmp-pop-head">
        <strong>Tin nhắn nhanh</strong>
        <button type="button" className="bank-quick-manage" onClick={() => setEditing((v) => !v)}>
          {editing ? 'Xong' : 'Quản lý'}
        </button>
      </div>
      {editing ? (
        <div className="quick-edit">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Thêm câu trả lời nhanh…"
            maxLength={200}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
            }}
          />
          <button type="button" className="btn-primary" style={{ width: 'auto', padding: '0 12px' }} onClick={add}>
            Thêm
          </button>
        </div>
      ) : null}
      <div className="quick-list">
        {list.map((item) => (
          <div key={item} className="quick-row">
            <button type="button" className="quick-item" onClick={() => onPick(item)}>
              {item}
            </button>
            {editing ? (
              <button type="button" className="icon-btn danger" title="Xóa" onClick={() => remove(item)}>
                <i className="fa-solid fa-trash" />
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ComposerPop>
  )
}

export function ContactCardPop({ open, onClose, user, friends, onSend }) {
  return (
    <ComposerPop open={open} onClose={onClose} className="contact-pop">
      <div className="cmp-pop-head">
        <strong>Gửi danh thiếp</strong>
      </div>
      <button
        type="button"
        className="contact-pick self"
        onClick={() =>
          onSend({
            type: 'contact_card',
            name: user.name,
            email: user.email,
            avatar: user.avatar,
            role_title: user.roleTitle || user.role_title || '',
            sub_info: user.subInfo || user.sub_info || '',
          })
        }
      >
        <img src={user.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.email}`} alt="" />
        <span>
          <strong>Danh thiếp của tôi</strong>
          <em>{user.email}</em>
        </span>
      </button>
      <div className="cmp-pop-sub">Bạn bè</div>
      <div className="contact-pick-list">
        {(friends || []).length === 0 ? <div className="muted pad-sm">Chưa có bạn bè để gửi.</div> : null}
        {(friends || []).map((f) => (
          <button
            key={f.email}
            type="button"
            className="contact-pick"
            onClick={() =>
              onSend({
                type: 'contact_card',
                name: f.name,
                email: f.email,
                avatar: f.avatar,
                role_title: f.role_title || f.roleTitle || '',
                sub_info: f.sub_info || f.subInfo || '',
              })
            }
          >
            <img src={f.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${f.email}`} alt="" />
            <span>
              <strong>{f.name || f.email}</strong>
              <em>{f.email}</em>
            </span>
          </button>
        ))}
      </div>
    </ComposerPop>
  )
}

export function ScreenshotMenuPop({ open, onClose, onCapture, onPickImage }) {
  return (
    <ComposerPop open={open} onClose={onClose} className="ss-menu-pop">
      <button type="button" className="format-item" onClick={onCapture}>
        <i className="fa-solid fa-desktop" /> Chụp màn hình / cửa sổ
      </button>
      <button type="button" className="format-item" onClick={onPickImage}>
        <i className="fa-regular fa-image" /> Chọn ảnh có sẵn để cắt gửi
      </button>
    </ComposerPop>
  )
}

export function ComposerMorePop({ open, onClose, items }) {
  return (
    <ComposerPop open={open} onClose={onClose} className="more-pop">
      <div className="cmp-pop-head">
        <strong>Thêm</strong>
      </div>
      <div className="format-list">
        {items.map((it) => (
          <button key={it.id} type="button" className="format-item" onClick={it.onClick}>
            <i className={`fa-solid ${it.icon}`} />
            {it.label}
          </button>
        ))}
      </div>
    </ComposerPop>
  )
}

async function grabDisplayFrame() {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Trình duyệt này không hỗ trợ chụp màn hình. Hãy dùng Chrome/Edge trên máy tính.')
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {
      displaySurface: 'monitor',
      frameRate: 5,
    },
    audio: false,
    preferCurrentTab: false,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'include',
    systemAudio: 'exclude',
  })
  try {
    const track = stream.getVideoTracks()[0]
    if (!track) throw new Error('Không lấy được hình màn hình')
    const video = document.createElement('video')
    video.playsInline = true
    video.muted = true
    video.srcObject = stream
    await video.play()
    // Đợi 1–2 frame để buffer có dữ liệu thật
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const w = video.videoWidth || 1280
    const h = video.videoHeight || 720
    if (!w || !h) throw new Error('Không đọc được kích thước màn hình')
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, w, h)
    const dataUrl = canvas.toDataURL('image/png')
    return { dataUrl, width: w, height: h }
  } finally {
    stream.getTracks().forEach((t) => {
      try {
        t.stop()
      } catch {
        /* ignore */
      }
    })
  }
}

function cropDataUrl(dataUrl, rect) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const sx = Math.max(0, Math.round(rect.x))
      const sy = Math.max(0, Math.round(rect.y))
      const sw = Math.max(1, Math.round(rect.w))
      const sh = Math.max(1, Math.round(rect.h))
      const canvas = document.createElement('canvas')
      canvas.width = sw
      canvas.height = sh
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Không cắt được ảnh'))
            return
          }
          const stamp = new Date()
          const name = `chup-man-hinh_${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, '0')}${String(stamp.getDate()).padStart(2, '0')}_${String(stamp.getHours()).padStart(2, '0')}${String(stamp.getMinutes()).padStart(2, '0')}${String(stamp.getSeconds()).padStart(2, '0')}.png`
          resolve(new File([blob], name, { type: 'image/png' }))
        },
        'image/png',
        0.95,
      )
    }
    img.onerror = () => reject(new Error('Không tải được ảnh chụp'))
    img.src = dataUrl
  })
}

/** Chụp màn hình / cửa sổ / tab (hoặc seedImage sẵn) → chọn vùng → trả File PNG qua onCapture */
export function ScreenshotCapture({ open, onClose, onCapture, toast, seedImage = null }) {
  const [phase, setPhase] = useState('idle') // idle | capturing | edit
  const [shot, setShot] = useState(null) // { dataUrl, width, height }
  const [sel, setSel] = useState(null) // { x,y,w,h } theo toạ độ ảnh gốc
  const [drag, setDrag] = useState(null)
  const [busy, setBusy] = useState(false)
  const [layoutTick, setLayoutTick] = useState(0)
  const stageRef = useRef(null)
  const imgRef = useRef(null)

  useEffect(() => {
    if (!open) {
      setPhase('idle')
      setShot(null)
      setSel(null)
      setDrag(null)
      setBusy(false)
      return
    }
    let cancelled = false
    ;(async () => {
      if (seedImage?.dataUrl) {
        setShot(seedImage)
        setSel(null)
        setPhase('edit')
        return
      }
      setPhase('capturing')
      try {
        const frame = await grabDisplayFrame()
        if (cancelled) return
        setShot(frame)
        setSel(null)
        setPhase('edit')
      } catch (ex) {
        if (cancelled) return
        const msg = String(ex?.message || '')
        if (/Permission|NotAllowed|denied|Abort/i.test(msg) || ex?.name === 'NotAllowedError') {
          toast?.('Đã huỷ chọn màn hình', 'info')
        } else {
          toast?.(msg || 'Chụp màn hình thất bại', 'error')
        }
        onClose?.()
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, seedImage])

  const toNatural = (clientX, clientY) => {
    const img = imgRef.current
    if (!img) return { x: 0, y: 0 }
    const r = img.getBoundingClientRect()
    const sx = shot.width / r.width
    const sy = shot.height / r.height
    return {
      x: Math.min(Math.max(0, (clientX - r.left) * sx), shot.width),
      y: Math.min(Math.max(0, (clientY - r.top) * sy), shot.height),
    }
  }

  const onPointerDown = (e) => {
    if (!shot || e.button !== 0) return
    e.preventDefault()
    const p = toNatural(e.clientX, e.clientY)
    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y })
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e) => {
    if (!drag) return
    const p = toNatural(e.clientX, e.clientY)
    setDrag((d) => (d ? { ...d, x1: p.x, y1: p.y } : d))
  }

  const onPointerUp = () => {
    if (!drag) return
    const x = Math.min(drag.x0, drag.x1)
    const y = Math.min(drag.y0, drag.y1)
    const w = Math.abs(drag.x1 - drag.x0)
    const h = Math.abs(drag.y1 - drag.y0)
    setDrag(null)
    if (w < 8 || h < 8) {
      setSel(null)
      return
    }
    setSel({ x, y, w, h })
  }

  const liveSel = (() => {
    if (drag) {
      return {
        x: Math.min(drag.x0, drag.x1),
        y: Math.min(drag.y0, drag.y1),
        w: Math.abs(drag.x1 - drag.x0),
        h: Math.abs(drag.y1 - drag.y0),
      }
    }
    return sel
  })()

  void layoutTick
  const cssSel = (() => {
    if (!liveSel || !shot || !imgRef.current) return null
    const r = imgRef.current.getBoundingClientRect()
    const stage = stageRef.current?.getBoundingClientRect()
    if (!stage || !r.width) return null
    const sx = r.width / shot.width
    const sy = r.height / shot.height
    return {
      left: r.left - stage.left + liveSel.x * sx,
      top: r.top - stage.top + liveSel.y * sy,
      width: liveSel.w * sx,
      height: liveSel.h * sy,
    }
  })()

  const emitFile = async (rect) => {
    if (!shot) return
    setBusy(true)
    try {
      const file = await cropDataUrl(shot.dataUrl, rect || { x: 0, y: 0, w: shot.width, h: shot.height })
      onCapture?.(file)
      onClose?.()
    } catch (ex) {
      toast?.(ex.message || 'Không tạo được ảnh', 'error')
    } finally {
      setBusy(false)
    }
  }

  const retake = async () => {
    if (seedImage?.dataUrl) {
      onClose?.()
      return
    }
    setPhase('capturing')
    setShot(null)
    setSel(null)
    try {
      const frame = await grabDisplayFrame()
      setShot(frame)
      setPhase('edit')
    } catch (ex) {
      toast?.(ex.message || 'Chụp lại thất bại', 'error')
      onClose?.()
    }
  }

  if (!open) return null

  return (
    <div className="ss-overlay" role="dialog" aria-modal="true" aria-label="Chụp màn hình">
      <div className="ss-topbar">
        <div className="ss-title">
          <i className="fa-solid fa-scissors" />
          {phase === 'capturing' ? 'Đang chờ chọn màn hình…' : 'Kéo chuột để chọn vùng cần gửi'}
        </div>
        <div className="ss-actions">
          {phase === 'edit' ? (
            <>
              <button type="button" className="btn-ghost ss-btn" disabled={busy} onClick={retake}>
                <i className="fa-solid fa-rotate-right" /> Chụp lại
              </button>
              <button type="button" className="btn-ghost ss-btn" disabled={busy} onClick={() => emitFile(null)}>
                Gửi toàn bộ
              </button>
              <button
                type="button"
                className="btn-primary ss-btn"
                disabled={busy || !sel}
                onClick={() => emitFile(sel)}
              >
                {busy ? 'Đang gửi…' : 'Gửi vùng chọn'}
              </button>
            </>
          ) : null}
          <button type="button" className="icon-btn ss-close" onClick={onClose} aria-label="Huỷ" disabled={busy}>
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
      </div>

      {phase === 'capturing' ? (
        <div className="ss-loading">
          <i className="fa-solid fa-spinner fa-spin" />
          <p>Chọn cửa sổ, tab hoặc toàn màn hình trong hộp thoại của trình duyệt…</p>
        </div>
      ) : null}

      {phase === 'edit' && shot ? (
        <div
          className="ss-stage"
          ref={stageRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <img
            ref={imgRef}
            src={shot.dataUrl}
            alt="Ảnh chụp màn hình"
            className="ss-image"
            draggable={false}
            onLoad={() => setLayoutTick((n) => n + 1)}
          />
          {cssSel && cssSel.width > 2 && cssSel.height > 2 ? (
            <div
              className="ss-selection"
              style={{
                left: cssSel.left,
                top: cssSel.top,
                width: cssSel.width,
                height: cssSel.height,
              }}
            />
          ) : (
            <div className="ss-hint">Kéo để chọn vùng · hoặc bấm “Gửi toàn bộ”</div>
          )}
        </div>
      ) : null}
    </div>
  )
}

export const BANK_OPTIONS = [
  { code: 'agribank', name: 'Agribank', color: '#00873e' },
  { code: 'vietcombank', name: 'Vietcombank', color: '#006b68' },
  { code: 'vietinbank', name: 'VietinBank', color: '#0055a5' },
  { code: 'bidv', name: 'BIDV', color: '#1a5ba8' },
  { code: 'techcombank', name: 'Techcombank', color: '#e60012' },
  { code: 'mbbank', name: 'MB Bank', color: '#141ed2' },
  { code: 'vpbank', name: 'VPBank', color: '#00a651' },
  { code: 'acb', name: 'ACB', color: '#003b70' },
  { code: 'sacombank', name: 'Sacombank', color: '#004b87' },
  { code: 'tpbank', name: 'TPBank', color: '#7c1f7a' },
  { code: 'vib', name: 'VIB', color: '#0066b3' },
  { code: 'shb', name: 'SHB', color: '#e87722' },
  { code: 'hdbank', name: 'HDBank', color: '#e31837' },
  { code: 'ocb', name: 'OCB', color: '#00a0e3' },
  { code: 'msb', name: 'MSB', color: '#d71920' },
  { code: 'seabank', name: 'SeABank', color: '#006fba' },
  { code: 'lpbank', name: 'LPBank', color: '#00a651' },
  { code: 'eximbank', name: 'Eximbank', color: '#004b87' },
  { code: 'other', name: 'Ngân hàng khác', color: '#5f6368' },
]

export function bankMeta(code) {
  return BANK_OPTIONS.find((b) => b.code === code) || BANK_OPTIONS[BANK_OPTIONS.length - 1]
}

export function BankLogo({ code, size = 40 }) {
  const meta = bankMeta(code)
  const short = (meta.name || '?')
    .replace(/Bank|bank/g, '')
    .trim()
    .slice(0, 3)
    .toUpperCase()
  return (
    <span
      className="bank-logo"
      style={{ width: size, height: size, background: meta.color, fontSize: Math.max(10, size * 0.28) }}
      title={meta.name}
    >
      {short || 'NH'}
    </span>
  )
}

export function BankAccountsManageModal({ open, onClose, toast, onChanged }) {
  const [accounts, setAccounts] = useState([])
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(null) // null | {} | account
  const [form, setForm] = useState({
    bank_code: 'agribank',
    bank_name: 'Agribank',
    account_number: '',
    account_holder: '',
    is_default: false,
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await api('/api/bank-accounts')
      setAccounts(res.accounts || [])
      onChanged?.(res.accounts || [])
    } catch (ex) {
      toast?.(ex.message || 'Không tải được danh sách STK', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open) {
      setEditing(null)
      setErr('')
      load()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const startAdd = () => {
    setEditing({})
    setForm({
      bank_code: 'agribank',
      bank_name: 'Agribank',
      account_number: '',
      account_holder: '',
      is_default: accounts.length === 0,
    })
    setErr('')
  }

  const startEdit = (acc) => {
    setEditing(acc)
    setForm({
      bank_code: acc.bank_code || 'other',
      bank_name: acc.bank_name || '',
      account_number: acc.account_number || '',
      account_holder: acc.account_holder || '',
      is_default: !!acc.is_default,
    })
    setErr('')
  }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const body = {
        bank_code: form.bank_code,
        bank_name: form.bank_name.trim() || bankMeta(form.bank_code).name,
        account_number: form.account_number,
        account_holder: form.account_holder,
        is_default: !!form.is_default,
      }
      if (editing?.id) await api(`/api/bank-accounts/${editing.id}`, 'PUT', body)
      else await api('/api/bank-accounts', 'POST', body)
      toast?.(editing?.id ? 'Đã cập nhật số tài khoản' : 'Đã thêm số tài khoản', 'success')
      setEditing(null)
      await load()
    } catch (ex) {
      setErr(ex.message || 'Lưu thất bại')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (acc) => {
    if (!window.confirm(`Xóa STK ${acc.account_number}?`)) return
    try {
      await api(`/api/bank-accounts/${acc.id}`, 'DELETE')
      toast?.('Đã xóa số tài khoản', 'success')
      await load()
    } catch (ex) {
      toast?.(ex.message || 'Xóa thất bại', 'error')
    }
  }

  const setDefault = async (acc) => {
    try {
      await api(`/api/bank-accounts/${acc.id}/default`, 'POST')
      toast?.('Đã đặt làm mặc định', 'success')
      await load()
    } catch (ex) {
      toast?.(ex.message || 'Không đặt được mặc định', 'error')
    }
  }

  return (
    <ModalShell title="Quản lý số tài khoản" open={open} onClose={onClose} wide>
      {editing ? (
        <form onSubmit={save} className="bank-form">
          <div className="field">
            <label>Ngân hàng</label>
            <select
              value={form.bank_code}
              onChange={(e) => {
                const code = e.target.value
                setForm((f) => ({ ...f, bank_code: code, bank_name: bankMeta(code).name }))
              }}
            >
              {BANK_OPTIONS.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          {form.bank_code === 'other' ? (
            <div className="field">
              <label>Tên ngân hàng</label>
              <input
                value={form.bank_name}
                onChange={(e) => setForm((f) => ({ ...f, bank_name: e.target.value }))}
                maxLength={80}
                required
              />
            </div>
          ) : null}
          <div className="field">
            <label>Số tài khoản</label>
            <input
              value={form.account_number}
              onChange={(e) => setForm((f) => ({ ...f, account_number: e.target.value.replace(/[^\d\s\-]/g, '') }))}
              inputMode="numeric"
              placeholder="Chỉ nhập chữ số"
              required
            />
          </div>
          <div className="field">
            <label>Chủ tài khoản</label>
            <input
              value={form.account_holder}
              onChange={(e) => setForm((f) => ({ ...f, account_holder: e.target.value }))}
              placeholder="Họ và tên in trên thẻ / sổ"
              maxLength={80}
              required
            />
          </div>
          <label className="bank-check">
            <input
              type="checkbox"
              checked={!!form.is_default}
              onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))}
            />
            Đặt làm mặc định
          </label>
          {err ? <div className="err">{err}</div> : null}
          <div className="bank-form-actions">
            <button type="button" className="btn-ghost" onClick={() => setEditing(null)} disabled={busy}>
              Huỷ
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Đang lưu…' : 'Lưu'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="bank-manage-head">
            <p>Lưu STK để gửi nhanh trong hội thoại — chỉ bạn thấy danh sách này.</p>
            <button type="button" className="btn-primary" style={{ width: 'auto', padding: '0 14px' }} onClick={startAdd}>
              <i className="fa-solid fa-plus" /> Thêm STK
            </button>
          </div>
          {loading ? <div className="muted">Đang tải…</div> : null}
          {!loading && !accounts.length ? (
            <div className="bank-empty">Chưa có số tài khoản nào. Bấm Thêm STK để bắt đầu.</div>
          ) : null}
          <div className="bank-manage-list">
            {accounts.map((acc) => (
              <div key={acc.id} className="bank-manage-item">
                <BankLogo code={acc.bank_code} />
                <div className="bank-manage-meta">
                  <div className="bank-manage-num">
                    {acc.account_number}
                    {acc.is_default ? <span className="bank-default-pill">Mặc định</span> : null}
                  </div>
                  <div className="bank-manage-sub">
                    {acc.bank_name} · {acc.account_holder}
                  </div>
                </div>
                <div className="bank-manage-actions">
                  {!acc.is_default ? (
                    <button type="button" className="icon-btn" title="Đặt mặc định" onClick={() => setDefault(acc)}>
                      <i className="fa-regular fa-star" />
                    </button>
                  ) : null}
                  <button type="button" className="icon-btn" title="Sửa" onClick={() => startEdit(acc)}>
                    <i className="fa-solid fa-pen" />
                  </button>
                  <button type="button" className="icon-btn danger" title="Xóa" onClick={() => remove(acc)}>
                    <i className="fa-solid fa-trash" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </ModalShell>
  )
}

export function BankQuickSend({ open, accounts, onClose, onManage, onPick }) {
  if (!open) return null
  return (
    <>
      <div className="bank-pop-backdrop" onClick={onClose} />
      <div className="bank-quick-pop" role="dialog" aria-label="Gửi nhanh số tài khoản">
        <div className="bank-quick-head">
          <strong>Gửi nhanh số tài khoản</strong>
          <button type="button" className="bank-quick-manage" onClick={onManage}>
            Quản lý
          </button>
        </div>
        {!accounts.length ? (
          <div className="bank-quick-empty">
            <p>Chưa có STK nào.</p>
            <button type="button" className="btn-primary" style={{ width: 'auto', padding: '0 14px' }} onClick={onManage}>
              Thêm ngay
            </button>
          </div>
        ) : (
          <div className="bank-quick-list">
            {accounts.map((acc) => (
              <button key={acc.id} type="button" className="bank-quick-item" onClick={() => onPick(acc)}>
                <BankLogo code={acc.bank_code} size={36} />
                <span className="bank-quick-meta">
                  <span className="bank-quick-num">
                    {acc.account_number}
                    {acc.is_default ? <em className="bank-default-pill">Mặc định</em> : null}
                  </span>
                  <span className="bank-quick-sub">
                    {acc.bank_name} · {acc.account_holder}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

export function CreatePostModal({ open, onClose, user, onCreated, toast }) {
  const [content, setContent] = useState('')
  const [subject, setSubject] = useState('Chuyên đề chung')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [file, setFile] = useState(null)
  const fileRef = useRef(null)

  const subjects = [
    'Chuyên đề chung',
    'Toán học',
    'Vật lý',
    'Hóa học',
    'Sinh học',
    'Ngữ văn',
    'Tiếng Anh',
    'Lịch sử',
    'Địa lý',
    'Tin học',
  ]

  useEffect(() => {
    if (open) {
      setContent('')
      setSubject('Chuyên đề chung')
      setFile(null)
      setErr('')
    }
  }, [open])

  async function submit(e) {
    e.preventDefault()
    if (!content.trim() && !file) {
      setErr('Nhập nội dung hoặc đính kèm tệp')
      return
    }
    setBusy(true)
    setErr('')
    try {
      let attachment = null
      if (file) {
        const up = await uploadFile(file, {
          title: file.name,
          file_type: file.type.startsWith('image/')
            ? 'image'
            : file.type.startsWith('video/')
              ? 'video'
              : file.name.split('.').pop() || 'file',
          mime_type: file.type || 'application/octet-stream',
          subject: subject.trim() || 'Chuyên đề chung',
          room_id: 'forum',
          uploader_email: user.email,
          uploader_name: user.name,
        })
        attachment = {
          doc_id: up.doc_id,
          title: up.title,
          file_type: up.file_type,
          file_size: up.file_size,
          mime_type: up.mime_type,
          drive_url: up.drive_url,
          drive_download_url: up.drive_download_url,
        }
      }
      const body = {
        author_id: user.id,
        author_email: user.email,
        author_name: user.name,
        author_role_title: user.roleTitle || user.role_title || 'Thành viên',
        avatar: user.avatar,
        subject: subject.trim() || 'Chuyên đề chung',
        content: content.trim(),
        attachment,
      }
      const res = await api('/api/posts', 'POST', body)
      toast?.('Đã đăng bài', 'success')
      onCreated?.({
        id: res.id || res.post_id,
        author_id: res.author_id || user.id,
        author_email: (body.author_email || '').toLowerCase(),
        author_name: body.author_name,
        author_role_title: body.author_role_title,
        avatar: body.avatar,
        subject: body.subject,
        content: body.content,
        attachment: res.attachment || attachment,
        likes: [],
        comments: [],
        shares_count: 0,
        created_at: res.created_at || new Date().toISOString(),
      })
      onClose()
    } catch (ex) {
      setErr(ex.message || 'Đăng bài thất bại')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalShell title="Đăng bài lên Diễn đàn" open={open} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="field">
          <label>Chủ đề / Môn học</label>
          <select
            className="forum-subject-select"
            style={{ width: '100%', height: 40 }}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          >
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Nội dung</label>
          <textarea
            rows={5}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Chia sẻ câu hỏi, bài học, tài liệu…"
            style={{ resize: 'vertical', minHeight: 120 }}
          />
        </div>
        <div className="field">
          <button type="button" className="btn-ghost" onClick={() => fileRef.current?.click()}>
            <i className="fa-solid fa-paperclip" /> {file ? file.name : 'Đính kèm ảnh / video / tệp (tuỳ chọn)'}
          </button>
          <input
            ref={fileRef}
            className="hidden-file"
            type="file"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null)
              e.target.value = ''
            }}
          />
        </div>
        {err ? <div className="err">{err}</div> : null}
        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? 'Đang đăng…' : 'Đăng bài'}
        </button>
      </form>
    </ModalShell>
  )
}
