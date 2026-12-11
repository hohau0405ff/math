const KEYS = {
  user: 'edushare_user_v7',
  token: 'edushare_access_token',
  room: 'edushare_active_room_v7',
  theme: 'edushare_theme_v7',
  msg: 'edushare_msg_cache_v1_',
}

export const guestUser = {
  id: 'usr_guest',
  email: '',
  name: 'Khách',
  role: 'guest',
  roleTitle: 'Chế độ xem',
  subInfo: 'Chưa đăng nhập',
  avatar: 'https://api.dicebear.com/7.x/bottts/svg?seed=GuestVisitor',
}

export function loadUser() {
  try {
    const raw = localStorage.getItem(KEYS.user)
    return raw ? JSON.parse(raw) : guestUser
  } catch {
    return guestUser
  }
}

export function saveUser(user) {
  if (!user || user.role === 'guest') {
    localStorage.removeItem(KEYS.user)
    localStorage.removeItem(KEYS.token)
    return
  }
  localStorage.setItem(KEYS.user, JSON.stringify(user))
}

export function getToken() {
  return localStorage.getItem(KEYS.token) || ''
}

export function saveToken(token) {
  if (token) localStorage.setItem(KEYS.token, token)
  else localStorage.removeItem(KEYS.token)
}

export function loadActiveRoom() {
  return localStorage.getItem(KEYS.room) || 'room_community'
}

export function saveActiveRoom(id) {
  if (id) localStorage.setItem(KEYS.room, id)
}

export function cacheKey(email, roomId) {
  return `${KEYS.msg}${(email || 'guest').toLowerCase()}__${roomId}`
}

export function readMsgCache(email, roomId) {
  try {
    const raw = localStorage.getItem(cacheKey(email, roomId))
    const parsed = raw ? JSON.parse(raw) : null
    return Array.isArray(parsed?.messages) ? parsed.messages : []
  } catch {
    return []
  }
}

export function writeMsgCache(email, roomId, messages) {
  try {
    const clean = (messages || [])
      .filter((m) => m?.id && !String(m.id).startsWith('temp_'))
      .slice(-150)
      .map((m) => {
        const copy = { ...m }
        delete copy._rawFile
        if (copy.attachment) {
          copy.attachment = { ...copy.attachment }
          delete copy.attachment._rawFile
          delete copy.attachment.local_preview_url
          delete copy.attachment.file_base64
        }
        if (typeof copy.sender_avatar === 'string' && copy.sender_avatar.startsWith('data:')) {
          copy.sender_avatar = ''
        }
        return copy
      })
    localStorage.setItem(
      cacheKey(email, roomId),
      JSON.stringify({ roomId, updatedAt: Date.now(), messages: clean }),
    )
  } catch {
    /* quota */
  }
}

export async function api(endpoint, method = 'GET', body = null, signal = null) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'

  const res = await fetch(endpoint, {
    method,
    headers,
    body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
    cache: 'no-store',
    signal,
  })

  if (!res.ok) {
    let msg = 'Lỗi kết nối máy chủ'
    try {
      const data = await res.json()
      msg = data.detail || data.message || msg
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  return res.json()
}

export function uploadFile(file, meta = {}, onProgress) {
  return new Promise((resolve, reject) => {
    const fd = new FormData()
    fd.append('file', file, meta.title || file.name || 'file')
    Object.entries(meta).forEach(([k, v]) => {
      if (v != null && v !== '') fd.append(k, v)
    })
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/docs/upload')
    xhr.timeout = 600000
    const token = getToken()
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (e) => {
      if (onProgress && e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100))
      }
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText))
        } catch {
          reject(new Error('Phản hồi upload không hợp lệ'))
        }
      } else {
        let msg = `Upload thất bại (HTTP ${xhr.status})`
        try {
          const data = JSON.parse(xhr.responseText || '{}')
          if (data.detail || data.message) msg = data.detail || data.message
        } catch {
          /* ignore */
        }
        reject(new Error(msg))
      }
    }
    xhr.onerror = () => reject(new Error('Lỗi mạng khi upload'))
    xhr.ontimeout = () => reject(new Error('Hết thời gian upload'))
    xhr.send(fd)
  })
}

export function formatTime(iso) {
  if (!iso) return ''
  try {
    const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : iso + 'Z')
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })
  } catch {
    return ''
  }
}

export function lastPreview(room) {
  const lm = room?.last_message
  if (!lm) return 'Chưa có tin nhắn'
  if (typeof lm === 'string') return lm
  if (lm.is_recalled || lm.text === 'Tin nhắn đã được thu hồi') return 'Tin nhắn đã được thu hồi'
  if (lm.text) return lm.text
  const att = lm.attachment
  if (!att) return 'Chưa có tin nhắn'
  if (att.type === 'online_meeting') return 'Họp nhóm'
  if (att.type === 'bank_account') return `STK ${att.bank_name || ''} ${att.account_number || ''}`.trim()
  if (att.type === 'contact_card') return `Danh thiếp: ${att.name || att.email || ''}`.trim()
  if (att.type === 'geochalk_project') return 'Bản vẽ GeoChalk'
  if ((att.file_type || '').includes('image') || (att.mime_type || '').startsWith('image/')) return 'Hình ảnh'
  if ((att.file_type || '').includes('video') || (att.mime_type || '').startsWith('video/')) return 'Video'
  return att.title || 'Tệp đính kèm'
}
