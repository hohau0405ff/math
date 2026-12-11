import { useEffect, useMemo, useRef, useState } from 'react'
import { api, formatTime, uploadFile } from './api'
import {
  MessageAttachment,
  fileIconMeta,
  inferPickedFileMeta,
  stabilizePickedFile,
} from './chatExtras'

export const FORUM_SUBJECTS = [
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

function formatPostTime(iso) {
  if (!iso) return 'Vừa xong'
  try {
    const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`)
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000)
    if (diffSec < 45) return 'Vừa xong'
    const min = Math.floor(diffSec / 60)
    if (min < 60) return `${min} phút trước`
    const hour = Math.floor(min / 60)
    if (hour < 24) return `${hour} giờ trước`
    const day = Math.floor(hour / 24)
    if (day < 7) return `${day} ngày trước`
    return `${formatTime(iso)} · ${d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
  } catch {
    return ''
  }
}

function renderPostText(raw) {
  const text = String(raw || '')
  if (!text) return null
  const re = /(https?:\/\/[^\s<]+|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g
  const parts = []
  let last = 0
  let m
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith('http://') || tok.startsWith('https://')) {
      parts.push(
        <a key={k++} href={tok} target="_blank" rel="noreferrer" className="post-link">
          {tok}
        </a>,
      )
    } else if (tok.startsWith('**')) {
      parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>)
    } else if (tok.startsWith('*')) {
      parts.push(<em key={k++}>{tok.slice(1, -1)}</em>)
    } else {
      parts.push(<code key={k++}>{tok.slice(1, -1)}</code>)
    }
    last = m.index + tok.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts.map((p, i) => (typeof p === 'string' ? <span key={`t${i}`}>{p}</span> : p))
}

function SharePostRoomModal({ post, rooms, user, onClose, onShared, toast }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [busyId, setBusyId] = useState('')

  useEffect(() => {
    if (post) {
      setQuery('')
      setFilter('all')
      setBusyId('')
    }
  }, [post])

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (rooms || []).filter((r) => {
      if (filter === 'groups' && r.type === 'direct') return false
      if (filter === 'friends' && r.type !== 'direct') return false
      if (!q) return true
      return (r.name || '').toLowerCase().includes(q)
    })
  }, [rooms, filter, query])

  if (!post) return null

  async function sendToRoom(room) {
    if (busyId) return
    setBusyId(room.id)
    try {
      const res = await api(`/api/posts/${encodeURIComponent(post.id)}/share`, 'POST', {
        user_email: user.email,
        target_room_id: room.id,
      })
      onShared?.(post.id, res.shares_count)
      toast?.(`Đã chia sẻ bài viết vào "${room.name}"`, 'success')
      onClose()
    } catch (err) {
      toast?.(err.message || 'Chia sẻ vào nhóm thất bại', 'error')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>Gửi bài viết vào nhóm chat</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className="modal-body">
          <div className="share-snippet">
            <strong>[{post.subject || 'Chuyên đề chung'}]</strong> {post.content || post.attachment?.title || ''}
          </div>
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
            {list.length === 0 ? (
              <div className="muted pad">Không tìm thấy hội thoại phù hợp.</div>
            ) : (
              list.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="share-row"
                  disabled={Boolean(busyId)}
                  onClick={() => sendToRoom(r)}
                >
                  <i className={`fa-solid ${r.type === 'direct' ? 'fa-user' : 'fa-users'}`} style={{ color: 'var(--sky)' }} />
                  <span className="share-row-name" style={{ flex: 1 }}>{r.name}</span>
                  <span style={{ fontSize: 12, color: 'var(--sky)', fontWeight: 600 }}>
                    {busyId === r.id ? 'Đang gửi…' : 'Gửi'}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function ForumView({
  posts,
  setPosts,
  subject,
  setSubject,
  search,
  setSearch,
  user,
  isGuestUser,
  rooms,
  requireAuth,
  onOpenAuth,
  onOpenModalCompose,
  onOpenForumChat,
  onPreviewAttachment,
  onDownloadAttachment,
  onRefreshRooms,
  toast,
}) {
  const [composeText, setComposeText] = useState('')
  const [composeSubject, setComposeSubject] = useState('Chuyên đề chung')
  const [pickedFile, setPickedFile] = useState(null)
  const [posting, setPosting] = useState(false)
  const [uploadPct, setUploadPct] = useState(0)
  const [openComments, setOpenComments] = useState(() => new Set())
  const [commentDrafts, setCommentDrafts] = useState({})
  const [commentBusy, setCommentBusy] = useState({})
  const [editingId, setEditingId] = useState('')
  const [editContent, setEditContent] = useState('')
  const [editSubject, setEditSubject] = useState('Chuyên đề chung')
  const [editBusy, setEditBusy] = useState(false)
  const [sharePost, setSharePost] = useState(null)
  const fileInputRef = useRef(null)

  const meEmail = (user?.email || '').trim().toLowerCase()
  const meId = (user?.id || '').trim()

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (posts || []).filter((p) => {
      if (subject === '__mine__') {
        const aEmail = (p.author_email || '').trim().toLowerCase()
        const aId = (p.author_id || p.authorId || '').trim()
        const mine = !isGuestUser && ((meId && aId === meId) || (meEmail && aEmail === meEmail))
        if (!mine) return false
      } else if (subject && subject !== 'all') {
        if ((p.subject || 'Chuyên đề chung') !== subject) return false
      }
      if (!q) return true
      return (
        (p.content || p.text || '').toLowerCase().includes(q) ||
        (p.author_name || '').toLowerCase().includes(q) ||
        (p.subject || '').toLowerCase().includes(q) ||
        (p.attachment?.title || '').toLowerCase().includes(q)
      )
    })
  }, [posts, subject, search, isGuestUser, meId, meEmail])

  const pickedMeta = useMemo(() => (pickedFile ? inferPickedFileMeta(pickedFile) : null), [pickedFile])

  async function handleFilePick(e) {
    const input = e.target
    const raw = input.files?.[0]
    if (!raw) return
    try {
      const stable = await stabilizePickedFile(raw)
      setPickedFile(stable)
    } catch (err) {
      toast?.(err?.message || 'Không đọc được tệp đã chọn', 'error')
    } finally {
      try {
        input.value = ''
      } catch {
        /* ignore */
      }
    }
  }

  async function handleCreatePost(e) {
    e.preventDefault()
    if (!requireAuth()) return
    const text = composeText.trim()
    if (!text && !pickedFile) {
      toast?.('Vui lòng nhập nội dung hoặc đính kèm tệp', 'info')
      return
    }
    setPosting(true)
    setUploadPct(0)
    try {
      let attachment = null
      if (pickedFile) {
        const meta = inferPickedFileMeta(pickedFile)
        const up = await uploadFile(
          pickedFile,
          {
            title: meta.title,
            file_type: meta.file_type,
            mime_type: meta.mime_type,
            file_size: meta.file_size,
            subject: composeSubject,
            room_id: 'forum',
            uploader_email: user.email,
            uploader_name: user.name,
          },
          (pct) => setUploadPct(pct),
        )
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
        subject: composeSubject || 'Chuyên đề chung',
        content: text,
        attachment,
      }
      const res = await api('/api/posts', 'POST', body)
      const created = {
        id: res.id || res.post_id,
        author_id: res.author_id || user.id,
        author_email: (user.email || '').toLowerCase(),
        author_name: user.name,
        author_role_title: body.author_role_title,
        avatar: user.avatar,
        subject: body.subject,
        content: body.content,
        attachment: res.attachment || attachment,
        likes: [],
        comments: [],
        shares_count: 0,
        created_at: res.created_at || new Date().toISOString(),
      }
      setPosts((prev) => [created, ...prev.filter((x) => x.id !== created.id)])
      setComposeText('')
      setPickedFile(null)
      setUploadPct(0)
      toast?.('Đã đăng bài lên diễn đàn!', 'success')
    } catch (err) {
      toast?.(err.message || 'Đăng bài thất bại', 'error')
    } finally {
      setPosting(false)
    }
  }

  async function handleLike(post) {
    if (!requireAuth()) return
    const prevLikes = Array.isArray(post.likes) ? post.likes : []
    const already = prevLikes.some((e) => (e || '').toLowerCase() === meEmail)
    const optimisticLikes = already
      ? prevLikes.filter((e) => (e || '').toLowerCase() !== meEmail)
      : [...prevLikes, meEmail]

    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, likes: optimisticLikes } : p)))
    try {
      await api(`/api/posts/${encodeURIComponent(post.id)}/like`, 'POST', { user_email: user.email })
    } catch (err) {
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, likes: prevLikes } : p)))
      toast?.(err.message || 'Không thể thích bài viết', 'error')
    }
  }

  function toggleComments(postId) {
    setOpenComments((prev) => {
      const next = new Set(prev)
      if (next.has(postId)) next.delete(postId)
      else next.add(postId)
      return next
    })
  }

  async function handleSubmitComment(postId) {
    if (!requireAuth()) return
    const text = (commentDrafts[postId] || '').trim()
    if (!text || commentBusy[postId]) return
    setCommentBusy((prev) => ({ ...prev, [postId]: true }))
    try {
      const res = await api(`/api/posts/${encodeURIComponent(postId)}/comments`, 'POST', {
        author_email: user.email,
        author_name: user.name,
        avatar: user.avatar,
        content: text,
      })
      const newCmt = res.comment || {
        id: `cmt_${Date.now()}`,
        author_email: meEmail,
        author_name: user.name,
        avatar: user.avatar,
        content: text,
        created_at: new Date().toISOString(),
      }
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, comments: [...(p.comments || []), newCmt] } : p,
        ),
      )
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }))
      setOpenComments((prev) => new Set(prev).add(postId))
    } catch (err) {
      toast?.(err.message || 'Gửi bình luận thất bại', 'error')
    } finally {
      setCommentBusy((prev) => ({ ...prev, [postId]: false }))
    }
  }

  function startEdit(post) {
    setEditingId(post.id)
    setEditContent(post.content || post.text || '')
    setEditSubject(post.subject || 'Chuyên đề chung')
  }

  async function saveEdit(post) {
    const nextContent = editContent.trim()
    if (!nextContent && !post.attachment) {
      toast?.('Nội dung bài viết không được để trống', 'error')
      return
    }
    setEditBusy(true)
    try {
      const res = await api(`/api/posts/${encodeURIComponent(post.id)}`, 'PUT', {
        content: nextContent,
        subject: editSubject,
      })
      const updated = res.post || { ...post, content: nextContent, subject: editSubject }
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...updated } : p)))
      setEditingId('')
      toast?.('Đã cập nhật bài viết', 'success')
    } catch (err) {
      toast?.(err.message || 'Không thể chỉnh sửa bài viết', 'error')
    } finally {
      setEditBusy(false)
    }
  }

  async function handleDelete(post) {
    if (!requireAuth()) return
    if (!window.confirm('Bạn có chắc chắn muốn xóa bài viết này khỏi diễn đàn?')) return
    try {
      const qs = `user_id=${encodeURIComponent(meId)}&author_id=${encodeURIComponent(meId)}&user_email=${encodeURIComponent(meEmail)}`
      const res = await api(`/api/posts/${encodeURIComponent(post.id)}?${qs}`, 'DELETE')
      setPosts((prev) => prev.filter((p) => p.id !== post.id))
      toast?.(res.message || 'Đã xóa bài viết', 'success')
    } catch (err) {
      toast?.(err.message || 'Không thể xóa bài viết', 'error')
    }
  }

  function copyLink(postId) {
    const url = `${location.origin}/feed?postId=${encodeURIComponent(postId)}`
    navigator.clipboard?.writeText(url).then(
      () => toast?.('Đã sao chép liên kết bài viết', 'success'),
      () => toast?.('Không sao chép được liên kết', 'error'),
    )
  }

  return (
    <div className="page">
      <div className="page-head forum-page-head">
        <div className="page-head-row">
          <div>
            <h2>Diễn đàn học tập</h2>
            <p>Cộng đồng hỏi đáp bài tập, trao đổi chuyên đề và chia sẻ tài liệu</p>
          </div>
          <div className="forum-head-actions">
            <button type="button" className="btn-ghost" onClick={onOpenForumChat}>
              <i className="fa-solid fa-comments" /> <span>Chat diễn đàn</span>
            </button>
            <button
              type="button"
              className="btn-primary"
              style={{ width: 'auto', padding: '0 16px' }}
              onClick={() => (requireAuth() ? onOpenModalCompose?.() : null)}
            >
              <i className="fa-solid fa-pen" /> Viết bài
            </button>
          </div>
        </div>

        <div className="forum-toolbar">
          <div className="search-box">
            <i className="fa-solid fa-magnifying-glass" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm bài viết, câu hỏi, tài liệu, người đăng…"
            />
            {search ? (
              <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => setSearch('')}>
                <i className="fa-solid fa-xmark" />
              </button>
            ) : null}
          </div>
          <div className="forum-chips">
            <button
              type="button"
              className={`chip ${subject === 'all' ? 'active' : ''}`}
              onClick={() => setSubject('all')}
            >
              Tất cả
            </button>
            {!isGuestUser ? (
              <button
                type="button"
                className={`chip ${subject === '__mine__' ? 'active' : ''}`}
                onClick={() => setSubject('__mine__')}
              >
                Bài của tôi
              </button>
            ) : null}
            {FORUM_SUBJECTS.map((subj) => (
              <button
                key={subj}
                type="button"
                className={`chip ${subject === subj ? 'active' : ''}`}
                onClick={() => setSubject(subj)}
              >
                {subj}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="feed">
        <div className="feed-inner">
          {isGuestUser ? (
            <div className="forum-guest-bar">
              <div>
                <i className="fa-solid fa-circle-info" /> Bạn đang xem ở chế độ <strong>Khách</strong>. Đăng nhập để đăng bài, thích, bình luận và chia sẻ tài liệu.
              </div>
              <button type="button" className="btn-primary" style={{ width: 'auto', padding: '0 14px', height: 36 }} onClick={onOpenAuth}>
                Đăng nhập
              </button>
            </div>
          ) : (
            <form className="post-card forum-compose-card" onSubmit={handleCreatePost}>
              <div className="forum-compose-top">
                <img
                  src={user.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.email || 'u'}`}
                  alt=""
                />
                <textarea
                  rows={2}
                  value={composeText}
                  onChange={(e) => setComposeText(e.target.value)}
                  placeholder="Chia sẻ câu hỏi, bài tập, chuyên đề hoặc tài liệu học tập của bạn…"
                />
              </div>

              {pickedFile && pickedMeta ? (
                <div className="forum-picked-file">
                  <i className={`fa-solid ${fileIconMeta(pickedMeta).icon}`} style={{ color: fileIconMeta(pickedMeta).color }} />
                  <span>
                    {pickedMeta.title} <em>({pickedMeta.file_size})</em>
                  </span>
                  <button type="button" className="icon-btn" onClick={() => setPickedFile(null)} title="Gỡ tệp">
                    <i className="fa-solid fa-xmark" />
                  </button>
                </div>
              ) : null}

              {posting && pickedFile ? (
                <div className="forum-upload-bar">
                  <div className="forum-upload-fill" style={{ width: `${uploadPct}%` }} />
                </div>
              ) : null}

              <div className="forum-compose-foot">
                <div className="forum-compose-tools">
                  <button type="button" className="btn-ghost" onClick={() => fileInputRef.current?.click()}>
                    <i className="fa-solid fa-paperclip" /> Đính kèm ảnh / video / tệp
                  </button>
                  <input ref={fileInputRef} type="file" className="hidden-file" onChange={handleFilePick} />
                  <select
                    className="forum-subject-select"
                    value={composeSubject}
                    onChange={(e) => setComposeSubject(e.target.value)}
                  >
                    {FORUM_SUBJECTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ width: 'auto', padding: '0 18px', height: 38 }}
                  disabled={posting || (!composeText.trim() && !pickedFile)}
                >
                  <i className="fa-solid fa-paper-plane" /> {posting ? 'Đang đăng…' : 'Đăng bài'}
                </button>
              </div>
            </form>
          )}

          {filteredPosts.length === 0 ? (
            <div className="panel-empty" style={{ borderRadius: 16, minHeight: 220 }}>
              <div>
                <div className="hero-mark">
                  <i className="fa-solid fa-newspaper" />
                </div>
                <h2>Chưa có bài viết</h2>
                <p>Chưa có bài viết nào phù hợp với bộ lọc hiện tại. Hãy là người đầu tiên chia sẻ!</p>
              </div>
            </div>
          ) : null}

          {filteredPosts.map((p) => {
            const pEmail = (p.author_email || '').trim().toLowerCase()
            const pId = (p.author_id || p.authorId || '').trim()
            const isAuthor = Boolean(
              !isGuestUser &&
                (user?.is_system_admin ||
                  (meId && pId && meId === pId) ||
                  (meEmail && pEmail && meEmail === pEmail)),
            )
            const likes = Array.isArray(p.likes) ? p.likes : []
            const isLiked = Boolean(meEmail && likes.some((e) => (e || '').toLowerCase() === meEmail))
            const comments = Array.isArray(p.comments) ? p.comments : []
            const isCmtOpen = openComments.has(p.id)
            const isEditing = editingId === p.id

            return (
              <article className="post-card" id={`post-card-${p.id}`} key={p.id}>
                <div className="post-head">
                  <div className="post-author" style={{ marginBottom: 0 }}>
                    <img src={p.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.author_email || 'p'}`} alt="" />
                    <div>
                      <strong>{p.author_name || 'Thành viên'}</strong>
                      <span>
                        {p.author_role_title ? `${p.author_role_title} · ` : ''}
                        {formatPostTime(p.created_at)}
                      </span>
                    </div>
                  </div>
                  <div className="post-head-right">
                    <span className="post-subject-pill">{p.subject || 'Chuyên đề chung'}</span>
                    {isAuthor && !isEditing ? (
                      <>
                        <button type="button" className="icon-btn" title="Chỉnh sửa bài viết" onClick={() => startEdit(p)}>
                          <i className="fa-regular fa-pen-to-square" />
                        </button>
                        <button type="button" className="icon-btn danger-ico" title="Xóa bài viết" onClick={() => handleDelete(p)}>
                          <i className="fa-regular fa-trash-can" />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>

                {isEditing ? (
                  <div className="post-edit-box">
                    <select
                      className="forum-subject-select"
                      value={editSubject}
                      onChange={(e) => setEditSubject(e.target.value)}
                    >
                      {FORUM_SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={4}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                    />
                    <div className="post-edit-actions">
                      <button type="button" className="btn-ghost" onClick={() => setEditingId('')}>
                        Hủy
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ width: 'auto', padding: '0 16px', height: 36 }}
                        disabled={editBusy}
                        onClick={() => saveEdit(p)}
                      >
                        {editBusy ? 'Đang lưu…' : 'Lưu thay đổi'}
                      </button>
                    </div>
                  </div>
                ) : (p.content || p.text) ? (
                  <div className="post-body">{renderPostText(p.content || p.text)}</div>
                ) : null}

                {p.attachment ? (
                  <div className="post-att-wrap">
                    <MessageAttachment
                      msg={{ id: p.id, status: 'sent' }}
                      att={p.attachment}
                      onPreview={onPreviewAttachment}
                      onDownload={onDownloadAttachment}
                    />
                  </div>
                ) : null}

                <div className="post-actions-bar">
                  <button
                    type="button"
                    className={`post-act-btn ${isLiked ? 'liked' : ''}`}
                    onClick={() => handleLike(p)}
                  >
                    <i className={`fa-${isLiked ? 'solid' : 'regular'} fa-heart`} />
                    <span>Thích{likes.length ? ` (${likes.length})` : ''}</span>
                  </button>
                  <button
                    type="button"
                    className={`post-act-btn ${isCmtOpen ? 'active' : ''}`}
                    onClick={() => toggleComments(p.id)}
                  >
                    <i className="fa-regular fa-comment" />
                    <span>Bình luận{comments.length ? ` (${comments.length})` : ''}</span>
                  </button>
                  <button type="button" className="post-act-btn" onClick={() => copyLink(p.id)}>
                    <i className="fa-solid fa-link" />
                    <span>Sao chép link</span>
                  </button>
                  <button
                    type="button"
                    className="post-act-btn"
                    onClick={() => (requireAuth() ? setSharePost(p) : null)}
                  >
                    <i className="fa-solid fa-share" />
                    <span>Gửi nhóm{p.shares_count ? ` (${p.shares_count})` : ''}</span>
                  </button>
                </div>

                {isCmtOpen ? (
                  <div className="post-comments">
                    {comments.length === 0 ? (
                      <div className="muted" style={{ fontSize: 12.5, padding: '4px 0 8px' }}>
                        Chưa có bình luận nào. Hãy mở đầu thảo luận!
                      </div>
                    ) : (
                      <div className="post-comments-list">
                        {comments.map((c, idx) => (
                          <div className="post-cmt-item" key={c.id || `c_${idx}`}>
                            <img
                              src={c.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${c.author_email || 'c'}`}
                              alt=""
                            />
                            <div className="post-cmt-bubble">
                              <div className="post-cmt-meta">
                                <strong>{c.author_name || 'Thành viên'}</strong>
                                <span>{formatPostTime(c.created_at)}</span>
                              </div>
                              <div>{c.content}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="post-cmt-input-row">
                      <input
                        value={commentDrafts[p.id] || ''}
                        onChange={(e) => setCommentDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                        placeholder="Viết câu trả lời hoặc thảo luận…"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault()
                            handleSubmitComment(p.id)
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ width: 'auto', padding: '0 14px', height: 36 }}
                        disabled={Boolean(commentBusy[p.id]) || !(commentDrafts[p.id] || '').trim()}
                        onClick={() => handleSubmitComment(p.id)}
                      >
                        Gửi
                      </button>
                    </div>
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      </div>

      <SharePostRoomModal
        post={sharePost}
        rooms={rooms}
        user={user}
        toast={toast}
        onClose={() => setSharePost(null)}
        onShared={(postId, sharesCount) => {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId
                ? { ...p, shares_count: sharesCount ?? (p.shares_count || 0) + 1 }
                : p,
            ),
          )
          onRefreshRooms?.()
        }}
      />
    </div>
  )
}
