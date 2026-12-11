import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api, formatTime } from './api'

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'])
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'mkv', 'avi', 'ogv', '3gp'])

const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  ogv: 'video/ogg',
  '3gp': 'video/3gpp',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  txt: 'text/plain',
  csv: 'text/csv',
}

export function getFileExt(filename = '', mime = '') {
  const name = String(filename || '').trim()
  const idx = name.lastIndexOf('.')
  if (idx > 0 && idx < name.length - 1) {
    return name.slice(idx + 1).toLowerCase()
  }
  const m = String(mime || '').toLowerCase().split(';')[0].trim()
  const found = Object.entries(MIME_BY_EXT).find(([, v]) => v === m)
  if (found) return found[0]
  if (m.startsWith('image/')) return m.split('/')[1] || 'png'
  if (m.startsWith('video/')) return m.split('/')[1] || 'mp4'
  return 'file'
}

export function inferPickedFileMeta(file) {
  const ext = getFileExt(file?.name, file?.type)
  const rawMime = (file?.type || '').trim()
  const mime =
    rawMime && rawMime !== 'application/octet-stream'
      ? rawMime
      : MIME_BY_EXT[ext] || 'application/octet-stream'
  const isHeic = ext === 'heic' || ext === 'heif' || mime === 'image/heic' || mime === 'image/heif'
  const isImage = !isHeic && (mime.startsWith('image/') || IMAGE_EXTS.has(ext))
  const isVideo = mime.startsWith('video/') || VIDEO_EXTS.has(ext)
  const sizeBytes = Number(file?.size || 0)
  const sizeStr =
    sizeBytes < 1024 * 1024
      ? `${Math.max(1, Math.round(sizeBytes / 1024))} KB`
      : `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
  return {
    title: (file?.name || '').trim() || `file_${Date.now()}.${ext}`,
    file_type: isImage ? 'image' : isVideo ? 'video' : ext,
    mime_type: mime,
    file_size: sizeStr,
    isImage,
    isVideo,
  }
}

export async function stabilizePickedFile(file, preferredName = '') {
  if (!file) throw new Error('Không đọc được tệp đã chọn.')
  // Với tệp <= 30MB, sao chép sang bộ nhớ để tránh mất handle URI trên Android/iOS
  if (file.size > 0 && file.size <= 30 * 1024 * 1024) {
    try {
      const buf = await file.arrayBuffer()
      if (buf && buf.byteLength > 0) {
        return new File([buf], preferredName || file.name || 'file', {
          type: file.type || 'application/octet-stream',
          lastModified: file.lastModified || Date.now(),
        })
      }
    } catch {
      /* fallback dùng trực tiếp file */
    }
  }
  return file
}

export function isSpecialCardAttachment(att) {
  return (
    !att ||
    att.type === 'online_meeting' ||
    att.type === 'bank_account' ||
    att.type === 'contact_card' ||
    att.type === 'geochalk_project'
  )
}

export function isImageAttachment(att) {
  if (isSpecialCardAttachment(att)) return false
  const ft = (att.file_type || '').toLowerCase()
  const mime = (att.mime_type || '').toLowerCase()
  const ext = getFileExt(att.title || '', mime)
  if (ext === 'heic' || ext === 'heif' || mime === 'image/heic' || mime === 'image/heif') return false
  return ft === 'image' || ft.includes('image') || mime.startsWith('image/') || IMAGE_EXTS.has(ext)
}

export function isVideoAttachment(att) {
  if (isSpecialCardAttachment(att)) return false
  const ft = (att.file_type || '').toLowerCase()
  const mime = (att.mime_type || '').toLowerCase()
  const ext = getFileExt(att.title || '', mime)
  return ft === 'video' || ft.includes('video') || mime.startsWith('video/') || VIDEO_EXTS.has(ext)
}

export function isDownloadableAttachment(att) {
  if (isSpecialCardAttachment(att)) return false
  return Boolean(att.doc_id || att.drive_download_url || att.drive_url || att.local_preview_url || att.file_base64)
}

export function getInlineMediaUrl(att) {
  if (!att) return ''
  if (att.local_preview_url) return att.local_preview_url
  if (att.file_base64 && att.file_base64.startsWith('data:')) return att.file_base64
  if (att.doc_id) return `/api/docs/${encodeURIComponent(att.doc_id)}/download?inline=1`
  if (att.drive_url) {
    return `${att.drive_url}${att.drive_url.includes('?') ? '&' : '?'}inline=1`
  }
  return ''
}

export function getDownloadUrl(att) {
  if (!att) return ''
  if (att.doc_id) return `/api/docs/${encodeURIComponent(att.doc_id)}/download`
  return att.drive_download_url || att.drive_url || att.local_preview_url || ''
}

function triggerAnchorDownload(href, filename) {
  const a = document.createElement('a')
  a.href = href
  a.download = filename || 'file'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

export async function downloadAttachment(att, toast) {
  if (!att) return
  const filename = att.title || `edushare_${Date.now()}`

  if (att.file_base64 && att.file_base64.startsWith('data:')) {
    try {
      const res = await fetch(att.file_base64)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      triggerAnchorDownload(url, filename)
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      toast?.(`Đã lưu "${filename}" về máy`, 'success')
      return
    } catch {
      /* fallback */
    }
  }

  const url = getDownloadUrl(att)
  if (!url) {
    toast?.('Không tìm thấy đường dẫn tải xuống của tệp này.', 'error')
    return
  }

  if (url.startsWith('blob:')) {
    triggerAnchorDownload(url, filename)
    toast?.(`Đã lưu "${filename}" về máy`, 'success')
    return
  }

  try {
    toast?.(`Đang tải về: ${filename}…`, 'info')
    const res = await fetch(url)
    if (!res.ok) {
      let errMsg = `Không thể tải tệp (HTTP ${res.status})`
      try {
        const j = await res.json()
        if (j?.detail) errMsg = j.detail
      } catch {
        /* ignore */
      }
      throw new Error(errMsg)
    }
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    triggerAnchorDownload(blobUrl, filename)
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2500)
    toast?.(`Đã lưu "${filename}" về máy!`, 'success')
  } catch (err) {
    // Nếu fetch blob lỗi (ví dụ tệp lớn), fallback sang tải trực tiếp qua trình duyệt
    if (String(err?.message || '').includes('HTTP 404')) {
      toast?.(err.message, 'error')
      return
    }
    triggerAnchorDownload(url, filename)
    toast?.(`Đang tải về "${filename}"…`, 'info')
  }
}

export async function copyImageToClipboard(att, toast) {
  if (!att) return
  const src = getInlineMediaUrl(att)
  if (!src) {
    toast?.('Không có nguồn ảnh để sao chép', 'error')
    return
  }
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = () => reject(new Error('Không tải được ảnh'))
      img.src = src
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth || img.width
    canvas.height = img.naturalHeight || img.height
    canvas.getContext('2d').drawImage(img, 0, 0)
    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!pngBlob || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      throw new Error('Clipboard image unsupported')
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
    toast?.('Đã sao chép hình ảnh vào bộ nhớ tạm', 'success')
  } catch {
    const fallbackUrl = att.doc_id
      ? `${location.origin}/api/docs/${encodeURIComponent(att.doc_id)}/download?inline=1`
      : src
    try {
      await navigator.clipboard?.writeText(fallbackUrl)
      toast?.('Đã sao chép liên kết hình ảnh', 'info')
    } catch {
      toast?.('Trình duyệt không hỗ trợ sao chép hình ảnh', 'error')
    }
  }
}

export function fileIconMeta(att) {
  const ext = getFileExt(att?.title, att?.mime_type)
  if (isVideoAttachment(att)) return { icon: 'fa-file-video', color: '#8b5cf6' }
  if (isImageAttachment(att)) return { icon: 'fa-file-image', color: '#0ea5e9' }
  if (ext === 'pdf') return { icon: 'fa-file-pdf', color: '#ef4444' }
  if (ext === 'doc' || ext === 'docx') return { icon: 'fa-file-word', color: '#2563eb' }
  if (ext === 'xls' || ext === 'xlsx' || ext === 'csv') return { icon: 'fa-file-excel', color: '#16a34a' }
  if (ext === 'ppt' || ext === 'pptx') return { icon: 'fa-file-powerpoint', color: '#ea580c' }
  if (ext === 'zip' || ext === 'rar' || ext === '7z') return { icon: 'fa-file-zipper', color: '#ca8a04' }
  if (ext === 'mp3' || ext === 'wav' || ext === 'ogg' || ext === 'm4a') return { icon: 'fa-file-audio', color: '#ec4899' }
  return { icon: 'fa-file-lines', color: '#64748b' }
}

export function formatFullDateTime(iso) {
  if (!iso) return ''
  try {
    const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`)
    return d.toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour12: false,
    })
  } catch {
    return ''
  }
}

