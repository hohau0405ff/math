import React, { useMemo, useState } from "react";
import {
  CloseIcon,
  LogoutIcon,
  NewChatIcon,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
  SidebarToggleIcon,
  TrashIcon,
} from "./Icons";

function groupChatsByDate(chats) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;

  const groups = {
    today: [],
    yesterday: [],
    week: [],
    older: [],
  };

  for (const chat of chats) {
    const t = chat.updatedAt || 0;
    if (t >= startOfToday) groups.today.push(chat);
    else if (t >= startOfToday - oneDay) groups.yesterday.push(chat);
    else if (t >= startOfToday - 7 * oneDay) groups.week.push(chat);
    else groups.older.push(chat);
  }

  return [
    { key: "today", label: "Hôm nay", items: groups.today },
    { key: "yesterday", label: "Hôm qua", items: groups.yesterday },
    { key: "week", label: "7 ngày trước", items: groups.week },
    { key: "older", label: "Cũ hơn", items: groups.older },
  ].filter((g) => g.items.length > 0);
}

export default function Sidebar({
  isOpen,
  isCollapsed,
  onCloseMobile,
  onToggleCollapse,
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onClearHistory,
  user,
  onOpenLogin,
  onLogout,
  onOpenUserSettings,
  onOpenAdmin,
}) {
  const [search, setSearch] = useState("");

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const filtered = q
      ? sorted.filter(
          (c) =>
            (c.title || "").toLowerCase().includes(q) ||
            (c.subject || "").toLowerCase().includes(q)
        )
      : sorted;
    return groupChatsByDate(filtered);
  }, [chats, search]);

  return (
    <>
      <div
        className={`sidebar-backdrop ${isOpen ? "open" : ""}`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <aside
        className={`gpt-sidebar ${isOpen ? "open" : ""} ${isCollapsed ? "collapsed" : ""}`}
        aria-label="Thanh điều hướng lịch sử"
      >
        <div className="sidebar-top-row">
          <button
            type="button"
            className="icon-btn desktop-only"
            onClick={onToggleCollapse}
            title="Thu gọn thanh bên"
          >
            <SidebarToggleIcon />
          </button>

          <button
            type="button"
            className="icon-btn mobile-only"
            onClick={onCloseMobile}
            title="Đóng menu"
          >
            <CloseIcon />
          </button>

          <button
            type="button"
            className="btn-new-chat-pill"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            title="Tạo bài tập mới"
          >
            <NewChatIcon />
            <span>Bài mới</span>
          </button>
        </div>

        <div className="sidebar-search-wrap">
          <span className="sidebar-search-icon">
            <SearchIcon />
          </span>
          <input
            type="text"
            className="sidebar-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm bài tập đã giải..."
          />
        </div>

        <div className="sidebar-history-scroll">
          {filteredGroups.length === 0 ? (
            <div className="sidebar-empty">
              {search ? "Không tìm thấy bài tập khớp từ khóa." : "Chưa có lịch sử giải bài."}
            </div>
          ) : (
            filteredGroups.map((group) => (
              <div key={group.key} className="history-group">
                <div className="history-group-label">{group.label}</div>
                {group.items.map((chat) => (
                  <div
                    key={chat.id}
                    className={`gpt-history-item ${chat.id === activeChatId ? "active" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      onSelectChat(chat.id);
                      onCloseMobile();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        onSelectChat(chat.id);
                        onCloseMobile();
                      }
                    }}
                  >
                    <div className="gpt-history-title">
                      {chat.isTemporary && <span title="Lưu tạm trên Redis RAM">⚡ </span>}
                      {chat.title || "Bài tập mới"}
                    </div>
                    <button
                      type="button"
                      className="gpt-history-del"
                      title="Xóa cuộc trò chuyện"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteChat(chat.id);
                      }}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>

        {chats.length > 0 && (
          <div className="sidebar-clear-row">
            <button type="button" className="text-btn muted" onClick={onClearHistory}>
              Xóa tất cả lịch sử
            </button>
          </div>
        )}

        <div className="sidebar-bottom">
          {user?.isAdmin && (
            <button
              type="button"
              className="sidebar-nav-btn admin-highlight"
              onClick={() => {
                onOpenAdmin();
                onCloseMobile();
              }}
            >
              <ShieldIcon />
              <span>Admin Quản lý API</span>
            </button>
          )}

          <button
            type="button"
            className="sidebar-nav-btn"
            onClick={() => {
              onOpenUserSettings();
              onCloseMobile();
            }}
          >
            <SettingsIcon />
            <span>Tùy chỉnh &amp; Prompt</span>
          </button>

          <div className="user-card">
            {user ? (
              <>
                <div className="user-avatar-wrap">
                  {user.avatar ? (
                    <img src={user.avatar} alt={user.name} className="user-avatar-img" />
                  ) : (
                    <div className="user-avatar-fallback">
                      {(user.name || "U").slice(0, 1).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="user-meta">
                  <div className="user-name">{user.name}</div>
                  <div className="user-sub">
                    {user.isAdmin ? "Admin" : user.subInfo || user.roleTitle || user.email}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn small"
                  onClick={onLogout}
                  title="Đăng xuất"
                >
                  <LogoutIcon />
                </button>
              </>
            ) : (
              <button type="button" className="btn-edushare-login" onClick={onOpenLogin}>
                Đăng nhập EduShare
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
