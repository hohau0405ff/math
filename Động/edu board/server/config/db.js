import mysql from 'mysql2/promise';
import { createClient } from 'redis';

function attachRedisError(client) {
  client.on('error', (error) => {
    console.error('Redis:', error.message);
  });
  return client;
}

export function createPool() {
  return mysql.createPool({
    host: process.env.MARIADB_HOST || '127.0.0.1',
    port: Number(process.env.MARIADB_PORT || 3306),
    user: process.env.MARIADB_USER || 'eduboard',
    password: process.env.MARIADB_PASSWORD || '',
    database: process.env.MARIADB_DATABASE || 'eduboard',
    waitForConnections: true,
    connectionLimit: 12,
    charset: 'utf8mb4',
    timezone: 'Z',
    enableKeepAlive: true,
  });
}

export function createRedis() {
  return attachRedisError(createClient({ url: process.env.REDIS_URL || 'redis://127.0.0.1:6379' }));
}

export function duplicateRedis(client) {
  return attachRedisError(client.duplicate());
}

export async function waitForReady(pool, redis) {
  let lastError = null;
  for (let attempt = 1; attempt <= 40; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      if (!redis.isOpen) await redis.connect();
      const pong = await redis.ping();
      if (pong !== 'PONG') throw new Error('Redis không phản hồi');
      return;
    } catch (error) {
      lastError = error;
      console.error(`Chờ MariaDB/Redis (${attempt}/40): ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw lastError || new Error('Không kết nối được cơ sở dữ liệu');
}