export function MessageAttachment({ msg, att, onPreview, onDownload, onShare }) {
  const [failedUrl, setFailedUrl] = useState('')
  if (!att || isSpecialCardAttachment(att)) return null

  const isImg = isImageAttachment(att)
  const isVid = isVideoAttachment(att)
  const inlineUrl = getInlineMediaUrl(att)
  const imgErr = Boolean(inlineUrl && failedUrl === inlineUrl)
  const isUploading = msg.status === 'sending' && msg._rawFile

  if (isImg && inlineUrl && !imgErr) {
    return (
      <div className="msg-image-wrap">
        <button
          type="button"
          className="msg-image msg-image-btn"
          onClick={() => onPreview?.(att)}
          title="Bấm để xem phóng to"
        >
          <img
            src={inlineUrl}
            alt={att.title || 'Ảnh'}
            loading="lazy"
            onError={() => setFailedUrl(inlineUrl)}
          />
        </button>
        {!isUploading ? (
          <div className="msg-media-overlay-actions">
            <button
              type="button"
              title="Chia sẻ ảnh"
              onClick={(e) => {
                e.stopPropagation()
                onShare?.(msg)
              }}
            >
              <i className="fa-solid fa-share" />
            </button>
            <button
              type="button"
              title="Lưu về máy"
              onClick={(e) => {
                e.stopPropagation()
                onDownload?.(att)
              }}
            >
              <i className="fa-solid fa-download" />
            </button>
          </div>
        ) : null}
      </div>
    )
  }

  if (isVid && inlineUrl) {
    return (
      <div className="msg-video-wrap">
        <div className="msg-video-box">
          <video
            className="msg-video"
            controls
            playsInline
            preload="metadata"
            src={inlineUrl}
          />
          {!isUploading ? (
            <button
              type="button"
              className="msg-video-zoom-btn"
              title="Phóng to video"
              onClick={() => onPreview?.(att)}
            >
              <i className="fa-solid fa-expand" />
            </button>
          ) : null}
        </div>
        <div className="msg-video-foot">
          <div className="msg-video-meta" title={att.title || 'Video'}>
            <strong>{att.title || 'Video'}</strong>
            {att.file_size ? <span>{att.file_size}</span> : null}
          </div>
          {!isUploading ? (
            <div className="msg-video-actions">
              <button
                type="button"
                className="btn-att-mini"
                title="Phóng to"
                onClick={() => onPreview?.(att)}
              >
                <i className="fa-solid fa-expand" />
              </button>
              <button
                type="button"
                className="btn-att-mini primary"
                title="Lưu video về máy"
                onClick={() => onDownload?.(att)}
              >
                <i className="fa-solid fa-download" /> Tải về
              </button>
            </div>
          ) : null}
        </div>
      </div>
    )
  }

  if (!att.title && !att.doc_id) return null
  const meta = fileIconMeta(att)
  const ext = getFileExt(att.title, att.mime_type)
  const canPreview = ext === 'pdf' || ext === 'txt' || ext === 'csv' || isImg || isVid

  return (
    <div className="doc-card">
      <div className="doc-card-ico" style={{ color: meta.color }}>
        <i className={`fa-solid ${meta.icon}`} />
      </div>
      <div className="doc-card-info">
        <div className="doc-card-title" title={att.title || 'Tệp đính kèm'}>
          {att.title || 'Tệp đính kèm'}
        </div>
        <div className="doc-card-sub">
          {att.file_size || 'Tệp đính kèm'}
          {ext && ext !== 'file' ? ` · ${ext.toUpperCase()}` : ''}
        </div>
      </div>
      {!isUploading ? (
        <div className="doc-card-actions">
          {canPreview ? (
            <button
              type="button"
              className="btn-att-mini"
              title="Xem trước"
              onClick={() => onPreview?.(att)}
            >
              <i className="fa-solid fa-eye" />
            </button>
          ) : null}
          <button
            type="button"
            className="btn-att-mini primary"
            title="Lưu về máy"
            onClick={() => onDownload?.(att)}
          >
            <i className="fa-solid fa-download" /> Tải về
          </button>
        </div>
      ) : null}
    </div>
  )
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '😡']

