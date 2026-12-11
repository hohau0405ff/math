const DEFAULT_TEMP_TTL_SEC = Number(process.env.REDIS_TEMP_TTL_SEC) || 24 * 60 * 60; // 24h for temp chats
const DEFAULT_HOT_TTL_SEC = Number(process.env.REDIS_HOT_TTL_SEC) || 60 * 60; // 1h hot cache

function maskRedisUrl(urlStr) {
  if (!urlStr) return "memory://ram";
  try {
    const u = new URL(urlStr);
    if (u.password) u.password = "••••";
    return u.toString();
  } catch {
    return "redis://configured";
  }
}

function createMemoryStore() {
  const map = new Map(); // key -> { value, expiresAt }

  function pruneIfExpired(key) {
    const entry = map.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      map.delete(key);
      return null;
    }
    return entry.value;
  }

  return {
    async get(key) {
      return pruneIfExpired(key);
    },
    async set(key, val, ttlSec) {
      map.set(key, {
        value: val,
        expiresAt: ttlSec ? Date.now() + ttlSec * 1000 : 0,
      });
    },
    async del(...keys) {
      for (const k of keys) map.delete(k);
    },
    async scanPrefix(prefix) {
      const out = [];
      for (const key of Array.from(map.keys())) {
        if (key.startsWith(prefix) && pruneIfExpired(key) !== null) {
          out.push(key);
        }
      }
      return out;
    },
    async sadd(setKey, member) {
      const existing = pruneIfExpired(setKey);
      const set = existing ? new Set(JSON.parse(existing)) : new Set();
      set.add(member);
      map.set(setKey, { value: JSON.stringify(Array.from(set)), expiresAt: 0 });
    },
    async srem(setKey, member) {
      const existing = pruneIfExpired(setKey);
      if (!existing) return;
      const set = new Set(JSON.parse(existing));
      set.delete(member);
      map.set(setKey, { value: JSON.stringify(Array.from(set)), expiresAt: 0 });
    },
    async smembers(setKey) {
      const existing = pruneIfExpired(setKey);
      return existing ? JSON.parse(existing) : [];
    },
  };
}

