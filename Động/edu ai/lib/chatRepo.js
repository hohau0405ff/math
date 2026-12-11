function createChatRepo({ redis, db }) {
  async function listChats(ownerId, { isGuest = false } = {}) {
    const tempChats = await redis.getTempChats(ownerId);
    const tempSummaries = tempChats.map((c) => ({
      id: c.id,
      title: c.title,
      subject: c.subject || "Tự động",
      updatedAt: c.updatedAt,
      createdAt: c.createdAt || c.updatedAt,
      isTemporary: true,
    }));

    let dbSummaries = [];
    if (!isGuest && db.isReady()) {
      const cached = await redis.getCachedChatList(ownerId);
      if (Array.isArray(cached)) {
        dbSummaries = cached;
      } else {
        dbSummaries = (await db.listConversations(ownerId)) || [];
        await redis.cacheChatList(ownerId, dbSummaries);
      }
    }

    const byId = new Map();
    for (const item of dbSummaries) byId.set(item.id, item);
    for (const item of tempSummaries) byId.set(item.id, item);

    return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  async function getChat(ownerId, chatId, { isGuest = false } = {}) {
    const cached = await redis.getHotChat(ownerId, chatId);
    if (cached) return cached;

    if (!isGuest && db.isReady()) {
      const fromDb = await db.getConversation(ownerId, chatId);
      if (fromDb) {
        await redis.cacheHotChat(ownerId, fromDb);
        return fromDb;
      }
    }

    return null;
  }

  async function saveChat(ownerId, chat, { isGuest = false } = {}) {
    const now = Date.now();
    const normalized = {
      id: String(chat.id),
      ownerId,
      title: String(chat.title || "Bài tập mới").slice(0, 255),
      subject: String(chat.subject || "Tự động"),
      createdAt: Number(chat.createdAt || chat.updatedAt || now),
      updatedAt: Number(chat.updatedAt || now),
      isTemporary: Boolean(chat.isTemporary || isGuest || !db.isReady()),
      messages: Array.isArray(chat.messages) ? chat.messages : [],
    };

    if (normalized.isTemporary) {
      await redis.saveTempChat(ownerId, normalized);
      return normalized;
    }

    // Persistent conversation -> MariaDB + Redis hot cache
    await db.saveConversation(ownerId, normalized);
    await redis.cacheHotChat(ownerId, normalized);
    await redis.invalidateChatList(ownerId);
    return normalized;
  }

  async function deleteChat(ownerId, chatId, { isGuest = false } = {}) {
    await redis.deleteTempChat(ownerId, chatId);
    await redis.invalidateChatList(ownerId);
    if (!isGuest && db.isReady()) {
      await db.deleteConversation(ownerId, chatId);
    }
  }

  async function clearChats(ownerId, { isGuest = false } = {}) {
    await redis.clearOwnerTempChats(ownerId);
    if (!isGuest && db.isReady()) {
      await db.clearConversations(ownerId);
    }
  }

  return {
    listChats,
    getChat,
    saveChat,
    deleteChat,
    clearChats,
  };
}

module.exports = { createChatRepo };