export function MessageContextMenu({ state, meEmail, isGuestUser, onClose, onAction, onReact }) {
  const menuRef = useRef(null)
  const moreRef = useRef(null)
  const [subFlip, setSubFlip] = useState({ left: false, up: false })
  const [pos, setPos] = useState({ left: 0, top: 0 })

  const msg = state?.msg || null
  const [subState, setSubState] = useState({ key: '', open: false })
  const menuKey = state ? `${msg?.id}_${state.x}_${state.y}` : ''
  const submenuOpen = subState.key === menuKey && subState.open
  const setSubmenuOpen = (val) => {
    const nextOpen = typeof val === 'function' ? val(submenuOpen) : val
    setSubState({ key: menuKey, open: nextOpen })
  }

  useLayoutEffect(() => {
    if (!state || !menuRef.current) return
    const rect = menuRef.current.getBoundingClientRect()
    const w = rect.width || 228
    const h = rect.height || 440
    const left = Math.max(8, Math.min(state.x, window.innerWidth - w - 8))
    const top = Math.max(8, Math.min(state.y, window.innerHeight - h - 8))
    setPos({ left, top })
  }, [state])

  useEffect(() => {
    if (!state) return
    const onPointerDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose()
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    const onScroll = () => onClose()
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [state, onClose])

  if (!state || !msg) return null

  const isRecalled = Boolean(msg.is_recalled || msg.text === 'Tin nhắn đã được thu hồi')
  const myEmail = (meEmail || '').trim().toLowerCase()
  const senderEmail = (msg.sender_email || '').trim().toLowerCase()
  const isMine = Boolean(!isGuestUser && myEmail && senderEmail && myEmail === senderEmail)
  const canRecall = isMine && !isRecalled

  const att = msg.attachment
  const hasImg = !isRecalled && isImageAttachment(att)
  const hasDownloadable = !isRecalled && isDownloadableAttachment(att)
  const hasText = !isRecalled && Boolean((msg.text || '').trim())

  const updateSubFlip = () => {
    const el = moreRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setSubFlip({
      left: r.right + 206 > window.innerWidth - 8,
      up: r.top + 130 > window.innerHeight - 8,
    })
  }

  return (
    <div
      ref={menuRef}
      className="chat-context-menu"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!isRecalled ? (
        <>
          <button type="button" className="cmenu-item" onClick={() => onAction('reply', msg)}>
            <i className="fa-solid fa-quote-right" />
            <span>Trả lời</span>
          </button>
          <button type="button" className="cmenu-item" onClick={() => onAction('share', msg)}>
            <i className="fa-solid fa-share" />
            <span>Chia sẻ</span>
          </button>
          <div className="cmenu-divider" />
          {hasImg ? (
            <button type="button" className="cmenu-item" onClick={() => onAction('copy_image', msg)}>
              <i className="fa-regular fa-image" />
              <span>Copy hình ảnh</span>
            </button>
          ) : null}
          {hasText || (!hasImg && !hasDownloadable) ? (
            <button type="button" className="cmenu-item" onClick={() => onAction('copy_text', msg)}>
              <i className="fa-regular fa-copy" />
              <span>Copy tin nhắn</span>
            </button>
          ) : null}
          {!hasImg && hasDownloadable && !hasText ? (
            <button type="button" className="cmenu-item" onClick={() => onAction('copy_link', msg)}>
              <i className="fa-regular fa-copy" />
              <span>Copy liên kết file</span>
            </button>
          ) : null}
          {hasDownloadable ? (
            <button type="button" className="cmenu-item" onClick={() => onAction('download', msg)}>
              <i className="fa-solid fa-download" />
              <span>Lưu về máy</span>
            </button>
          ) : null}
          <div className="cmenu-divider" />
          <button
            type="button"
            className={`cmenu-item ${msg.is_pinned ? 'is-active-pin' : ''}`}
            onClick={() => onAction('pin', msg)}
          >
            <i className="fa-solid fa-thumbtack" />
            <span>{msg.is_pinned ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn'}</span>
          </button>
          <button
            type="button"
            className={`cmenu-item ${msg.is_starred ? 'is-active-star' : ''}`}
            onClick={() => onAction('star', msg)}
          >
            <i className={msg.is_starred ? 'fa-solid fa-star' : 'fa-regular fa-star'} />
            <span>{msg.is_starred ? 'Bỏ đánh dấu tin nhắn' : 'Đánh dấu tin nhắn'}</span>
          </button>
          <button type="button" className="cmenu-item" onClick={() => onAction('select_multiple', msg)}>
            <i className="fa-solid fa-list-check" />
            <span>Chọn nhiều tin nhắn</span>
          </button>
        </>
      ) : null}

      <button type="button" className="cmenu-item" onClick={() => onAction('detail', msg)}>
        <i className="fa-solid fa-circle-info" />
        <span>Xem chi tiết</span>
      </button>

      <div
        ref={moreRef}
        className={`cmenu-item cmenu-has-submenu ${submenuOpen ? 'submenu-open' : ''}`}
        onMouseEnter={() => {
          updateSubFlip()
          setSubmenuOpen(true)
        }}
        onMouseLeave={() => setSubmenuOpen(false)}
        onClick={(e) => {
          e.stopPropagation()
          updateSubFlip()
          setSubmenuOpen((v) => !v)
        }}
      >
        <div className="cmenu-item-left">
          <i className="fa-solid fa-sliders" />
          <span>Tuỳ chọn khác</span>
        </div>
        <i className="fa-solid fa-chevron-right cmenu-submenu-arrow" />
        <div className={`cmenu-submenu ${subFlip.left ? 'flip-left' : ''} ${subFlip.up ? 'flip-up' : ''}`}>
          <button
            type="button"
            className="cmenu-subitem"
            onClick={(e) => {
              e.stopPropagation()
              onAction('view_starred', msg)
            }}
          >
            <i className="fa-solid fa-bookmark" />
            <span>Xem tin đã đánh dấu</span>
          </button>
          <button
            type="button"
            className="cmenu-subitem"
            onClick={(e) => {
              e.stopPropagation()
              onAction('copy_id', msg)
            }}
          >
            <i className="fa-solid fa-hashtag" />
            <span>Sao chép ID tin nhắn</span>
          </button>
        </div>
      </div>

      <div className="cmenu-divider" />
      {canRecall ? (
        <button type="button" className="cmenu-item text-danger" onClick={() => onAction('recall', msg)}>
          <i className="fa-solid fa-rotate-left" />
          <span>Thu hồi</span>
        </button>
      ) : null}
      <button type="button" className="cmenu-item text-danger" onClick={() => onAction('delete_for_me', msg)}>
        <i className="fa-regular fa-trash-can" />
        <span>Xóa chỉ ở phía tôi</span>
      </button>

      {!isRecalled ? (
        <>
          <div className="cmenu-divider" />
          <div className="cmenu-reactions-strip" title="Thả biểu cảm nhanh">
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="reaction-item"
                onClick={() => onReact(msg, emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}

export function MediaPreviewModal({ att, mediaItems = [], onSelectAtt, onClose, onDownload, toast }) {
  const itemKey = att ? `${att.doc_id || ''}_${att.local_preview_url || ''}_${att.title || ''}` : ''
  const [view, setView] = useState({ key: '', zoom: 1, rotate: 0, x: 0, y: 0 })
  const dragRef = useRef(null)

  const zoom = view.key === itemKey ? view.zoom : 1
  const rotate = view.key === itemKey ? view.rotate : 0
  const pan = view.key === itemKey ? { x: view.x, y: view.y } : { x: 0, y: 0 }

  const updateView = (updater) => {
    setView((prev) => {
      const base = prev.key === itemKey ? prev : { key: itemKey, zoom: 1, rotate: 0, x: 0, y: 0 }
      const next = typeof updater === 'function' ? updater(base) : { ...base, ...updater }
      return { ...next, key: itemKey }
    })
  }

  const gallery = useMemo(() => (Array.isArray(mediaItems) ? mediaItems : []), [mediaItems])
  const currentIdx = useMemo(() => {
    if (!att || !gallery.length) return -1
    return gallery.findIndex(
      (x) =>
        x === att ||
        (att.doc_id && x.doc_id && x.doc_id === att.doc_id) ||
        (att.local_preview_url && x.local_preview_url === att.local_preview_url),
    )
  }, [att, gallery])

  const hasPrev = currentIdx > 0
  const hasNext = currentIdx >= 0 && currentIdx < gallery.length - 1

  useEffect(() => {
    if (!att) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.()
      else if (e.key === 'ArrowLeft' && hasPrev) onSelectAtt?.(gallery[currentIdx - 1])
      else if (e.key === 'ArrowRight' && hasNext) onSelectAtt?.(gallery[currentIdx + 1])
      else if (e.key === '+' || e.key === '=') {
        updateView((v) => ({ ...v, zoom: Math.min(4, +(v.zoom + 0.25).toFixed(2)) }))
      } else if (e.key === '-') {
        updateView((v) => {
          const nz = Math.max(0.5, +(v.zoom - 0.25).toFixed(2))
          return { ...v, zoom: nz, x: nz <= 1 ? 0 : v.x, y: nz <= 1 ? 0 : v.y }
        })
      } else if (e.key === '0') {
        updateView({ zoom: 1, rotate: 0, x: 0, y: 0 })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  if (!att) return null
  const isImg = isImageAttachment(att)
  const isVid = isVideoAttachment(att)
  const url = getInlineMediaUrl(att)
  const ext = getFileExt(att.title, att.mime_type)
  const meta = fileIconMeta(att)

  const handleWheel = (e) => {
    if (!isImg) return
    e.preventDefault()
    const delta = e.deltaY < 0 ? 0.2 : -0.2
    updateView((v) => {
      const nz = Math.max(0.5, Math.min(4, +(v.zoom + delta).toFixed(2)))
      return { ...v, zoom: nz, x: nz <= 1 ? 0 : v.x, y: nz <= 1 ? 0 : v.y }
    })
  }

  const handlePointerDown = (e) => {
    if (!isImg || zoom <= 1) return
    dragRef.current = { startX: e.clientX - pan.x, startY: e.clientY - pan.y }
  }
  const handlePointerMove = (e) => {
    if (!dragRef.current) return
    updateView((v) => ({ ...v, x: e.clientX - dragRef.current.startX, y: e.clientY - dragRef.current.startY }))
  }
  const handlePointerUp = () => {
    dragRef.current = null
  }

  return (
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div className="lightbox-topbar">
        <div className="lightbox-title">
          <i className={`fa-solid ${meta.icon}`} style={{ color: meta.color }} />
          <span>{att.title || 'Xem trước tệp'}</span>
          {att.file_size ? <em>{att.file_size}</em> : null}
          {gallery.length > 1 && currentIdx >= 0 ? (
            <em>
              {currentIdx + 1} / {gallery.length}
            </em>
          ) : null}
        </div>
        <div className="lightbox-actions">
          {isImg ? (
            <>
              <button
                type="button"
                className="lb-btn"
                title="Thu nhỏ (-)"
                onClick={() =>
                  updateView((v) => {
                    const nz = Math.max(0.5, +(v.zoom - 0.25).toFixed(2))
                    return { ...v, zoom: nz, x: nz <= 1 ? 0 : v.x, y: nz <= 1 ? 0 : v.y }
                  })
                }
              >
                <i className="fa-solid fa-magnifying-glass-minus" />
              </button>
              <button
                type="button"
                className="lb-btn lb-zoom-pct"
                title="Đặt lại 100% (0)"
                onClick={() => updateView({ zoom: 1, rotate: 0, x: 0, y: 0 })}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                className="lb-btn"
                title="Phóng to (+)"
                onClick={() => updateView((v) => ({ ...v, zoom: Math.min(4, +(v.zoom + 0.25).toFixed(2)) }))}
              >
                <i className="fa-solid fa-magnifying-glass-plus" />
              </button>
              <button
                type="button"
                className="lb-btn"
                title="Xoay 90°"
                onClick={() => updateView((v) => ({ ...v, rotate: (v.rotate + 90) % 360 }))}
              >
                <i className="fa-solid fa-rotate-right" />
              </button>
              <button
                type="button"
                className="lb-btn"
                title="Copy hình ảnh"
                onClick={() => copyImageToClipboard(att, toast)}
              >
                <i className="fa-regular fa-copy" />
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="lb-btn primary"
            title="Lưu về máy"
            onClick={() => onDownload?.(att)}
          >
            <i className="fa-solid fa-download" /> <span>Tải về</span>
          </button>
          <button type="button" className="lb-btn" title="Đóng (Esc)" onClick={onClose}>
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
      </div>

      <div
        className="lightbox-stage"
        onWheel={handleWheel}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.()
        }}
      >
        {hasPrev ? (
          <button
            type="button"
            className="lb-nav prev"
            title="Ảnh/video trước (←)"
            onClick={(e) => {
              e.stopPropagation()
              onSelectAtt?.(gallery[currentIdx - 1])
            }}
          >
            <i className="fa-solid fa-chevron-left" />
          </button>
        ) : null}

        {isImg && url ? (
          <img
            src={url}
            alt={att.title || 'Ảnh'}
            className={`lightbox-img ${zoom > 1 ? 'zoomed' : ''}`}
            draggable={false}
            onPointerDown={handlePointerDown}
            onDoubleClick={() =>
              updateView((v) =>
                v.zoom > 1 ? { ...v, zoom: 1, x: 0, y: 0 } : { ...v, zoom: 2, x: 0, y: 0 },
              )
            }
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotate}deg)`,
            }}
          />
        ) : isVid && url ? (
          <video key={url} src={url} controls autoPlay playsInline className="lightbox-video" />
        ) : ext === 'pdf' && url ? (
          <iframe src={url} title={att.title || 'PDF'} className="lightbox-frame" />
        ) : (
          <div className="lightbox-fallback">
            <i className={`fa-solid ${meta.icon}`} style={{ fontSize: 56, color: meta.color }} />
            <strong>{att.title || 'Tài liệu'}</strong>
            <span>{att.file_size || ''}</span>
          </div>
        )}

        {hasNext ? (
          <button
            type="button"
            className="lb-nav next"
            title="Ảnh/video tiếp theo (→)"
            onClick={(e) => {
              e.stopPropagation()
              onSelectAtt?.(gallery[currentIdx + 1])
            }}
          >
            <i className="fa-solid fa-chevron-right" />
          </button>
        ) : null}
      </div>

      {gallery.length > 1 ? (
        <div className="lightbox-thumbs">
          {gallery.map((item, idx) => {
            const itemUrl = getInlineMediaUrl(item)
            const active = idx === currentIdx
            const itemIsVid = isVideoAttachment(item)
            return (
              <button
                key={`${item.doc_id || item.title || 'm'}_${idx}`}
                type="button"
                className={`lb-thumb ${active ? 'active' : ''}`}
                title={item.title || ''}
                onClick={() => onSelectAtt?.(item)}
              >
                {itemIsVid ? (
                  <>
                    <video src={itemUrl} muted preload="metadata" />
                    <span className="lb-thumb-play">
                      <i className="fa-solid fa-play" />
                    </span>
                  </>
                ) : (
                  <img src={itemUrl} alt={item.title || ''} loading="lazy" />
                )}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export function ChatMediaDrawer({ open, room, messages, onClose, onPreview, onDownload, onOpenSaved }) {
  const [showAllMedia, setShowAllMedia] = useState(false)
  const [showAllFiles, setShowAllFiles] = useState(false)

  const { mediaList, fileList, linkList } = useMemo(() => {
    const valid = (messages || []).filter((m) => !m.is_recalled && m.text !== 'Tin nhắn đã được thu hồi')
    const media = []
    const files = []
    const links = []
    const seenLinks = new Set()
    const urlRe = /https?:\/\/[^\s<>"]+/g

    for (let i = valid.length - 1; i >= 0; i -= 1) {
      const m = valid[i]
      const att = m.attachment
      if (att && !isSpecialCardAttachment(att)) {
        if (isImageAttachment(att) || isVideoAttachment(att)) {
          if (getInlineMediaUrl(att)) media.push(att)
        } else if (att.title || att.doc_id) {
          files.push(att)
        }
      }
      if (m.text) {
        const matches = String(m.text).match(urlRe) || []
        matches.forEach((u) => {
          if (!seenLinks.has(u)) {
            seenLinks.add(u)
            links.push({ url: u, sender: m.sender_name || '', time: m.created_at })
          }
        })
      }
    }
    return { mediaList: media, fileList: files, linkList: links }
  }, [messages])

  if (!open || !room) return null

  const visibleMedia = showAllMedia ? mediaList : mediaList.slice(0, 8)
  const visibleFiles = showAllFiles ? fileList : fileList.slice(0, 5)

  return (
    <aside className="chat-info-drawer">
      <div className="drawer-head">
        <strong>Thông tin hội thoại</strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
          <i className="fa-solid fa-xmark" />
        </button>
      </div>

      <div className="drawer-scroll">
        <div className="drawer-room-card">
          <div className="room-avatar" style={{ width: 52, height: 52, fontSize: 18 }}>
            {room.type === 'direct' && room.avatar ? (
              <img src={room.avatar} alt="" />
            ) : (
              <i className="fa-solid fa-users" />
            )}
          </div>
          <strong>{room.name}</strong>
          <span>
            {room.type === 'direct'
              ? 'Trò chuyện cá nhân'
              : `${room.members_count || room.members?.length || 0} thành viên`}
          </span>
          <div className="drawer-quick-links">
            <button type="button" className="btn-att-mini" onClick={() => onOpenSaved?.('pinned')}>
              <i className="fa-solid fa-thumbtack" /> Tin ghim
            </button>
            <button type="button" className="btn-att-mini" onClick={() => onOpenSaved?.('starred')}>
              <i className="fa-solid fa-star" /> Đã đánh dấu
            </button>
          </div>
        </div>

        <section className="drawer-sec">
          <div className="drawer-sec-head">
            <strong>Ảnh / Video ({mediaList.length})</strong>
            {mediaList.length > 8 ? (
              <button type="button" onClick={() => setShowAllMedia((v) => !v)}>
                {showAllMedia ? 'Thu gọn' : 'Xem tất cả'}
              </button>
            ) : null}
          </div>
          {mediaList.length === 0 ? (
            <div className="drawer-empty">Chưa có ảnh hoặc video nào.</div>
          ) : (
            <div className="drawer-media-grid">
              {visibleMedia.map((att, idx) => {
                const url = getInlineMediaUrl(att)
                const isVid = isVideoAttachment(att)
                return (
                  <button
                    key={`${att.doc_id || att.title || 'm'}_${idx}`}
                    type="button"
                    className="drawer-media-thumb"
                    title={att.title || (isVid ? 'Video' : 'Ảnh')}
                    onClick={() => onPreview?.(att)}
                  >
                    {isVid ? (
                      <>
                        <video src={url} muted preload="metadata" />
                        <span className="drawer-vid-badge">
                          <i className="fa-solid fa-play" />
                        </span>
                      </>
                    ) : (
                      <img src={url} alt={att.title || ''} loading="lazy" />
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="drawer-sec">
          <div className="drawer-sec-head">
            <strong>File ({fileList.length})</strong>
            {fileList.length > 5 ? (
              <button type="button" onClick={() => setShowAllFiles((v) => !v)}>
                {showAllFiles ? 'Thu gọn' : 'Xem tất cả'}
              </button>
            ) : null}
          </div>
          {fileList.length === 0 ? (
            <div className="drawer-empty">Chưa có tệp tài liệu nào.</div>
          ) : (
            <div className="drawer-list">
              {visibleFiles.map((att, idx) => {
                const meta = fileIconMeta(att)
                return (
                  <div key={`${att.doc_id || att.title || 'f'}_${idx}`} className="drawer-file-row">
                    <div className="drawer-file-ico" style={{ color: meta.color }}>
                      <i className={`fa-solid ${meta.icon}`} />
                    </div>
                    <div className="drawer-file-meta">
                      <strong title={att.title}>{att.title}</strong>
                      <span>{att.file_size || 'Tệp'}</span>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Lưu về máy"
                      onClick={() => onDownload?.(att)}
                    >
                      <i className="fa-solid fa-download" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="drawer-sec">
          <div className="drawer-sec-head">
            <strong>Link ({linkList.length})</strong>
          </div>
          {linkList.length === 0 ? (
            <div className="drawer-empty">Chưa có liên kết nào.</div>
          ) : (
            <div className="drawer-list">
              {linkList.slice(0, 12).map((lk, idx) => (
                <a
                  key={`${lk.url}_${idx}`}
                  href={lk.url}
                  target="_blank"
                  rel="noreferrer"
                  className="drawer-link-row"
                >
                  <i className="fa-solid fa-link" />
                  <span>{lk.url}</span>
                </a>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  )
}

export function MessageDetailModal({ msg, roomName, onClose, onTogglePin, onToggleStar }) {
  if (!msg) return null
  const isRecalled = Boolean(msg.is_recalled || msg.text === 'Tin nhắn đã được thu hồi')
  const att = msg.attachment
  let kindLabel = 'Văn bản'
  if (att) {
    if (isImageAttachment(att)) kindLabel = 'Hình ảnh'
    else if (isVideoAttachment(att)) kindLabel = 'Video'
    else kindLabel = `Tệp (${att.file_type || 'Tài liệu'})`
  }
  const contentText = isRecalled
    ? 'Tin nhắn đã được thu hồi'
    : msg.text || (att ? `[${kindLabel}] ${att.title || ''}` : '(Trống)')

  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>Chi tiết tin nhắn</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className="modal-body">
          <div className="detail-sender">
            <img
              src={msg.sender_avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${msg.sender_email || 'u'}`}
              alt=""
            />
            <div>
              <strong>{msg.sender_name || 'Thành viên'}</strong>
              <div className="muted">{msg.sender_email}</div>
            </div>
          </div>
          <div className="detail-grid">
            <span>Hội thoại</span>
            <strong>{roomName || msg.room_id}</strong>
            <span>Thời gian gửi</span>
            <strong>{formatFullDateTime(msg.created_at)}</strong>
            <span>Loại tin nhắn</span>
            <strong>{kindLabel}</strong>
            <span>Trạng thái</span>
            <strong>
              {[msg.is_pinned ? 'Đã ghim' : '', msg.is_starred ? 'Đã đánh dấu' : ''].filter(Boolean).join(' · ') || 'Bình thường'}
            </strong>
            {msg.is_pinned && msg.pinned_by_name ? (
              <>
                <span>Người ghim</span>
                <strong>{msg.pinned_by_name}</strong>
              </>
            ) : null}
            <span>Biểu cảm</span>
            <strong>{(msg.reactions || []).length ? `${msg.reactions.length} lượt` : 'Chưa có'}</strong>
            <span>Mã tin nhắn</span>
            <code style={{ fontSize: 12, wordBreak: 'break-all' }}>{msg.id}</code>
          </div>
          <div className="detail-content">{contentText}</div>
          {!isRecalled ? (
            <div className="detail-actions">
              <button type="button" className="btn-ghost-sm" onClick={() => onTogglePin(msg)}>
                <i className="fa-solid fa-thumbtack" /> {msg.is_pinned ? 'Bỏ ghim' : 'Ghim tin nhắn'}
              </button>
              <button type="button" className="btn-ghost-sm" onClick={() => onToggleStar(msg)}>
                <i className={msg.is_starred ? 'fa-solid fa-star' : 'fa-regular fa-star'} />{' '}
                {msg.is_starred ? 'Bỏ đánh dấu' : 'Đánh dấu'}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export function ShareMessageModal({ open, msgs, rooms, user, onClose, toast, onDone }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedIds, setSelectedIds] = useState([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setQuery('')
      setFilter('all')
      setSelectedIds([])
      setNote('')
      setBusy(false)
    }
  }, [open])

  const filteredRooms = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (rooms || []).filter((r) => {
      if (filter === 'groups' && r.type === 'direct') return false
      if (filter === 'friends' && r.type !== 'direct') return false
      if (!q) return true
      return (r.name || '').toLowerCase().includes(q)
    })
  }, [rooms, filter, query])

  if (!open || !msgs?.length) return null

  const toggleTarget = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  async function submitShare() {
    if (!selectedIds.length || busy) return
    setBusy(true)
    try {
      for (const roomId of selectedIds) {
        if (note.trim()) {
          await api(`/api/rooms/${encodeURIComponent(roomId)}/messages`, 'POST', {
            sender_email: user.email,
            sender_name: user.name,
            sender_avatar: user.avatar,
            text: note.trim(),
          })
        }
        for (const m of msgs) {
          let cleanAtt = null
          if (m.attachment) {
            cleanAtt = { ...m.attachment }
            delete cleanAtt._rawFile
            delete cleanAtt.local_preview_url
          }
          await api(`/api/rooms/${encodeURIComponent(roomId)}/messages`, 'POST', {
            sender_email: user.email,
            sender_name: user.name,
            sender_avatar: user.avatar,
            text: m.text || '',
            attachment: cleanAtt,
          })
        }
      }
      toast?.(`Đã chia sẻ đến ${selectedIds.length} hội thoại`, 'success')
      onDone?.()
      onClose()
    } catch (err) {
      toast?.(err.message || 'Chia sẻ thất bại', 'error')
    } finally {
      setBusy(false)
    }
  }

  const first = msgs[0]
  const previewLabel =
    msgs.length > 1
      ? `Đang chia sẻ ${msgs.length} tin nhắn đã chọn`
      : first.attachment
        ? `[${isImageAttachment(first.attachment) ? 'Hình ảnh' : isVideoAttachment(first.attachment) ? 'Video' : 'Tệp'}] ${first.attachment.title || ''} ${first.text || ''}`.trim()
        : first.text || '(Tin nhắn)'

  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>Chia sẻ tin nhắn</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className="modal-body">
          <div className="share-snippet">{previewLabel}</div>
          <div className="search-box" style={{ marginBottom: 8 }}>
            <i className="fa-solid fa-magnifying-glass" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm nhóm hoặc bạn bè…" />
          </div>
          <div className="filter-tabs" style={{ padding: '0 0 8px' }}>
            {[
              ['all', 'Tất cả'],
              ['groups', 'Nhóm'],
              ['friends', 'Bạn bè'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip ${filter === id ? 'active' : ''}`}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="share-list">
            {filteredRooms.length === 0 ? (
              <div className="muted pad">Không tìm thấy hội thoại phù hợp.</div>
            ) : (
              filteredRooms.map((r) => {
                const checked = selectedIds.includes(r.id)
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`share-row ${checked ? 'checked' : ''}`}
                    onClick={() => toggleTarget(r.id)}
                  >
                    <input type="checkbox" readOnly checked={checked} />
                    <span className="share-row-name">{r.name}</span>
                  </button>
                )
              })
            )}
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nhập lời nhắn kèm theo (không bắt buộc)…"
            />
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={!selectedIds.length || busy}
            onClick={submitShare}
          >
            {busy ? 'Đang chia sẻ…' : `Chia sẻ (${selectedIds.length})`}
          </button>
        </div>
      </div>
    </div>
  )
}

export function SavedMessagesModal({ open, initialTab = 'starred', messages, roomName, onClose, onJump, onDetail, onTogglePin, onToggleStar }) {
  const [tab, setTab] = useState(initialTab)
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (open) {
      setTab(initialTab === 'pinned' ? 'pinned' : 'starred')
      setSearch('')
    }
  }, [open, initialTab])

  if (!open) return null

  const valid = (messages || []).filter((m) => !m.is_recalled && m.text !== 'Tin nhắn đã được thu hồi')
  const starred = valid.filter((m) => m.is_starred)
  const pinned = valid.filter((m) => m.is_pinned)
  const source = tab === 'pinned' ? pinned : starred
  const q = search.trim().toLowerCase()
  const filtered = source
    .filter((m) => {
      if (!q) return true
      return (
        (m.text || '').toLowerCase().includes(q) ||
        (m.sender_name || '').toLowerCase().includes(q) ||
        (m.attachment?.title || '').toLowerCase().includes(q)
      )
    })
    .slice()
    .reverse()

  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>Tin nhắn đã lưu {roomName ? `· ${roomName}` : ''}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className="modal-body">
          <div className="filter-tabs" style={{ padding: '0 0 8px' }}>
            <button
              type="button"
              className={`chip ${tab === 'starred' ? 'active' : ''}`}
              onClick={() => setTab('starred')}
            >
              Đã đánh dấu ({starred.length})
            </button>
            <button
              type="button"
              className={`chip ${tab === 'pinned' ? 'active' : ''}`}
              onClick={() => setTab('pinned')}
            >
              Đã ghim ({pinned.length})
            </button>
          </div>
          <div className="search-box" style={{ marginBottom: 8 }}>
            <i className="fa-solid fa-magnifying-glass" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm trong tin nhắn đã lưu…" />
          </div>
          <div className="saved-list">
            {filtered.length === 0 ? (
              <div className="muted pad" style={{ textAlign: 'center' }}>
                {tab === 'pinned' ? 'Chưa có tin nhắn nào được ghim.' : 'Chưa có tin nhắn nào được đánh dấu.'}
              </div>
            ) : (
              filtered.map((m) => {
                const preview =
                  m.text ||
                  (m.attachment
                    ? `[${isImageAttachment(m.attachment) ? 'Hình ảnh' : isVideoAttachment(m.attachment) ? 'Video' : 'Tệp'}] ${m.attachment.title || ''}`
                    : '')
                return (
                  <div
                    key={m.id}
                    className="saved-item"
                    onClick={() => {
                      onClose()
                      onJump?.(m.id)
                    }}
                  >
                    <div className="saved-item-main">
                      <div className="saved-item-meta">
                        <strong>{m.sender_name || 'Thành viên'}</strong>
                        <span>{formatTime(m.created_at)}</span>
                      </div>
                      <div className="saved-item-text">{preview}</div>
                    </div>
                    <div className="saved-item-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Chi tiết"
                        onClick={() => {
                          onClose()
                          onDetail?.(m)
                        }}
                      >
                        <i className="fa-solid fa-circle-info" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title={tab === 'pinned' ? 'Bỏ ghim' : 'Bỏ đánh dấu'}
                        onClick={() => (tab === 'pinned' ? onTogglePin?.(m) : onToggleStar?.(m))}
                      >
                        <i className="fa-solid fa-xmark" />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