function createRedisManager(options = {}) {
  const redisUrl = options.redisUrl !== undefined ? options.redisUrl : process.env.REDIS_URL || "";
  const memory = createMemoryStore();
  let client = null;
  let connected = false;
  let lastError = "";

  async function init() {
    if (!redisUrl) {
      return getStatus();
    }

    let RedisPkg;
    try {
      RedisPkg = require("ioredis");
    } catch {
      lastError = "Chưa cài gói npm 'ioredis'; đang dùng RAM nội bộ dự phòng.";
      return getStatus();
    }

    try {
      client = new RedisPkg(redisUrl, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true,
        retryStrategy(times) {
          if (times > 5) return null;
          return Math.min(times * 400, 2000);
        },
      });

      client.on("ready", () => {
        connected = true;
        lastError = "";
      });
      client.on("error", (err) => {
        connected = false;
        lastError = err.message;
      });
      client.on("close", () => {
        connected = false;
      });

      await client.connect();
      await client.ping();
      connected = true;
      lastError = "";
    } catch (err) {
      connected = false;
      lastError = err.message;
      try {
        client?.disconnect();
      } catch {
        // ignore
      }
      client = null;
    }

    return getStatus();
  }

  function isReady() {
    return Boolean(client && connected);
  }

  function getStatus() {
    return {
      configured: Boolean(redisUrl),
      mode: isReady() ? "redis" : "memory-fallback",
      connected: isReady(),
      url: maskRedisUrl(redisUrl),
      error: lastError,
    };
  }

  async function getJson(key) {
    if (isReady()) {
      try {
        const raw = await client.get(key);
        return raw ? JSON.parse(raw) : null;
      } catch (err) {
        lastError = err.message;
      }
    }
    const rawMem = await memory.get(key);
    return rawMem ? JSON.parse(rawMem) : null;
  }

  async function setJson(key, value, ttlSec = DEFAULT_HOT_TTL_SEC) {
    const serialized = JSON.stringify(value);
    if (isReady()) {
      try {
        if (ttlSec > 0) {
          await client.set(key, serialized, "EX", ttlSec);
        } else {
          await client.set(key, serialized);
        }
        return;
      } catch (err) {
        lastError = err.message;
      }
    }
    await memory.set(key, serialized, ttlSec);
  }

  async function delKeys(...keys) {
    const valid = keys.filter(Boolean);
    if (valid.length === 0) return;
    if (isReady()) {
      try {
        await client.del(...valid);
        return;
      } catch (err) {
        lastError = err.message;
      }
    }
    await memory.del(...valid);
  }

  // Chat-specific RAM cache & temporary chat storage
  const chatKey = (ownerId, chatId) => `giasu:chat:${ownerId}:${chatId}`;
  const tempIndexKey = (ownerId) => `giasu:temp_idx:${ownerId}`;
  const listCacheKey = (ownerId) => `giasu:chat_list:${ownerId}`;

  async function saveTempChat(ownerId, chat, ttlSec = DEFAULT_TEMP_TTL_SEC) {
    const payload = { ...chat, isTemporary: true, expiresInSec: ttlSec };
    await setJson(chatKey(ownerId, chat.id), payload, ttlSec);
    if (isReady()) {
      try {
        await client.sadd(tempIndexKey(ownerId), chat.id);
        await client.expire(tempIndexKey(ownerId), ttlSec);
        return payload;
      } catch (err) {
        lastError = err.message;
      }
    }
    await memory.sadd(tempIndexKey(ownerId), chat.id);
    return payload;
  }

  async function getTempChats(ownerId) {
    let ids = [];
    if (isReady()) {
      try {
        ids = await client.smembers(tempIndexKey(ownerId));
      } catch {
        ids = [];
      }
    } else {
      ids = await memory.smembers(tempIndexKey(ownerId));
    }

    const chats = [];
    for (const id of ids) {
      const chat = await getJson(chatKey(ownerId, id));
      if (chat) {
        chats.push(chat);
      } else {
        // Prune expired ID from index
        if (isReady()) {
          await client.srem(tempIndexKey(ownerId), id).catch(() => {});
        } else {
          await memory.srem(tempIndexKey(ownerId), id);
        }
      }
    }
    return chats;
  }

  async function deleteTempChat(ownerId, chatId) {
    await delKeys(chatKey(ownerId, chatId));
    if (isReady()) {
      await client.srem(tempIndexKey(ownerId), chatId).catch(() => {});
    } else {
      await memory.srem(tempIndexKey(ownerId), chatId);
    }
  }

  async function cacheHotChat(ownerId, chat) {
    await setJson(chatKey(ownerId, chat.id), chat, DEFAULT_HOT_TTL_SEC);
  }

  async function getHotChat(ownerId, chatId) {
    return getJson(chatKey(ownerId, chatId));
  }

  async function cacheChatList(ownerId, summaries) {
    await setJson(listCacheKey(ownerId), summaries, 1800);
  }

  async function getCachedChatList(ownerId) {
    return getJson(listCacheKey(ownerId));
  }

  async function invalidateChatList(ownerId) {
    await delKeys(listCacheKey(ownerId));
  }

  async function clearOwnerTempChats(ownerId) {
    const temps = await getTempChats(ownerId);
    const keys = temps.map((c) => chatKey(ownerId, c.id));
    await delKeys(...keys, tempIndexKey(ownerId), listCacheKey(ownerId));
  }

  async function close() {
    if (client) {
      try {
        await client.quit();
      } catch {
        client.disconnect();
      }
      client = null;
      connected = false;
    }
  }

  return {
    init,
    isReady,
    getStatus,
    getJson,
    setJson,
    delKeys,
    saveTempChat,
    getTempChats,
    deleteTempChat,
    cacheHotChat,
    getHotChat,
    cacheChatList,
    getCachedChatList,
    invalidateChatList,
    clearOwnerTempChats,
    close,
  };
}

module.exports = { createRedisManager };
