import crypto from "crypto";
import IORedis from "ioredis";

let redisClient: IORedis | null = null;
let redisUnavailable = false;
const localInFlightLocks = new Set<string>();

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

function getLockRedisClient(): IORedis | null {
  if (redisUnavailable || process.env.NODE_ENV === "test") {
    return null;
  }
  if (redisClient) {
    return redisClient;
  }

  const redisUrl = (process.env.REDIS_URL || "").trim();
  if (!redisUrl) {
    return null;
  }

  try {
    redisClient = new IORedis(redisUrl, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      lazyConnect: true,
      retryStrategy: (times) => (times > 2 ? null : Math.min(times * 200, 1000)),
    });
    redisClient.on("error", () => {
      redisUnavailable = true;
    });
    return redisClient;
  } catch {
    redisUnavailable = true;
    return null;
  }
}

/**
 * Executa uma tarefa protegida por lock distribuído no Redis (`SET key token PX ttl NX`),
 * impedindo que múltiplas réplicas da API ou múltiplos workers executem o mesmo job simultaneamente.
 * Caso Redis não esteja disponível em dev, garante exclusão mútua in-process.
 */
export async function withDistributedLock<T>(
  lockName: string,
  ttlMs: number,
  task: () => Promise<T>
): Promise<{ acquired: boolean; result?: T }> {
  const redisKey = `minuto-enem:lock:${lockName}`;
  const ownerToken = `${process.pid}:${crypto.randomUUID()}`;
  const client = getLockRedisClient();

  if (client) {
    try {
      const status = await client.set(redisKey, ownerToken, "PX", ttlMs, "NX");
      if (status !== "OK") {
        return { acquired: false };
      }

      try {
        const result = await task();
        return { acquired: true, result };
      } finally {
        await client.eval(RELEASE_LOCK_LUA, 1, redisKey, ownerToken).catch(() => {});
      }
    } catch {
      // Se o Redis falhar momentaneamente, cai no mutex local
    }
  }

  if (localInFlightLocks.has(redisKey)) {
    return { acquired: false };
  }

  localInFlightLocks.add(redisKey);
  try {
    const result = await task();
    return { acquired: true, result };
  } finally {
    localInFlightLocks.delete(redisKey);
  }
}

export async function closeDistributedLockRedis(): Promise<void> {
  if (redisClient) {
    const clientToClose = redisClient;
    redisClient = null;
    await clientToClose.quit().catch(() => {
      clientToClose.disconnect();
    });
  }
  localInFlightLocks.clear();
}
